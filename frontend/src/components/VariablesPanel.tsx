import type { Frame, Heap } from '../types'
import { shortValue } from '../lib/values'

interface Props {
  frame: Frame | null
  heap: Heap
  changedVars: Set<string>
  stepNo: number
}

export default function VariablesPanel({ frame, heap, changedVars, stepNo }: Props) {
  if (!frame) return <div className="panel-empty">no frame</div>
  const rows: [string, string, boolean][] = []
  if (frame.this) {
    rows.push(['this', shortValue(frame.this, heap), changedVars.has(`${frame.id}.this`)])
  }
  for (const [name, v] of Object.entries(frame.locals)) {
    rows.push([name, shortValue(v, heap), changedVars.has(`${frame.id}.${name}`)])
  }
  if (rows.length === 0) return <div className="panel-empty">no locals yet</div>
  return (
    <div className="var-boxes">
      {rows.map(([name, value, changed]) => (
        <div key={name} className={`var-box ${changed ? 'var-box-hot' : ''}`}>
          <div className="var-box-name">{name}</div>
          {/* key remount replays the pop animation exactly when the value changed */}
          <div key={changed ? `c${stepNo}` : 'v'} className={`var-box-value ${changed ? 'var-box-pop' : ''}`}>
            {value}
          </div>
        </div>
      ))}
    </div>
  )
}
