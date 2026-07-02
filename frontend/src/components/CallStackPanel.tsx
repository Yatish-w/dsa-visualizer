import type { Frame, Heap, Value } from '../types'
import { shortValue } from '../lib/values'

interface Props {
  stack: Frame[] // bottom -> top
  heap: Heap
  selected: number // index into stack
  onSelect: (i: number) => void
  returnValue?: Value
}

export default function CallStackPanel({ stack, heap, selected, onSelect, returnValue }: Props) {
  const frames = [...stack].reverse() // render top first
  return (
    <div className="callstack">
      {returnValue !== undefined && (
        <div className="return-value">return → {shortValue(returnValue, heap)}</div>
      )}
      {frames.map((f, i) => {
        const stackIdx = stack.length - 1 - i
        return (
          <div
            key={f.id}
            className={`stack-frame ${stackIdx === selected ? 'selected' : ''}`}
            onClick={() => onSelect(stackIdx)}
            style={{ paddingLeft: 8 + i * 0 }}
          >
            <span className="frame-depth">{stack.length - 1 - i === 0 ? '' : '↳ '}</span>
            <span className="frame-fn">{f.function}</span>
            <span className="frame-cls">{f.class}</span>
            <span className="frame-line">:{f.line}</span>
          </div>
        )
      })}
      {frames.length === 0 && <div className="panel-empty">no frames</div>}
    </div>
  )
}
