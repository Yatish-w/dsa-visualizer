import { useCallback, useEffect, useState } from 'react'
import CodeStage from './components/CodeStage'
import FrameCards from './components/FrameCards'
import Canvas from './components/canvas/Canvas'
import Sidebar from './components/Sidebar'
import TransportBar from './components/TransportBar'
import { requestTrace } from './api'
import { DEFAULT_CODE, type Example, type Lang } from './samples'
import type { TraceResponse } from './types'

export default function App() {
  const [language, setLanguage] = useState<Lang>('python')
  const [codeByLang, setCodeByLang] = useState<Record<Lang, string>>({ ...DEFAULT_CODE })
  const code = codeByLang[language]
  const setCode = (c: string) => setCodeByLang((prev) => ({ ...prev, [language]: c }))
  const [staged, setStaged] = useState<{ code: string; language: Lang }>({
    code: DEFAULT_CODE.python,
    language: 'python',
  }) // the code the trace belongs to
  const [trace, setTrace] = useState<TraceResponse | null>(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(4)
  const [zoom, setZoom] = useState(1)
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
      const t = await requestTrace(code, language, stepCap, timeoutS)
      setTrace(t)
      setStaged({ code, language })
      setIdx(0)
    } catch (e) {
      setFetchError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [code, language, stepCap, timeoutS])

  const loadExample = useCallback((ex: Example) => {
    setLanguage(ex.language)
    setCodeByLang((prev) => ({ ...prev, [ex.language]: ex.code }))
  }, [])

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

  // keyboard stepping (outside the sidebar editor)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('.side-editor') || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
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

  const animMs = playing ? Math.min(260, Math.floor(750 / speed)) : 260
  const stdoutShown = trace ? trace.stdout.slice(0, step?.stdoutLen ?? 0) : ''

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">
          DSA <span className="brand-dim">Visualizer</span>
        </span>
      </header>

      <div className="main">
        <div className="stage-wrap">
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
            </div>
          )}

          <div className="stage">
            <div className="stage-scroll">
              <CodeStage
                code={staged.code}
                language={staged.language}
                currentLine={step?.line ?? null}
                eventKind={step?.event ?? null}
                zoom={zoom}
              />
              <div className="data-lane" style={{ zoom }}>
                {step && <FrameCards step={step} prevStep={prevStep} />}
                {step && <Canvas step={step} prevStep={prevStep} animMs={animMs} />}
                {!step && (
                  <div className="stage-hint">
                    {trace ? 'no steps captured' : 'press OK in the sidebar to visualize'}
                  </div>
                )}
              </div>
            </div>
            {stdoutShown && (
              <div className="stage-output">
                <pre>{stdoutShown}</pre>
              </div>
            )}
            <TransportBar
              stepCount={steps.length}
              idx={idx}
              setIdx={setIdx}
              playing={playing}
              setPlaying={setPlaying}
            />
          </div>
        </div>

        <Sidebar
          speed={speed}
          setSpeed={setSpeed}
          zoom={zoom}
          setZoom={setZoom}
          stepIdx={idx}
          stepCount={steps.length}
          language={language}
          setLanguage={setLanguage}
          code={code}
          setCode={setCode}
          onLoadExample={loadExample}
          stepCap={stepCap}
          setStepCap={setStepCap}
          timeoutS={timeoutS}
          setTimeoutS={setTimeoutS}
          onRun={run}
          loading={loading}
        />
      </div>
    </div>
  )
}
