import type { Heap } from '../../types'
import type { ListChain } from '../../lib/detect'
import { isNull, nodeLabel } from '../../lib/values'
import { isRef } from '../../lib/values'

const NODE_W = 56
const NODE_H = 36
const GAP = 34

interface Props {
  chain: ListChain
  heap: Heap
  prevHeap: Heap
  changedHeap: Set<string>
  labelsFor: (id: number) => string[]
}

export default function LinkedListView({ chain, heap, prevHeap, changedHeap, labelsFor }: Props) {
  const { ids, cyclic, nextField } = chain
  const anyLabels = ids.some((id) => labelsFor(id).length > 0)
  const labelH = anyLabels ? 34 : 6
  const lastObj = ids.length > 0 ? heap[String(ids[ids.length - 1])] : undefined
  const lastNext = lastObj?.type === 'object' ? lastObj.fields[nextField] : undefined
  const showNull = !cyclic && isNull(lastNext)
  const slots = ids.length + (showNull ? 1 : 0)
  const width = slots * (NODE_W + GAP) + 8
  const height = labelH + NODE_H + (cyclic ? 34 : 14)
  const markerId = `ll-arrow-${ids[0] ?? 'x'}`

  const xOf = (i: number) => 4 + i * (NODE_W + GAP)

  // cycle back-edge target
  let cycleTargetIdx = -1
  if (cyclic && ids.length > 0) {
    const lastObj = heap[String(ids[ids.length - 1])]
    if (lastObj?.type === 'object') {
      const nv = lastObj.fields[nextField]
      if (isRef(nv)) cycleTargetIdx = ids.indexOf(nv.id)
    }
  }

  return (
    <svg width={width} height={height} className="viz-svg">
      <defs>
        <marker id={markerId} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" className="svg-arrowhead" />
        </marker>
      </defs>
      {ids.map((id, i) => {
        const obj = heap[String(id)]
        if (obj?.type !== 'object') return null
        const changed = changedHeap.has(String(id)) && String(id) in prevHeap
        const isNew = !(String(id) in prevHeap) && Object.keys(prevHeap).length > 0
        const labels = labelsFor(id)
        const x = xOf(i)
        return (
          <g key={id} transform={`translate(${x}, ${labelH})`}>
            {labels.length > 0 && (
              <>
                <text x={NODE_W / 2} y={-20} textAnchor="middle" className="svg-pointer">
                  {labels.join(', ')}
                </text>
                <line
                  x1={NODE_W / 2}
                  y1={-16}
                  x2={NODE_W / 2}
                  y2={-2}
                  className="svg-pointer-line"
                  markerEnd={`url(#${markerId})`}
                />
              </>
            )}
            <rect
              width={NODE_W}
              height={NODE_H}
              rx={5}
              className={`node ${changed ? 'node-changed' : ''} ${isNew ? 'node-new' : ''}`}
            />
            <text x={NODE_W / 2} y={NODE_H / 2 + 4} textAnchor="middle" className="cell-text">
              {nodeLabel(obj) ?? obj.class}
            </text>
            {i < ids.length - 1 && (
              <line
                x1={NODE_W}
                y1={NODE_H / 2}
                x2={NODE_W + GAP - 2}
                y2={NODE_H / 2}
                className="svg-edge"
                markerEnd={`url(#${markerId})`}
              />
            )}
            {i === ids.length - 1 && showNull && (
              <line
                x1={NODE_W}
                y1={NODE_H / 2}
                x2={NODE_W + GAP - 2}
                y2={NODE_H / 2}
                className="svg-edge"
                markerEnd={`url(#${markerId})`}
              />
            )}
          </g>
        )
      })}
      {showNull && (
        <text
          x={xOf(ids.length) + 4}
          y={labelH + NODE_H / 2 + 4}
          className="svg-null"
        >
          null
        </text>
      )}
      {cyclic && cycleTargetIdx >= 0 && (
        <path
          d={`M ${xOf(ids.length - 1) + NODE_W / 2} ${labelH + NODE_H}
              C ${xOf(ids.length - 1) + NODE_W / 2} ${labelH + NODE_H + 26},
                ${xOf(cycleTargetIdx) + NODE_W / 2} ${labelH + NODE_H + 26},
                ${xOf(cycleTargetIdx) + NODE_W / 2} ${labelH + NODE_H + 2}`}
          className="svg-edge svg-cycle"
          fill="none"
          markerEnd={`url(#${markerId})`}
        />
      )}
    </svg>
  )
}
