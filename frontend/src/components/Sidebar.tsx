import Editor from '@monaco-editor/react'

interface Props {
  speed: number
  setSpeed: (s: number) => void
  zoom: number
  setZoom: (z: number) => void
  stepIdx: number
  stepCount: number
  code: string
  setCode: (c: string) => void
  stepCap: number
  setStepCap: (n: number) => void
  timeoutS: number
  setTimeoutS: (n: number) => void
  onRun: () => void
  loading: boolean
}

export default function Sidebar(props: Props) {
  const {
    speed, setSpeed, zoom, setZoom, stepIdx, stepCount,
    code, setCode, stepCap, setStepCap, timeoutS, setTimeoutS, onRun, loading,
  } = props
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
      <div className="side-card side-config">
        <div className="side-heading">Configuration</div>
        <div className="side-label">Code Language</div>
        <div className="lang-tabs">
          <span className="lang-tab lang-active">java</span>
          <span className="lang-tab lang-dim">python (later)</span>
        </div>
        <div className="side-label">Code</div>
        <div className="side-editor">
          <Editor
            height="100%"
            language="java"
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
