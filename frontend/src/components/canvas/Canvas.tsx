import type { Step } from '../../types'
import { buildListChains, buildTrees, collectRoots } from '../../lib/detect'
import LinkedListView from './LinkedListView'
import TreeView from './TreeView'

interface Props {
  step: Step
  prevStep: Step | null
  animMs: number
}

/** Structure diagrams (linked lists, trees) as staying.fun-style black cards.
 * Scalars, arrays, collections and maps live in the frame cards instead. */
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

  const sections: React.ReactNode[] = []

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
      <div className="structure-card" key={`chains-${cls}`}>
        <div className="structure-title">{cls}</div>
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
      <div className="structure-card" key={`tree-${tree.rootId}`}>
        <div className="structure-title">{o && 'class' in o ? o.class : 'tree'}</div>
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

  if (sections.length === 0) return null
  return <div className="structure-cards">{sections}</div>
}
