from typing import Literal

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import java_runner, python_runner

app = FastAPI(title="DSA Visualizer")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class TraceRequest(BaseModel):
    code: str
    language: Literal["java", "python"] = "java"
    step_cap: int = Field(default=java_runner.DEFAULT_STEP_CAP, ge=1, le=java_runner.MAX_STEP_CAP)
    timeout_s: int = Field(default=java_runner.DEFAULT_TIMEOUT_S, ge=1, le=java_runner.MAX_TIMEOUT_S)


@app.post("/api/trace")
def trace(req: TraceRequest) -> dict:
    runner = python_runner if req.language == "python" else java_runner
    return runner.run_trace(req.code, req.step_cap, req.timeout_s)


@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "jdk": java_runner.JDK_BIN}
