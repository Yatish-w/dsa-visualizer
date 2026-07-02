import type { Frame, Heap, HeapObject } from '../types'
import { isRef } from './values'

export type NodeKind = 'list' | 'tree'

const STACK_CLASSES = new Set(['Stack', 'ArrayDeque', 'LinkedBlockingDeque'])

/** Classify an object-typed heap entry as a linked-list node, tree node, or neither. */
export function nodeKind(obj: HeapObject, heap: Heap): NodeKind | null {
  if (obj.type !== 'object') return null
  const f = obj.fields
  if ('left' in f && 'right' in f) return 'tree'
  if ('next' in f) return 'list'
  // fallback: count fields that reference an object of the same class
  let selfRefs = 0
  for (const v of Object.values(f)) {
    if (isRef(v)) {
      const t = heap[String(v.id)]
      if (t && t.type === 'object' && t.class === obj.class) selfRefs++
    }
  }
  if (selfRefs === 1) return 'list'
  if (selfRefs >= 2) return 'tree'
  return null
}

export function isStackLike(obj: HeapObject): boolean {
  return obj.type === 'collection' && STACK_CLASSES.has(obj.class)
}

/** The pointer field a list-node class uses (usually "next"). */
export function listNextField(obj: HeapObject & { type: 'object' }): string {
  if ('next' in obj.fields) return 'next'
  for (const [name, v] of Object.entries(obj.fields)) {
    if (isRef(v)) return name
  }
  return 'next'
}

export interface RootRef {
  id: number
  labels: string[] // variable names pointing directly at this object
}

/** Collect heap ids directly referenced by locals/`this` across all frames (top frame's names win). */
export function collectRoots(stack: Frame[]): RootRef[] {
  const byId = new Map<number, string[]>()
  const topIdx = stack.length - 1
  for (let i = stack.length - 1; i >= 0; i--) {
    const frame = stack[i]
    const suffix = i === topIdx ? '' : ` (${frame.function})`
    const entries: [string, typeof frame.locals[string]][] = Object.entries(frame.locals)
    if (frame.this) entries.push(['this', frame.this])
    for (const [name, v] of entries) {
      if (!isRef(v)) continue
      const labels = byId.get(v.id) ?? []
      const label = name + suffix
      if (!labels.includes(label)) labels.push(label)
      byId.set(v.id, labels)
    }
  }
  return [...byId.entries()].map(([id, labels]) => ({ id, labels }))
}

export interface ListChain {
  ids: number[] // node ids in next-order
  cyclic: boolean
  nextField: string
}

/** Group all list-kind nodes in the heap into chains by following their next pointers. */
export function buildListChains(heap: Heap): ListChain[] {
  const nodes = new Map<number, HeapObject & { type: 'object' }>()
  for (const [id, obj] of Object.entries(heap)) {
    if (obj.type === 'object' && nodeKind(obj, heap) === 'list') nodes.set(Number(id), obj)
  }
  if (nodes.size === 0) return []

  const nextOf = (id: number): number | null => {
    const obj = nodes.get(id)!
    const v = obj.fields[listNextField(obj)]
    return isRef(v) && nodes.has(v.id) ? v.id : null
  }

  const hasIncoming = new Set<number>()
  for (const id of nodes.keys()) {
    const n = nextOf(id)
    if (n != null) hasIncoming.add(n)
  }

  const visited = new Set<number>()
  const chains: ListChain[] = []
  const walk = (start: number) => {
    const obj = nodes.get(start)!
    const chain: ListChain = { ids: [], cyclic: false, nextField: listNextField(obj) }
    let cur: number | null = start
    while (cur != null && !visited.has(cur)) {
      visited.add(cur)
      chain.ids.push(cur)
      cur = nextOf(cur)
    }
    if (cur != null && chain.ids.includes(cur)) chain.cyclic = true
    chains.push(chain)
  }
  // heads first (no incoming edge), then anything left (pure cycles)
  for (const id of nodes.keys()) if (!hasIncoming.has(id) && !visited.has(id)) walk(id)
  for (const id of nodes.keys()) if (!visited.has(id)) walk(id)
  return chains
}

export interface TreeLayoutNode {
  id: number
  x: number // inorder index
  depth: number
  left: number | null
  right: number | null
}

export interface TreeShape {
  rootId: number
  nodes: TreeLayoutNode[]
  width: number // number of inorder slots
  height: number // max depth + 1
}

/** Group all tree-kind nodes into trees rooted at nodes with no incoming edges; inorder layout. */
export function buildTrees(heap: Heap): TreeShape[] {
  const nodes = new Map<number, HeapObject & { type: 'object' }>()
  for (const [id, obj] of Object.entries(heap)) {
    if (obj.type === 'object' && nodeKind(obj, heap) === 'tree') nodes.set(Number(id), obj)
  }
  if (nodes.size === 0) return []

  const childOf = (id: number, side: 'left' | 'right'): number | null => {
    const v = nodes.get(id)!.fields[side]
    return isRef(v) && nodes.has(v.id) ? v.id : null
  }

  const hasIncoming = new Set<number>()
  for (const id of nodes.keys()) {
    for (const side of ['left', 'right'] as const) {
      const c = childOf(id, side)
      if (c != null) hasIncoming.add(c)
    }
  }

  const globalVisited = new Set<number>()
  const trees: TreeShape[] = []
  const build = (rootId: number) => {
    const out: TreeLayoutNode[] = []
    let counter = 0
    let maxDepth = 0
    const visit = (id: number, depth: number): void => {
      if (globalVisited.has(id)) return // guard against shared/cyclic structure
      globalVisited.add(id)
      maxDepth = Math.max(maxDepth, depth)
      const left = childOf(id, 'left')
      const right = childOf(id, 'right')
      if (left != null) visit(left, depth + 1)
      const x = counter++
      out.push({ id, x, depth, left, right })
      if (right != null) visit(right, depth + 1)
    }
    visit(rootId, 0)
    trees.push({ rootId, nodes: out, width: counter, height: maxDepth + 1 })
  }
  for (const id of nodes.keys()) if (!hasIncoming.has(id) && !globalVisited.has(id)) build(id)
  for (const id of nodes.keys()) if (!globalVisited.has(id)) build(id)
  return trees
}
