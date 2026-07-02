import Editor from '@monaco-editor/react'
import { EXAMPLES, type Example, type Lang } from '../samples'

interface Props {
  speed: number
  setSpeed: (s: number) => void
  zoom: number
  setZoom: (z: number) => void
  stepIdx: number
  stepCount: number
  language: Lang
  setLanguage: (l: Lang) => void
  code: string
  setCode: (c: string) => void
  onLoadExample: (ex: Example) => void
  stepCap: number
  setStepCap: (n: number) => void
  timeoutS: number
  setTimeoutS: (n: number) => void
  onRun: () => void
  loading: boolean
}

export default function Sidebar(props: Props) {
  const {
    speed, setSpeed, zoom, setZoom, stepIdx, stepCount, language, setLanguage,
    code, setCode, onLoadExample, stepCap, setStepCap, timeoutS, setTimeoutS, onRun, loading,
  } = props

  const patterns = [...new Set(EXAMPLES.map((e) => e.pattern))]

  return (
    <div className="sidebar">
      <div className="side-card">
        <div className="side-row">
          <span>Speed</span>
          <span className="side-val">{speed}</span>
        </div>
        <input type="range" min={1} max={30} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
      </div>
      <div className="side-card">
        <div className="side-row">
          <span>Zoom</span>
          <span className="side-val">{zoom.toFixed(2)}</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.05}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        />
      </div>
      <div className="side-card side-row">
        <span>Step</span>
        <span>
          <span className="side-val side-step">{stepCount === 0 ? '–' : stepIdx + 1}</span>
          <span className="side-dim"> / {stepCount === 0 ? '–' : stepCount}</span>
        </span>
      </div>
      <div className="side-card">
        <div className="side-row">
          <span>Patterns</span>
          <span className="side-dim">{EXAMPLES.length} examples</span>
        </div>
        <select
          className="example-select"
          value=""
          onChange={(e) => {
            const ex = EXAMPLES.find((x) => x.name === e.target.value)
            if (ex) onLoadExample(ex)
          }}
        >
          <option value="" disabled>
            load a pattern example…
          </option>
          {patterns.map((p) => (
            <optgroup key={p} label={p}>
              {EXAMPLES.filter((e) => e.pattern === p).map((e) => (
                <option key={e.name} value={e.name}>
                  {e.name} · {e.language}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div className="side-card side-config">
        <div className="side-heading">Configuration</div>
        <div className="side-label">Code Language</div>
        <div className="lang-tabs">
          {(['java', 'python'] as Lang[]).map((l) => (
            <button
              key={l}
              className={`lang-tab ${language === l ? 'lang-active' : 'lang-dim'}`}
              onClick={() => setLanguage(l)}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="side-label">Code</div>
        <div className="side-editor">
          <Editor
            height="100%"
            language={language}
            theme="vs-dark"
            value={code}
            onChange={(v) => setCode(v ?? '')}
            options={{
              minimap: { enabled: false },
              fontSize: 12,
              lineNumbers: 'off',
              folding: false,
              scrollBeyondLastLine: false,
              automaticLayout: true,
              renderLineHighlight: 'none',
              scrollbar: { verticalScrollbarSize: 6 },
            }}
          />
        </div>
        <div className="side-limits">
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
            timeout s
            <input
              type="number"
              value={timeoutS}
              min={1}
              max={120}
              onChange={(e) => setTimeoutS(Number(e.target.value) || 20)}
            />
          </label>
        </div>
        <button className="ok-btn" onClick={onRun} disabled={loading}>
          {loading ? 'Running…' : 'OK'}
        </button>
      </div>
    </div>
  )
}
