import type { Heap, HeapObject, Ref, Value } from '../types'

export function isRef(v: Value | undefined | null): v is Ref {
  return !!v && v.k === 'ref'
}

export function isNull(v: Value | undefined | null): boolean {
  return !v || (v.k === 'prim' && v.v === null)
}

export function primText(v: Value): string {
  if (v.k === 'ref') return `→#${v.id}`
  if (v.v === null) return 'null'
  if (typeof v.v === 'string') return v.v
  return String(v.v)
}

/** Compact one-line rendering of any value, dereferencing one level into the heap. */
export function shortValue(v: Value | undefined, heap: Heap): string {
  if (!v) return '?'
  if (v.k === 'prim') {
    if (v.v === null) return 'null'
    if (typeof v.v === 'string') return JSON.stringify(v.v)
    return String(v.v)
  }
  const obj = heap[String(v.id)]
  if (!obj) return `ref#${v.id}`
  return summarize(obj, heap)
}

export function summarize(obj: HeapObject, heap: Heap): string {
  switch (obj.type) {
    case 'array': {
      const items = obj.items.slice(0, 8).map((x) => inline(x, heap))
      return `[${items.join(', ')}${obj.length > 8 ? ', …' : ''}]`
    }
    case 'collection': {
      const items = obj.elements.slice(0, 8).map((x) => inline(x, heap))
      return `${obj.class}(${obj.size}) [${items.join(', ')}${obj.size > 8 ? ', …' : ''}]`
    }
    case 'map': {
      const items = obj.entries.slice(0, 5).map(([k, v]) => `${inline(k, heap)}:${inline(v, heap)}`)
      return `${obj.class}(${obj.size}) {${items.join(', ')}${obj.size > 5 ? ', …' : ''}}`
    }
    case 'string':
      return JSON.stringify(obj.value)
    case 'object': {
      const label = nodeLabel(obj)
      return label != null ? `${obj.class}(${label})` : obj.class
    }
    case 'opaque':
      return obj.class
  }
}

function inline(v: Value, heap: Heap): string {
  if (v.k === 'prim') {
    if (v.v === null) return 'null'
    if (typeof v.v === 'string') return JSON.stringify(v.v)
    return String(v.v)
  }
  const obj = heap[String(v.id)]
  if (!obj) return `#${v.id}`
  if (obj.type === 'object') {
    const label = nodeLabel(obj)
    return label != null ? `${obj.class}(${label})` : obj.class
  }
  if (obj.type === 'string') return JSON.stringify(obj.value)
  if (obj.type === 'array') return `${obj.class}[${obj.length}]`
  return obj.class
}

/** The primary display value of a node-like object: val/value/key, else its first primitive field. */
export function nodeLabel(obj: HeapObject): string | null {
  if (obj.type !== 'object') return null
  const f = obj.fields
  for (const name of ['val', 'value', 'key', 'data']) {
    const v = f[name]
    if (v && v.k === 'prim' && v.v !== null) return String(v.v)
  }
  for (const v of Object.values(f)) {
    if (v.k === 'prim' && v.v !== null && typeof v.v !== 'boolean') return String(v.v)
  }
  return null
}

/** Deep-equal on the serialized encodings (they are small plain JSON values). */
export function sameValue(a: Value | undefined, b: Value | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
