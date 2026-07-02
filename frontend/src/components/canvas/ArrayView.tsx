import type { Heap, HeapObject, Value } from '../../types'
import { primText, sameValue } from '../../lib/values'

const CELL = 46
const CELL_H = 36

interface Props {
  obj: HeapObject & { type: 'array' | 'collection' }
  prev?: HeapObject
  heap: Heap
  showIndices?: boolean
  endLabels?: [string, string] // e.g. ["head", "tail"]
  stepNo?: number
}

function itemsOf(obj: Props['obj']): Value[] {
  return obj.type === 'array' ? obj.items : obj.elements
}

export default function ArrayView({ obj, prev, heap, showIndices = true, endLabels, stepNo = 0 }: Props) {
  const items = itemsOf(obj)
  const prevItems =
    prev && (prev.type === 'array' || prev.type === 'collection') ? itemsOf(prev as Props['obj']) : null
  const n = Math.max(items.length, 1)
  const top = endLabels ? 16 : 4
  const width = n * CELL + 8
  const height = top + CELL_H + (showIndices ? 18 : 6)

  const cellText = (v: Value): string => {
    if (v.k === 'ref') {
      const t = heap[String(v.id)]
      if (t?.type === 'string') return JSON.stringify(t.value)
      if (t?.type === 'array') return `[${t.items.map(primText).slice(0, 4).join(',')}]`
      return t ? t.class : `#${v.id}`
    }
    return primText(v)
  }

  return (
    <svg width={width} height={height} className="viz-svg">
      {items.length === 0 && (
        <text x={8} y={top + 22} className="svg-muted">
          (empty)
        </text>
      )}
      {items.map((v, i) => {
        const changed = prevItems ? !sameValue(v, prevItems[i]) : false
        return (
          <g key={i} transform={`translate(${4 + i * CELL}, ${top})`}>
            <rect
              width={CELL}
              height={CELL_H}
              className={`cell ${changed ? 'cell-changed' : ''}`}
            />
            <text
              key={changed ? `c${stepNo}` : 'c'}
              x={CELL / 2}
              y={CELL_H / 2 + 4}
              textAnchor="middle"
              className={`cell-text ${changed ? 'cell-pop' : ''}`}
            >
              {cellText(v)}
            </text>
            {showIndices && (
              <text x={CELL / 2} y={CELL_H + 13} textAnchor="middle" className="svg-index">
                {i}
              </text>
            )}
          </g>
        )
      })}
      {endLabels && items.length > 0 && (
        <>
          <text x={4 + CELL / 2} y={11} textAnchor="middle" className="svg-endlabel">
            {endLabels[0]}
          </text>
          {items.length > 1 && (
            <text
              x={4 + (items.length - 1) * CELL + CELL / 2}
              y={11}
              textAnchor="middle"
              className="svg-endlabel"
            >
              {endLabels[1]}
            </text>
          )}
        </>
      )}
      {'truncated' in obj && obj.truncated && (
        <text x={width - 4} y={top + CELL_H / 2 + 4} textAnchor="end" className="svg-muted">
          …
        </text>
      )}
    </svg>
  )
}
