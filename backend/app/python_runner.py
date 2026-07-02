"""Run pasted Python code under py_tracer.py and assemble the NDJSON trace."""

import os
import subprocess
import sys
import tempfile

from .java_runner import DEFAULT_STEP_CAP, DEFAULT_TIMEOUT_S, MAX_STEP_CAP, MAX_TIMEOUT_S, TRACER_DIR, _assemble

PY_TRACER = os.path.join(TRACER_DIR, "py_tracer.py")


def run_trace(code: str, step_cap: int = DEFAULT_STEP_CAP, timeout_s: int = DEFAULT_TIMEOUT_S) -> dict:
    step_cap = max(1, min(int(step_cap), MAX_STEP_CAP))
    timeout_s = max(1, min(int(timeout_s), MAX_TIMEOUT_S))

    with tempfile.TemporaryDirectory(prefix="dsaviz-py-") as work:
        src_path = os.path.join(work, "user_code.py")
        with open(src_path, "w", encoding="utf-8") as f:
            f.write(code)

        cmd = [sys.executable, "-X", "utf8", PY_TRACER, src_path, str(step_cap)]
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

        return _assemble(raw, "main", timed_out, timeout_s)
