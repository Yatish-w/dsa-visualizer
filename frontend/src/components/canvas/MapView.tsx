import type { Heap, HeapObject, Value } from '../../types'
import { shortValue } from '../../lib/values'

const KEY_W = 90
const VAL_W = 110
const ROW_H = 28

interface Props {
  obj: HeapObject & { type: 'map' }
  prev?: HeapObject
  heap: Heap
  stepNo?: number
}

export default function MapView({ obj, prev, heap, stepNo = 0 }: Props) {
  const prevByKey = new Map<string, string>()
  if (prev && prev.type === 'map') {
    for (const [k, v] of prev.entries) prevByKey.set(JSON.stringify(k), JSON.stringify(v))
  }
  const n = Math.max(obj.entries.length, 1)
  const height = n * (ROW_H + 6) + 8
  const text = (v: Value) => shortValue(v, heap)

  return (
    <svg width={KEY_W + VAL_W + 30} height={height} className="viz-svg">
      {obj.entries.length === 0 && (
        <text x={8} y={24} className="svg-muted">
          (empty)
        </text>
      )}
      {obj.entries.map(([k, v], i) => {
        const kStr = JSON.stringify(k)
        const isNew = prev && prev.type === 'map' && !prevByKey.has(kStr)
        const changed =
          (prevByKey.has(kStr) && prevByKey.get(kStr) !== JSON.stringify(v)) || isNew
        const y = 4 + i * (ROW_H + 6)
        return (
          <g key={i} transform={`translate(4, ${y})`} className={isNew ? 'row-new' : ''}>
            <rect width={KEY_W} height={ROW_H} rx={4} className="cell cell-key" />
            <text x={KEY_W / 2} y={ROW_H / 2 + 4} textAnchor="middle" className="cell-text">
              {text(k)}
            </text>
            <text x={KEY_W + 11} y={ROW_H / 2 + 4} textAnchor="middle" className="svg-muted">
              →
            </text>
            <rect
              x={KEY_W + 22}
              width={VAL_W}
              height={ROW_H}
              rx={4}
              className={`cell ${changed ? 'cell-changed' : ''}`}
            />
            <text
              key={changed ? `c${stepNo}` : 'c'}
              x={KEY_W + 22 + VAL_W / 2}
              y={ROW_H / 2 + 4}
              textAnchor="middle"
              className={`cell-text ${changed ? 'cell-pop' : ''}`}
            >
              {text(v)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
