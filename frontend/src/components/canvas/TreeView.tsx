import type { Heap } from '../../types'
import type { TreeShape } from '../../lib/detect'
import { nodeLabel } from '../../lib/values'

const SLOT_W = 52
const LEVEL_H = 60
const R = 18

interface Props {
  tree: TreeShape
  heap: Heap
  prevHeap: Heap
  changedHeap: Set<string>
  labelsFor: (id: number) => string[]
  animMs: number
  stepNo: number
}

export default function TreeView({ tree, heap, prevHeap, changedHeap, labelsFor, animMs, stepNo }: Props) {
  const anyLabels = tree.nodes.some((n) => labelsFor(n.id).length > 0)
  const top = anyLabels ? 30 : 10
  const width = tree.width * SLOT_W + 8
  const height = top + (tree.height - 1) * LEVEL_H + R * 2 + 10
  const glide = { transition: `transform ${animMs}ms ease` }

  const pos = new Map<number, { cx: number; cy: number }>()
  for (const n of tree.nodes) {
    pos.set(n.id, { cx: 4 + n.x * SLOT_W + SLOT_W / 2, cy: top + n.depth * LEVEL_H + R })
  }

  return (
    <svg width={width} height={height} className="viz-svg">
      {/* edges first, under the nodes (they snap; nodes glide) */}
      {tree.nodes.map((n) => {
        const p = pos.get(n.id)!
        return (['left', 'right'] as const).map((side) => {
          const childId = n[side]
          if (childId == null) return null
          const c = pos.get(childId)
          if (!c) return null
          return (
            <line
              key={`${n.id}-${side}`}
              x1={p.cx}
              y1={p.cy}
              x2={c.cx}
              y2={c.cy}
              className="svg-edge"
            />
          )
        })
      })}
      {tree.nodes.map((n) => {
        const obj = heap[String(n.id)]
        if (obj?.type !== 'object') return null
        const p = pos.get(n.id)!
        const changed = changedHeap.has(String(n.id)) && String(n.id) in prevHeap
        const isNew = !(String(n.id) in prevHeap) && Object.keys(prevHeap).length > 0
        const labels = labelsFor(n.id)
        return (
          <g key={n.id} style={{ transform: `translate(${p.cx}px, ${p.cy}px)`, ...glide }}>
            {labels.length > 0 && (
              <text x={0} y={-R - 8} textAnchor="middle" className="svg-pointer">
                {labels.join(', ')}
              </text>
            )}
            <rect
              x={-R - 3}
              y={-R + 2}
              width={(R + 3) * 2}
              height={(R - 2) * 2}
              rx={10}
              className={`node ${changed ? 'node-changed' : ''} ${isNew ? 'node-new' : ''}`}
            />
            <text
              key={changed ? `t${stepNo}` : 't'}
              y={4}
              textAnchor="middle"
              className={`cell-text ${changed ? 'cell-pop' : ''}`}
            >
              {nodeLabel(obj) ?? '·'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
