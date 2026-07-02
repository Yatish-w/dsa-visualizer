"""Python tracer: runs a user script under sys.settrace and emits the same
NDJSON step schema as TraceDriver.java, so the frontend needs no changes.

Usage: python py_tracer.py <script.py> [step_cap]
"""

import io
import json
import math
import sys
import traceback
import types
from collections import deque

MAX_STRING = 200
MAX_ELEMENTS = 256
MAX_HEAP_OBJECTS = 300
MAX_DEPTH = 10
MAX_OUTPUT = 64 * 1024

USER_FILE = "<user>"

SKIP_TYPES = (types.ModuleType, types.FunctionType, types.BuiltinFunctionType,
              types.MethodType, type)


class _StepLimit(BaseException):
    """Raised inside the traced program to stop it at the step cap.
    BaseException so user `except Exception:` blocks don't swallow it."""


class Tracer:
    def __init__(self, step_cap: int, out):
        self.step_cap = step_cap
        self.out = out
        self.steps = 0
        self.truncated = False
        self.obj_ids: dict[int, int] = {}
        self.keep: list = []  # strong refs so ids are never recycled
        self.next_id = 1
        self.frame_ids: dict[int, int] = {}
        self.next_frame_id = 1
        self.prev_heap: dict[int, str] = {}
        self.prev_vars: dict[str, str] = {}
        self.buf = io.StringIO()  # captured user stdout

    # ---------------------------------------------------------- identity

    def sid(self, obj) -> int:
        key = id(obj)
        s = self.obj_ids.get(key)
        if s is None:
            s = self.next_id
            self.next_id += 1
            self.obj_ids[key] = s
            self.keep.append(obj)
        return s

    def fid(self, frame) -> int:
        key = id(frame)
        f = self.frame_ids.get(key)
        if f is None:
            f = self.next_frame_id
            self.next_frame_id += 1
            self.frame_ids[key] = f
            self.keep.append(frame)  # prevent id reuse
        return f

    # ------------------------------------------------------- serializer

    def prim(self, v):
        return {"k": "prim", "v": v}

    def value(self, v, depth: int, heap: dict):
        if v is None or isinstance(v, bool):
            return self.prim(v)
        if isinstance(v, int):
            return self.prim(v if abs(v) < 2**53 else str(v))
        if isinstance(v, float):
            return self.prim(v if math.isfinite(v) else str(v))
        if isinstance(v, str):
            return self.prim(v if len(v) <= MAX_STRING else v[:MAX_STRING] + "…")
        if isinstance(v, SKIP_TYPES):
            return self.prim(f"<{type(v).__name__} {getattr(v, '__name__', '?')}>")
        s = self.sid(v)
        self.register(v, s, depth, heap)
        return {"k": "ref", "id": s}

    def register(self, obj, s: int, depth: int, heap: dict):
        if s in heap:
            return
        cls = type(obj).__name__
        if len(heap) >= MAX_HEAP_OBJECTS:
            heap[s] = {"type": "opaque", "class": cls, "note": "heap object limit reached"}
            return
        if depth > MAX_DEPTH:
            heap[s] = {"type": "opaque", "class": cls, "note": "max depth reached"}
            return
        heap[s] = {"type": "opaque", "class": cls, "note": "…"}  # placeholder breaks cycles
        try:
            if isinstance(obj, (list, tuple)):
                items = [self.value(x, depth + 1, heap) for x in obj[:MAX_ELEMENTS]]
                entry = {"type": "array", "class": cls, "length": len(obj), "items": items}
                if len(obj) > MAX_ELEMENTS:
                    entry["truncated"] = True
            elif isinstance(obj, dict):
                entries = []
                for i, (k, val) in enumerate(obj.items()):
                    if i >= MAX_ELEMENTS:
                        break
                    entries.append([self.value(k, depth + 1, heap), self.value(val, depth + 1, heap)])
                entry = {"type": "map", "class": cls, "size": len(obj), "entries": entries}
                if len(obj) > MAX_ELEMENTS:
                    entry["truncated"] = True
            elif isinstance(obj, (set, frozenset, deque)):
                elements = []
                for i, x in enumerate(obj):
                    if i >= MAX_ELEMENTS:
                        break
                    elements.append(self.value(x, depth + 1, heap))
                entry = {"type": "collection", "class": cls, "size": len(obj), "elements": elements}
                if len(obj) > MAX_ELEMENTS:
                    entry["truncated"] = True
            elif isinstance(obj, (bytes, bytearray)):
                entry = {"type": "string", "class": cls, "value": repr(obj[:64])}
            elif hasattr(obj, "__dict__"):
                fields = {}
                for name, val in vars(obj).items():
                    if name.startswith("__"):
                        continue
                    fields[name] = self.value(val, depth + 1, heap)
                entry = {"type": "object", "class": cls, "fields": fields}
            else:
                entry = {"type": "opaque", "class": cls, "note": repr(obj)[:60]}
        except Exception as e:
            entry = {"type": "opaque", "class": cls, "note": f"unserializable: {type(e).__name__}"}
        heap[s] = entry

    # --------------------------------------------------------- snapshot

    def user_stack(self, frame):
        frames = []
        f = frame
        while f is not None:
            if f.f_code.co_filename == USER_FILE:
                frames.append(f)
            f = f.f_back
        frames.reverse()  # bottom -> top
        return frames

    def snapshot(self, frame, event: str, retval=None, exc=None):
        heap: dict = {}
        stack_out = []
        vars_flat: dict[str, str] = {}
        for f in self.user_stack(frame):
            f_id = self.fid(f)
            func = f.f_code.co_name
            if func == "<module>":
                func = "main"
            locals_out = {}
            for name, v in f.f_locals.items():
                if name.startswith("__") or isinstance(v, SKIP_TYPES):
                    continue
                locals_out[name] = self.value(v, 1, heap)
                vars_flat[f"{f_id}.{name}"] = json.dumps(locals_out[name], sort_keys=True)
            stack_out.append({
                "id": f_id,
                "function": func,
                "class": "",
                "line": f.f_lineno,
                "locals": locals_out,
            })
        if not stack_out:
            return

        ret_json = None
        if event == "return" and retval is not None:
            ret_json = self.value(retval, 1, heap)

        heap_json = {str(k): v for k, v in heap.items()}
        heap_str = {k: json.dumps(v, sort_keys=True) for k, v in heap_json.items()}
        changed_vars = [k for k, v in vars_flat.items() if self.prev_vars.get(k) != v]
        changed_heap = [k for k, v in heap_str.items() if self.prev_heap.get(k) != v]
        self.prev_vars = vars_flat
        self.prev_heap = heap_str

        step = {
            "t": "step",
            "step": self.steps,
            "event": event,
            "line": frame.f_lineno,
            "function": stack_out[-1]["function"],
            "stack": stack_out,
            "heap": heap_json,
            "changed": {"vars": changed_vars, "heap": changed_heap},
            "stdoutLen": min(len(self.buf.getvalue()), MAX_OUTPUT),
        }
        if ret_json is not None:
            step["return"] = ret_json
        if exc is not None:
            step["exception"] = exc
        self.out.write(json.dumps(step) + "\n")
        self.out.flush()
        self.steps += 1
        if self.steps >= self.step_cap:
            self.truncated = True
            raise _StepLimit()

    # ------------------------------------------------------------ hooks

    def trace(self, frame, event, arg):
        if frame.f_code.co_filename != USER_FILE:
            return None
        if event == "call":
            self.snapshot(frame, "call")
            return self.trace
        if event == "line":
            self.snapshot(frame, "line")
        elif event == "return":
            self.snapshot(frame, "return", retval=arg)
        # 'exception' events fire for caught exceptions too; uncaught ones are
        # reported by the runner from the traceback instead (matches the Java driver)
        return self.trace


