import type { Step } from '../types'

interface Props {
  stepCount: number
  idx: number
  setIdx: (i: number) => void
  playing: boolean
  setPlaying: (p: boolean) => void
  speed: number
  setSpeed: (s: number) => void
  step: Step | null
}

export default function Controls(props: Props) {
  const { stepCount, idx, setIdx, playing, setPlaying, speed, setSpeed, step } = props
  const last = stepCount - 1
  const clamp = (i: number) => Math.max(0, Math.min(last, i))
  const disabled = stepCount === 0

  return (
    <div className="controls">
      <div className="controls-buttons">
        <button disabled={disabled || idx === 0} onClick={() => setIdx(0)} title="First step">
          ⏮
        </button>
        <button disabled={disabled || idx === 0} onClick={() => setIdx(clamp(idx - 1))} title="Step back">
          ◀
        </button>
        <button
          className="play"
          disabled={disabled}
          onClick={() => {
            if (!playing && idx >= last) setIdx(0)
            setPlaying(!playing)
          }}
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button disabled={disabled || idx >= last} onClick={() => setIdx(clamp(idx + 1))} title="Step forward">
          ▶▏
        </button>
        <button disabled={disabled || idx >= last} onClick={() => setIdx(last)} title="Last step">
          ⏭
        </button>
        <span className="step-counter">
          {stepCount === 0 ? '– / –' : `${idx + 1} / ${stepCount}`}
        </span>
        {step && <span className={`event-badge event-${step.event}`}>{step.event}</span>}
      </div>
      <input
        className="scrubber"
        type="range"
        min={0}
        max={Math.max(0, last)}
        value={idx}
        disabled={disabled}
        onChange={(e) => setIdx(Number(e.target.value))}
      />
      <div className="speed-row">
        <span>speed</span>
        <input
          type="range"
          min={1}
          max={30}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        />
        <span>{speed}/s</span>
      </div>
    </div>
  )
}
