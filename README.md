# DSA Visualizer

**Watch your Java or Python code run, one line at a time.** Paste a LeetCode solution and step through every line: variables in each stack frame, pointers moving across arrays, and linked lists and trees redrawn as they change.

![Reversing a linked list, step by step](docs/demo.gif)

## Features

- **Two languages, one view.** Java is traced through the JVM debugger interface (JDI) and Python through `sys.settrace`. Both emit the same step format, so the UI doesn't care which language ran.
- **Stack frames as cards.** Every call gets its own card with its locals. Recursive calls stay separate, so DFS and backtracking are readable.
- **Values that flash when they change,** plus pointer markers (`l` / `r` / `mid`) under array cells.
- **Live data-structure diagrams.** Your own `ListNode` / `TreeNode` classes are drawn as pointer diagrams, and each node keeps its identity across steps.
- **Real collections, not internals.** `ArrayList`, `HashMap` and `ArrayDeque` show their elements, never their bucket arrays.
- **Full transport controls.** Play, pause, step forward and back, scrub the timeline, adjust speed, or use ← → and Space.
- **Sandboxed runs.** Heap cap, wall-clock timeout and step cap, all with sensible defaults.

**Built with:** React · TypeScript · Monaco · Vite · FastAPI · Java (JDI) · Python

![Mid-reversal: two half-lists, stack frames and the step caption](docs/screenshot.png)

## Architecture

```
frontend/   React + TypeScript + Monaco (Vite dev server on :5173, proxies /api → :8000)
backend/
  app/      FastAPI: POST /api/trace {code, language} — compile/run tracer → assemble JSON
  tracer/   TraceDriver.java — JDI (com.sun.jdi) tracer, emits NDJSON one line per step
            py_tracer.py    — sys.settrace tracer, same NDJSON schema
```

The tracer launches your compiled class in a **suspended child JVM** via JDI's
`LaunchingConnector`, installs step/method-entry/method-exit/exception requests filtered to
user classes only, and snapshots every step: full stack with locals + `this`, and a heap
keyed by stable `ObjectReference.uniqueID()` (so the frontend can track *the same node*
across steps). Collections (`ArrayList`, `HashMap`, `ArrayDeque`, …) are extracted logically
via `toArray()`/`entrySet()` invocations on the suspended thread — you see elements, never
internal bucket arrays. Your own `ListNode`/`TreeNode` classes are read purely via field
access and rendered as pointer diagrams.

## Prerequisites

- JDK 21 (auto-detected via `JAVA_HOME` or `PATH`)
- Python 3.13, Node 24

## Running

```powershell
# terminal 1 — backend
cd backend
.venv\Scripts\uvicorn.exe app.main:app --port 8000

# terminal 2 — frontend
cd frontend
npm run dev     # → http://localhost:5173
```

First-time setup: `python -m venv backend\.venv && backend\.venv\Scripts\pip install -r backend\requirements.txt`
and `cd frontend && npm install`.

## Code convention

Paste a single file: your solution classes plus **one** `public static void main(String[] args)`
that builds test input and calls your code (same as testing locally). The entry class is
auto-detected after compilation — any class name works. Helper classes (e.g. `ListNode`)
go in the same file as non-public or static nested classes.

## Safety / limits

| Guard | Default | Notes |
|---|---|---|
| JVM heap | `-Xmx128m` | native flag on the child JVM |
| Wall-clock timeout | 20 s (max 120) | kill preserves all completed steps |
| Step cap | 10,000 (max 100,000) | configurable per run in the toolbar |
| Serialization | 256 elements / 200 chars / 300 heap objects / depth 10 per step | truncation marked in the JSON |

Known quirks:
- A loop whose entire body sits on **one source line** (`while (true) { i++; }`) produces no
  line-step events (JDI steps fire on line *changes*), so only the timeout catches it.
  Write loop bodies on their own lines.
- `PriorityQueue` shows internal heap order, `HashSet`/`HashMap` show iteration order.
- Tracing costs a few ms per step; huge inputs → raise the timeout or lower the input size.

## Trace JSON (per step)

```jsonc
{ "step": 12, "event": "line|call|return|exception", "line": 4, "function": "reverse",
  "stack": [ { "id": 2, "function": "reverse", "class": "Solution", "line": 4,
               "locals": { "curr": {"k":"ref","id":3} }, "this": {"k":"ref","id":9} } ],
  "heap": { "3": { "type": "object", "class": "ListNode",
                    "fields": { "val": {"k":"prim","v":1}, "next": {"k":"ref","id":4} } } },
  "changed": { "vars": ["2.curr"], "heap": ["3"] },
  "return": {"k":"prim","v":42}, "stdoutLen": 0 }
```

Frame `id`s are stable across steps (a shadow stack in the driver), so two recursive frames
of the same function stay distinguishable — that's what makes DFS/backtracking readable.

## Inspiration

The step-through feel is inspired by [staying.fun](https://staying.fun). This is an independent implementation with its own Java and Python tracers.

## License

[MIT](LICENSE)
