import { useId } from 'react'
import type { Heap } from '../../types'
import type { ListChain } from '../../lib/detect'
import { isNull, isRef, nodeLabel } from '../../lib/values'

const NODE_W = 56
const NODE_H = 36
const GAP = 38
const PITCH_X = NODE_W + GAP
const LABEL_H = 44
const ROW_PITCH = LABEL_H + NODE_H + 30

interface Props {
  chains: ListChain[] // every chain of one node class, in ONE coordinate space
  heap: Heap
  prevHeap: Heap
  changedHeap: Set<string>
  labelsFor: (id: number) => string[]
  animMs: number
  stepNo: number
}

/** All chains render in a single SVG so a node that moves between chains
 * (e.g. from the un-reversed remainder to the reversed prefix) glides there. */
export default function LinkedListView(props: Props) {
  const { chains, heap, prevHeap, changedHeap, labelsFor, animMs, stepNo } = props
  const markerId = useId().replace(/[^a-zA-Z0-9]/g, '') + 'arw'

  const pos = new Map<number, { x: number; y: number }>()
  chains.forEach((chain, row) => {
    chain.ids.forEach((id, i) => {
      pos.set(id, { x: 4 + i * PITCH_X, y: LABEL_H + row * ROW_PITCH })
    })
  })

  const maxSlots = Math.max(...chains.map((c) => c.ids.length + 1), 1)
  const width = maxSlots * PITCH_X + 8
  const height = chains.length * ROW_PITCH + 4
  const glide = { transition: `transform ${animMs}ms ease` }

  const nextIdOf = (id: number): number | null => {
    const obj = heap[String(id)]
    if (obj?.type !== 'object') return null
    for (const chain of chains) {
      if (chain.ids.includes(id)) {
        const v = obj.fields[chain.nextField]
        return isRef(v) ? v.id : null
      }
    }
    return null
  }

  const nodes: React.ReactNode[] = []
  const edges: React.ReactNode[] = []
  const labels: React.ReactNode[] = []
  const nulls: React.ReactNode[] = []

  for (const chain of chains) {
    chain.ids.forEach((id, i) => {
      const obj = heap[String(id)]
      if (obj?.type !== 'object') return
      const p = pos.get(id)!
      const changed = changedHeap.has(String(id)) && String(id) in prevHeap
      const isNew = !(String(id) in prevHeap) && Object.keys(prevHeap).length > 0
      const text = nodeLabel(obj) ?? obj.class

      nodes.push(
        <g key={`n${id}`} style={{ transform: `translate(${p.x}px, ${p.y}px)`, ...glide }}>
          <rect
            width={NODE_W}
            height={NODE_H}
            rx={5}
            className={`node ${changed ? 'node-changed' : ''} ${isNew ? 'node-new' : ''}`}
          />
          <text
            key={changed ? `t${stepNo}` : 't'}
            x={NODE_W / 2}
            y={NODE_H / 2 + 4}
            textAnchor="middle"
            className={`cell-text ${changed ? 'cell-pop' : ''}`}
          >
            {text}
          </text>
        </g>,
      )

      // outgoing edge
      const nid = nextIdOf(id)
      if (nid != null && pos.has(nid)) {
        const t = pos.get(nid)!
        const adjacent = t.y === p.y && t.x === p.x + PITCH_X
        if (adjacent) {
          edges.push(
            <g key={`e${id}`} style={{ transform: `translate(${p.x}px, ${p.y}px)`, ...glide }}>
              <line
                x1={NODE_W + 2}
                y1={NODE_H / 2}
                x2={NODE_W + GAP - 3}
                y2={NODE_H / 2}
                className="svg-edge"
                markerEnd={`url(#${markerId})`}
              />
            </g>,
          )
        } else {
          // back-edge (cycle) or cross-chain edge: curved path under the rows
          const x1 = p.x + NODE_W / 2
          const y1 = p.y + NODE_H
          const x2 = t.x + NODE_W / 2
          const y2 = t.y + NODE_H
          const dip = Math.max(y1, y2) + 22
          edges.push(
            <path
              key={`e${id}`}
              d={`M ${x1} ${y1} C ${x1} ${dip}, ${x2} ${dip}, ${x2} ${y2 + 3}`}
              className="svg-edge svg-cycle"
              fill="none"
              markerEnd={`url(#${markerId})`}
            />,
          )
        }
      } else if (i === chain.ids.length - 1 && !chain.cyclic) {
        const obj2 = heap[String(id)]
        const nv = obj2?.type === 'object' ? obj2.fields[chain.nextField] : undefined
        if (isNull(nv)) {
          nulls.push(
            <g key={`z${id}`} style={{ transform: `translate(${p.x}px, ${p.y}px)`, ...glide }}>
              <line
                x1={NODE_W + 2}
                y1={NODE_H / 2}
                x2={NODE_W + GAP - 3}
                y2={NODE_H / 2}
                className="svg-edge"
                markerEnd={`url(#${markerId})`}
              />
              <text x={NODE_W + GAP + 4} y={NODE_H / 2 + 4} className="svg-null">
                null
              </text>
            </g>,
          )
        }
      }
    })
  }

  // pointer labels, keyed by NAME so `curr`/`prev` slide from node to node
  const stackIndex = new Map<number, number>()
  for (const chain of chains) {
    for (const id of chain.ids) {
      for (const label of labelsFor(id)) {
        const p = pos.get(id)!
        const lane = stackIndex.get(id) ?? 0
        stackIndex.set(id, lane + 1)
        labels.push(
          <g
            key={`L${label}`}
            style={{ transform: `translate(${p.x + NODE_W / 2}px, ${p.y}px)`, ...glide }}
          >
            <text x={0} y={-10 - lane * 14} textAnchor="middle" className="svg-pointer">
              {label}
            </text>
            {lane === 0 && (
              <line x1={0} y1={-7} x2={0} y2={-2} className="svg-pointer-line" markerEnd={`url(#${markerId})`} />
            )}
          </g>,
        )
      }
    }
  }

  return (
    <svg width={width} height={height} className="viz-svg">
      <defs>
        <marker id={markerId} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" className="svg-arrowhead" />
        </marker>
      </defs>
      {edges}
      {nulls}
      {nodes}
      {labels}
    </svg>
  )
}
