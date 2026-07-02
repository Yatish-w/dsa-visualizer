import { useCallback, useEffect, useRef, useState } from 'react'
import CodeEditor from './components/CodeEditor'
import Controls from './components/Controls'
import VariablesPanel from './components/VariablesPanel'
import CallStackPanel from './components/CallStackPanel'
import Canvas from './components/canvas/Canvas'
import { requestTrace } from './api'
import { DEFAULT_CODE } from './samples'
import type { TraceResponse } from './types'

export default function App() {
  const [code, setCode] = useState(DEFAULT_CODE)
  const [trace, setTrace] = useState<TraceResponse | null>(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(5)
  const [selFrame, setSelFrame] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [stepCap, setStepCap] = useState(10000)
  const [timeoutS, setTimeoutS] = useState(20)

  const steps = trace?.steps ?? []
  const step = steps[idx] ?? null
  const prevStep = idx > 0 ? steps[idx - 1] : null

  const run = useCallback(async () => {
    setLoading(true)
    setPlaying(false)
    setFetchError(null)
    try {
      const t = await requestTrace(code, stepCap, timeoutS)
      setTrace(t)
      setIdx(0)
      setSelFrame(null)
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [code, stepCap, timeoutS])

  // playback timer
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => {
      setIdx((i) => {
        if (i >= steps.length - 1) {
          setPlaying(false)
          return i
        }
        return i + 1
      })
    }, 1000 / speed)
    return () => clearInterval(t)
  }, [playing, speed, steps.length])

  // reset frame selection when the step changes
  const stepRef = useRef(step)
  useEffect(() => {
    if (stepRef.current !== step) {
      stepRef.current = step
      setSelFrame(null)
    }
  }, [step])

  // keyboard stepping (when focus is outside the editor)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('.editor-pane') || target.tagName === 'INPUT') return
      if (e.key === 'ArrowRight') setIdx((i) => Math.min(steps.length - 1, i + 1))
      if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1))
      if (e.key === ' ') {
        e.preventDefault()
        setPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [steps.length])

  const stack = step?.stack ?? []
  const frameIdx = selFrame ?? stack.length - 1
  const frame = stack[frameIdx] ?? null
  const changedVars = new Set(step?.changed.vars ?? [])
  // keep glide animations shorter than the playback interval so they finish between steps
  const animMs = playing ? Math.min(260, Math.floor(750 / speed)) : 260
  const stdoutShown = trace ? trace.stdout.slice(0, step?.stdoutLen ?? 0) : ''
  const stdoutPending = trace ? trace.stdout.slice(step?.stdoutLen ?? 0) : ''

  return (
    <div className="app">
      <div className="editor-pane">
        <div className="toolbar">
          <button className="run-btn" onClick={run} disabled={loading}>
            {loading ? 'Running…' : '▶ Run & Visualize'}
          </button>
          <label>
            step cap
            <input
              type="number"
              value={stepCap}
              min={1}
              max={100000}
              onChange={(e) => setStepCap(Number(e.target.value) || 10000)}
            />
          </label>
          <label>
            timeout
            <input
              type="number"
              value={timeoutS}
              min={1}
              max={120}
              onChange={(e) => setTimeoutS(Number(e.target.value) || 20)}
            />
            s
          </label>
        </div>
        <div className="editor-host">
          <CodeEditor
            code={code}
            onChange={setCode}
            currentLine={step?.line ?? null}
            eventKind={step?.event ?? null}
          />
        </div>
      </div>

      <div className="right-pane">
        {fetchError && <div className="banner banner-error">backend error: {fetchError}</div>}
        {trace?.status === 'compile_error' && trace.error && (
          <div className="banner banner-error">
            <pre>{trace.error.message}</pre>
          </div>
        )}
        {trace?.status === 'driver_error' && trace.error && (
          <div className="banner banner-error">tracer error: {trace.error.message}</div>
        )}
        {trace?.status === 'ok' && trace.error && (
          <div className="banner banner-error">
            {trace.error.type}: {trace.error.message}
            {trace.error.line != null && ` (line ${trace.error.line})`}
          </div>
        )}
        {trace?.truncated_by === 'step_cap' && (
          <div className="banner banner-warn">
            trace truncated at {steps.length} steps — raise the step cap to capture more
          </div>
        )}
        {trace?.truncated_by === 'timeout' && (
          <div className="banner banner-warn">
            execution killed after {trace.timeout_s}s — showing the {steps.length} steps captured
            (a loop body written on a single line produces no line-step events; split it across
            lines for the step cap to apply)
          </div>
        )}

        <Controls
          stepCount={steps.length}
          idx={idx}
          setIdx={setIdx}
          playing={playing}
          setPlaying={setPlaying}
          speed={speed}
          setSpeed={setSpeed}
          step={step}
        />

        <div className="viz-scroll">
          {step ? (
            <Canvas step={step} prevStep={prevStep} animMs={animMs} />
          ) : (
            <div className="panel-empty">
              {trace ? 'no steps captured' : 'run some code to see the trace'}
            </div>
          )}
        </div>

        <div className="bottom-panels">
          <div className="panel">
            <div className="panel-title">
              Variables{frame && stack.length > 1 ? ` — ${frame.function}` : ''}
            </div>
            <VariablesPanel
              frame={frame}
              heap={step?.heap ?? {}}
              changedVars={changedVars}
              stepNo={step?.step ?? 0}
            />
          </div>
          <div className="panel">
            <div className="panel-title">Call stack</div>
            <CallStackPanel
              stack={stack}
              heap={step?.heap ?? {}}
              selected={frameIdx}
              onSelect={setSelFrame}
              returnValue={step?.return}
            />
          </div>
        </div>

        <div className="console">
          <div className="panel-title">Output</div>
          <pre>
            <span>{stdoutShown}</span>
            <span className="stdout-pending">{stdoutPending}</span>
          </pre>
        </div>
      </div>
    </div>
  )
}
