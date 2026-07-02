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
}

export default function TreeView({ tree, heap, prevHeap, changedHeap, labelsFor }: Props) {
  const anyLabels = tree.nodes.some((n) => labelsFor(n.id).length > 0)
  const top = anyLabels ? 30 : 10
  const width = tree.width * SLOT_W + 8
  const height = top + (tree.height - 1) * LEVEL_H + R * 2 + 10

  const pos = new Map<number, { cx: number; cy: number }>()
  for (const n of tree.nodes) {
    pos.set(n.id, { cx: 4 + n.x * SLOT_W + SLOT_W / 2, cy: top + n.depth * LEVEL_H + R })
  }

  return (
    <svg width={width} height={height} className="viz-svg">
      {/* edges first, under the nodes */}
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
          <g key={n.id}>
            {labels.length > 0 && (
              <text x={p.cx} y={p.cy - R - 8} textAnchor="middle" className="svg-pointer">
                {labels.join(', ')}
              </text>
            )}
            <circle
              cx={p.cx}
              cy={p.cy}
              r={R}
              className={`node ${changed ? 'node-changed' : ''} ${isNew ? 'node-new' : ''}`}
            />
            <text x={p.cx} y={p.cy + 4} textAnchor="middle" className="cell-text">
              {nodeLabel(obj) ?? '·'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
