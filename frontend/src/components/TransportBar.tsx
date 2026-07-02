interface Props {
  stepCount: number
  idx: number
  setIdx: (i: number) => void
  playing: boolean
  setPlaying: (p: boolean) => void
}

export default function TransportBar({ stepCount, idx, setIdx, playing, setPlaying }: Props) {
  const last = stepCount - 1
  const disabled = stepCount === 0
  return (
    <div className="transport">
      <input
        className="transport-scrub"
        type="range"
        min={0}
        max={Math.max(0, last)}
        value={idx}
        disabled={disabled}
        onChange={(e) => setIdx(Number(e.target.value))}
      />
      <div className="transport-buttons">
        <button disabled={disabled || idx === 0} onClick={() => setIdx(0)} title="Restart">
          ⏮
        </button>
        <button disabled={disabled || idx === 0} onClick={() => setIdx(Math.max(0, idx - 1))} title="Step back">
          ◁
        </button>
        <button
          className="transport-play"
          disabled={disabled}
          onClick={() => {
            if (!playing && idx >= last) setIdx(0)
            setPlaying(!playing)
          }}
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? '❚❚' : '▷'}
        </button>
        <button
          disabled={disabled || idx >= last}
          onClick={() => setIdx(Math.min(last, idx + 1))}
          title="Step forward"
        >
          ▷▏
        </button>
        <button disabled={disabled || idx >= last} onClick={() => setIdx(last)} title="Last step">
          ⏭
        </button>
      </div>
    </div>
  )
}