def main():
    src_path = sys.argv[1]
    step_cap = int(sys.argv[2]) if len(sys.argv) > 2 else 10000
    out = sys.stdout
    with open(src_path, encoding="utf-8") as f:
        source = f.read()

    out.write(json.dumps({"t": "meta", "mainClass": "main", "stepCap": step_cap}) + "\n")

    try:
        code = compile(source, USER_FILE, "exec")
    except SyntaxError as e:
        msg = f"line {e.lineno}: {e.msg}\n  {e.text or ''}".rstrip()
        out.write(json.dumps({"t": "compileError", "message": msg}) + "\n")
        return

    tracer = Tracer(step_cap, out)
    globs = {"__name__": "__main__", "__file__": src_path}
    error = None
    sys.stdout = tracer.buf
    sys.settrace(tracer.trace)
    try:
        exec(code, globs)
    except _StepLimit:
        pass
    except BaseException as e:
        tb = e.__traceback__
        line = None
        for fr, lineno in traceback.walk_tb(tb):
            if fr.f_code.co_filename == USER_FILE:
                line = lineno
        error = {"class": type(e).__name__, "message": str(e), "line": line}
    finally:
        sys.settrace(None)
        sys.stdout = sys.__stdout__

    if error is not None:
        # synthesize a final exception step at the failing line
        out.write(json.dumps({
            "t": "step", "step": tracer.steps, "event": "exception",
            "line": error["line"] or 1, "function": "main",
            "stack": [{"id": 0, "function": "main", "class": "", "line": error["line"] or 1, "locals": {}}],
            "heap": {}, "changed": {"vars": [], "heap": []},
            "exception": {"class": error["class"], "message": error["message"]},
            "stdoutLen": min(len(tracer.buf.getvalue()), MAX_OUTPUT),
        }) + "\n")
        tracer.steps += 1

    out.write(json.dumps({
        "t": "done",
        "truncated": tracer.truncated,
        "steps": tracer.steps,
        "stdout": tracer.buf.getvalue()[:MAX_OUTPUT],
        "exitCode": 1 if error else 0,
    }) + "\n")


if __name__ == "__main__":
    main()
