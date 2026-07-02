import type { Step } from '../../types'
import {
  buildListChains,
  buildTrees,
  collectRoots,
  isStackLike,
} from '../../lib/detect'
import ArrayView from './ArrayView'
import StackView from './StackView'
import LinkedListView from './LinkedListView'
import TreeView from './TreeView'
import MapView from './MapView'
import ObjectView from './ObjectView'

interface Props {
  step: Step
  prevStep: Step | null
  animMs: number
}

export default function Canvas({ step, prevStep, animMs }: Props) {
  const heap = step.heap
  const prevHeap = prevStep?.heap ?? {}
  const changedHeap = new Set(step.changed.heap)
  const stepNo = step.step
  const roots = collectRoots(step.stack)
  const labelsById = new Map(roots.map((r) => [r.id, r.labels]))
  const labelsFor = (id: number) => labelsById.get(id) ?? []

  const chains = buildListChains(heap)
  const trees = buildTrees(heap)
  const nodeIds = new Set<number>([
    ...chains.flatMap((c) => c.ids),
    ...trees.flatMap((t) => t.nodes.map((n) => n.id)),
  ])

  // structures referenced directly by a variable, excluding node graphs (drawn separately)
  // and main's String[] args (noise on every trace)
  const rooted = roots.filter((r) => {
    if (nodeIds.has(r.id)) return false
    const obj = heap[String(r.id)]
    if (!obj) return false
    if (
      obj.type === 'array' &&
      obj.class === 'String[]' &&
      r.labels.every((l) => l.startsWith('args'))
    ) {
      return false
    }
    return true
  })

  const sections: React.ReactNode[] = []

  for (const r of rooted) {
    const obj = heap[String(r.id)]
    const prev = prevHeap[String(r.id)]
    const title = `${r.labels.join(', ')}${'class' in obj ? ` · ${obj.class}` : ''}`
    let view: React.ReactNode
    if (obj.type === 'array') {
      view = <ArrayView obj={obj} prev={prev} heap={heap} stepNo={stepNo} />
    } else if (obj.type === 'collection' && isStackLike(obj)) {
      view = <StackView obj={obj} prev={prev} heap={heap} stepNo={stepNo} />
    } else if (obj.type === 'collection') {
      view = (
        <ArrayView
          obj={obj}
          prev={prev}
          heap={heap}
          stepNo={stepNo}
          showIndices={obj.class !== 'HashSet' && obj.class !== 'TreeSet'}
          endLabels={obj.class === 'LinkedList' ? ['head', 'tail'] : undefined}
        />
      )
    } else if (obj.type === 'map') {
      view = <MapView obj={obj} prev={prev} heap={heap} stepNo={stepNo} />
    } else {
      view = <ObjectView obj={obj} heap={heap} changed={changedHeap.has(String(r.id))} />
    }
    sections.push(
      <div className="viz-item" key={`root-${r.id}`}>
        <div className="viz-title">{title}</div>
        {view}
      </div>,
    )
  }

  // one LinkedListView per node CLASS, all its chains in one SVG so nodes
  // glide between chains as pointers rewire
  const chainsByClass = new Map<string, typeof chains>()
  for (const chain of chains) {
    const o = heap[String(chain.ids[0])]
    const cls = o && 'class' in o ? o.class : 'list'
    const group = chainsByClass.get(cls) ?? []
    group.push(chain)
    chainsByClass.set(cls, group)
  }
  for (const [cls, group] of chainsByClass) {
    sections.push(
      <div className="viz-item" key={`chains-${cls}`}>
        <div className="viz-title">{cls}</div>
        <LinkedListView
          chains={group}
          heap={heap}
          prevHeap={prevHeap}
          changedHeap={changedHeap}
          labelsFor={labelsFor}
          animMs={animMs}
          stepNo={stepNo}
        />
      </div>,
    )
  }

  trees.forEach((tree) => {
    const o = heap[String(tree.rootId)]
    sections.push(
      <div className="viz-item" key={`tree-${tree.rootId}`}>
        <div className="viz-title">{o && 'class' in o ? o.class : 'tree'}</div>
        <TreeView
          tree={tree}
          heap={heap}
          prevHeap={prevHeap}
          changedHeap={changedHeap}
          labelsFor={labelsFor}
          animMs={animMs}
          stepNo={stepNo}
        />
      </div>,
    )
  })

  return (
    <div className="canvas">
      {sections.length === 0 && <div className="panel-empty">no data structures in scope</div>}
      {sections}
      {step.heapOverflow && (
        <div className="viz-warning">heap object limit reached — some structures omitted</div>
      )}
    </div>
  )
}
