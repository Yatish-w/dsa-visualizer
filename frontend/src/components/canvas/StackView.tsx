import type { Heap, HeapObject, Value } from '../../types'
import { primText, sameValue } from '../../lib/values'

const W = 92
const H = 30

interface Props {
  obj: HeapObject & { type: 'collection' }
  prev?: HeapObject
  heap: Heap
  stepNo?: number
}

/** Vertical stack rendering: top element drawn on top.
 * java.util.Stack pushes at the END of its array; ArrayDeque pushes at the HEAD. */
export default function StackView({ obj, prev, heap, stepNo = 0 }: Props) {
  const topFirst: Value[] =
    obj.class === 'Stack' ? [...obj.elements].reverse() : obj.elements
  const prevTopFirst: Value[] | null =
    prev && prev.type === 'collection'
      ? prev.class === 'Stack'
        ? [...prev.elements].reverse()
        : prev.elements
      : null

  const n = Math.max(topFirst.length, 1)
  const height = n * H + 24
  const text = (v: Value) => (v.k === 'ref' ? heap[String(v.id)]?.class ?? `#${v.id}` : primText(v))

  return (
    <svg width={W + 44} height={height} className="viz-svg">
      {topFirst.length === 0 && (
        <text x={8} y={30} className="svg-muted">
          (empty)
        </text>
      )}
      {topFirst.map((v, i) => {
        // align diff from the BOTTOM so pushes/pops highlight the moving end
        const fromBottom = topFirst.length - 1 - i
        const prevV =
          prevTopFirst && fromBottom < prevTopFirst.length
            ? prevTopFirst[prevTopFirst.length - 1 - fromBottom]
            : undefined
        const changed = prevTopFirst ? !sameValue(v, prevV) : false
        return (
          <g key={i} transform={`translate(4, ${16 + i * H})`}>
            <rect width={W} height={H} className={`cell ${changed ? 'cell-changed' : ''}`} />
            <text
              key={changed ? `c${stepNo}` : 'c'}
              x={W / 2}
              y={H / 2 + 4}
              textAnchor="middle"
              className={`cell-text ${changed ? 'cell-pop' : ''}`}
            >
              {text(v)}
            </text>
            {i === 0 && (
              <text x={W + 8} y={H / 2 + 4} className="svg-endlabel">
                ← top
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
