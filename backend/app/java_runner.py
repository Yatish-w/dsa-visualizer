"""Compile pasted Java code and run TraceDriver against it, assembling the NDJSON trace."""

import glob
import json
import os
import re
import shutil
import subprocess
import tempfile

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRACER_DIR = os.path.join(BACKEND_DIR, "tracer")
TRACER_SRC = os.path.join(TRACER_DIR, "TraceDriver.java")
TRACER_CLASSES = os.path.join(TRACER_DIR, "classes")

DEFAULT_STEP_CAP = 10_000
MAX_STEP_CAP = 100_000
DEFAULT_TIMEOUT_S = 20
MAX_TIMEOUT_S = 120

PUBLIC_CLASS_RE = re.compile(r"public\s+(?:final\s+|abstract\s+)*class\s+(\w+)")


def find_jdk() -> str:
    """Locate a JDK bin directory: JAVA_HOME, then PATH, then the default Temurin install."""
    java_home = os.environ.get("JAVA_HOME")
    if java_home and os.path.exists(os.path.join(java_home, "bin", "javac.exe")):
        return os.path.join(java_home, "bin")
    javac = shutil.which("javac")
    if javac:
        return os.path.dirname(javac)
    for pattern in (r"C:\Program Files\Eclipse Adoptium\jdk-*\bin",
                    r"C:\Program Files\Java\jdk-*\bin",
                    r"C:\Program Files\Microsoft\jdk-*\bin"):
        hits = sorted(glob.glob(pattern), reverse=True)
        if hits and os.path.exists(os.path.join(hits[0], "javac.exe")):
            return hits[0]
    raise RuntimeError("No JDK found: set JAVA_HOME or install a JDK")


JDK_BIN = find_jdk()
JAVA = os.path.join(JDK_BIN, "java.exe")
JAVAC = os.path.join(JDK_BIN, "javac.exe")
JAVAP = os.path.join(JDK_BIN, "javap.exe")


def ensure_driver_compiled() -> None:
    driver_class = os.path.join(TRACER_CLASSES, "TraceDriver.class")
    if (os.path.exists(driver_class)
            and os.path.getmtime(driver_class) >= os.path.getmtime(TRACER_SRC)):
        return
    result = subprocess.run([JAVAC, "-d", TRACER_CLASSES, TRACER_SRC],
                            capture_output=True, text=True, timeout=60)
    if result.returncode != 0:
        raise RuntimeError(f"TraceDriver failed to compile:\n{result.stderr}")


def _source_filename(code: str) -> str:
    """javac requires the filename to match the public class, if there is one."""
    m = PUBLIC_CLASS_RE.search(code)
    return f"{m.group(1)}.java" if m else "Program.java"


def _find_main_class(classes_dir: str) -> tuple[str | None, str | None]:
    """Scan compiled classes for the one declaring `public static void main(String[])`.

    Returns (main_class, error_message)."""
    candidates = []
    for f in os.listdir(classes_dir):
        if not f.endswith(".class") or "$" in f:
            continue
        cls = f[:-len(".class")]
        result = subprocess.run([JAVAP, "-public", "-cp", classes_dir, cls],
                                capture_output=True, text=True, timeout=30)
        if "public static void main(java.lang.String[])" in result.stdout:
            candidates.append(cls)
    if len(candidates) == 1:
        return candidates[0], None
    if not candidates:
        return None, ("No entry point found. Add a `public static void main(String[] args)` "
                      "method that builds test input and calls your solution.")
    return None, f"Multiple classes declare main ({', '.join(sorted(candidates))}); keep exactly one."


def run_trace(code: str, step_cap: int = DEFAULT_STEP_CAP, timeout_s: int = DEFAULT_TIMEOUT_S) -> dict:
    step_cap = max(1, min(int(step_cap), MAX_STEP_CAP))
    timeout_s = max(1, min(int(timeout_s), MAX_TIMEOUT_S))
    ensure_driver_compiled()

    work = tempfile.mkdtemp(prefix="dsaviz-")
    try:
        src_name = _source_filename(code)
        src_path = os.path.join(work, src_name)
        with open(src_path, "w", encoding="utf-8") as f:
            f.write(code)

        classes_dir = os.path.join(work, "classes")
        os.makedirs(classes_dir)
        compile_result = subprocess.run([JAVAC, "-g", "-d", classes_dir, src_path],
                                        capture_output=True, text=True, timeout=60)
        if compile_result.returncode != 0:
            # strip the temp path so errors read "Main.java:5: error: ..."
            message = compile_result.stderr.replace(src_path, src_name)
            return {"status": "compile_error",
                    "error": {"type": "CompileError", "message": message},
                    "stdout": "", "steps": [], "step_limit_hit": False}

        main_class, err = _find_main_class(classes_dir)
        if err:
            return {"status": "compile_error",
                    "error": {"type": "NoEntryPoint", "message": err},
                    "stdout": "", "steps": [], "step_limit_hit": False}

        cmd = [JAVA, "-cp", TRACER_CLASSES, "TraceDriver", classes_dir, main_class, str(step_cap)]
        timed_out = False
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True,
                                  encoding="utf-8", errors="replace", timeout=timeout_s)
            raw = proc.stdout or ""
        except subprocess.TimeoutExpired as e:
            timed_out = True
            raw = e.stdout or ""
            if isinstance(raw, bytes):
                raw = raw.decode("utf-8", errors="replace")

        return _assemble(raw, main_class, timed_out, timeout_s)
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _assemble(raw_ndjson: str, main_class: str, timed_out: bool, timeout_s: int) -> dict:
    steps = []
    done = None
    driver_error = None
    for line in raw_ndjson.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            continue  # a line cut in half by a timeout kill
        kind = obj.get("t")
        if kind == "step":
            steps.append(obj)
        elif kind == "done":
            done = obj
        elif kind == "driverError":
            driver_error = obj.get("message", "unknown driver error")
        elif kind == "compileError":
            return {"status": "compile_error",
                    "error": {"type": "SyntaxError", "message": obj.get("message", "")},
                    "stdout": "", "steps": [], "step_limit_hit": False}

    if driver_error and not steps:
        return {"status": "driver_error",
                "error": {"type": "DriverError", "message": driver_error},
                "stdout": "", "steps": [], "step_limit_hit": False}

    error = None
    for s in reversed(steps):
        if s.get("event") == "exception":
            exc = s.get("exception", {})
            error = {"type": exc.get("class", "Exception"),
                     "message": exc.get("message", ""),
                     "line": s.get("line")}
            break

    truncated_by = None
    if done and done.get("truncated"):
        truncated_by = "step_cap"
    elif timed_out:
        truncated_by = "timeout"

    return {
        "status": "ok",
        "main_class": main_class,
        "error": error,
        "stdout": done.get("stdout", "") if done else "",
        "exit_code": done.get("exitCode") if done else None,
        "steps": steps,
        "step_limit_hit": truncated_by == "step_cap",
        "truncated_by": truncated_by,
        "timeout_s": timeout_s,
    }
