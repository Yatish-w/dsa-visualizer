import type { Frame, Heap, HeapObject, Step, Value } from '../types'
import { isRef, primText, sameValue, shortValue, summarize } from '../lib/values'
import { nodeKind } from '../lib/detect'

interface Props {
  step: Step
  prevStep: Step | null
}

/** One white pill: tiny name above (inside the black card), big value inside. */
function Pill({
  name,
  value,
  hot,
  stepNo,
  sub,
  marker,
}: {
  name?: string
  value: string
  hot: boolean
  stepNo: number
  sub?: string
  marker?: string
}) {
  return (
    <div className="pillbox">
      {name != null && <div className="pill-name">{name}</div>}
      <div key={hot ? `h${stepNo}` : 'v'} className={`pill ${hot ? 'pill-hot pill-pop' : ''}`}>
        {value}
      </div>
      {sub != null && <div className="pill-sub">{sub}</div>}
      {marker != null && (
        <div key={`m-${marker}`} className="pill-marker">
          ↑ {marker}
        </div>
      )}
    </div>
  )
}

/** Names that plausibly index into an array — keeps `best`/`sum`-style ints from
 * being drawn as pointers just because their value is in range. */
const INDEX_NAMES = new Set([
  'i', 'j', 'k', 'l', 'r', 'p', 'q', 'lo', 'hi', 'mid', 'low', 'high',
  'left', 'right', 'start', 'end', 'fast', 'slow', 'pos', 'idx', 'cur', 'curr',
])

function isIndexName(name: string): boolean {
  const n = name.toLowerCase()
  return INDEX_NAMES.has(n) || n.endsWith('idx') || n.endsWith('ptr') || n.endsWith('pointer')
}

function cellText(v: Value, heap: Heap): string {
  if (v.k === 'prim') return primText(v)
  const obj = heap[String(v.id)]
  if (!obj) return `#${v.id}`
  if (obj.type === 'string') return `"${obj.value}"`
  return summarize(obj, heap)
}

/** A row of pills for an array/collection, indices below, changed cells salmon. */
function PillRow({
  name,
  items,
  prevItems,
  heap,
  stepNo,
  cls,
  vertical,
  pointers,
}: {
  name: string
  items: Value[]
  prevItems: Value[] | null
  heap: Heap
  stepNo: number
  cls: string
  vertical?: boolean
  pointers?: Map<number, string[]>
}) {
  return (
    <div className="pillrow-block">
      <div className="pill-name">
        {name} <span className="pill-cls">{cls}</span>
      </div>
      {items.length === 0 ? (
        <div className="pill pill-empty">∅</div>
      ) : (
        <div className={vertical ? 'pillcol' : 'pillrow'}>
          {items.map((v, i) => {
            const changed = prevItems ? !sameValue(v, prevItems[i]) : false
            const marker = pointers?.get(i)?.join(' ')
            return (
              <Pill
                key={i}
                value={cellText(v, heap)}
                hot={changed}
                stepNo={stepNo}
                sub={String(i)}
                marker={marker}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Map index-like int locals (l, r, mid, i…) onto the cells they point at. */
function indexPointers(entries: [string, Value][], arrayName: string, length: number): Map<number, string[]> {
  const pointers = new Map<number, string[]>()
  for (const [name, v] of entries) {
    if (name === arrayName || v.k !== 'prim' || typeof v.v !== 'number') continue
    if (!Number.isInteger(v.v) || v.v < 0 || v.v >= length) continue
    if (!isIndexName(name)) continue
    const list = pointers.get(v.v) ?? []
    list.push(name)
    pointers.set(v.v, list)
  }
  return pointers
}

function MapPills({
  name,
  obj,
  prev,
  heap,
  stepNo,
}: {
  name: string
  obj: HeapObject & { type: 'map' }
  prev?: HeapObject
  heap: Heap
  stepNo: number
}) {
  const prevByKey = new Map<string, string>()
  if (prev && prev.type === 'map') {
    for (const [k, v] of prev.entries) prevByKey.set(JSON.stringify(k), JSON.stringify(v))
  }
  return (
    <div className="pillrow-block">
      <div className="pill-name">
        {name} <span className="pill-cls">{obj.class}</span>
      </div>
      {obj.entries.length === 0 ? (
        <div className="pill pill-empty">∅</div>
      ) : (
        <div className="map-rows">
          {obj.entries.map(([k, v], i) => {
            const kStr = JSON.stringify(k)
            const isNew = prev && prev.type === 'map' && !prevByKey.has(kStr)
            const changed = (prevByKey.has(kStr) && prevByKey.get(kStr) !== JSON.stringify(v)) || !!isNew
            return (
              <div key={i} className={`map-row ${isNew ? 'row-new' : ''}`}>
                <div className="pill pill-key">{cellText(k, heap)}</div>
                <span className="map-arrow">→</span>
                <div key={changed ? `h${stepNo}` : 'v'} className={`pill ${changed ? 'pill-hot pill-pop' : ''}`}>
                  {cellText(v, heap)}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function frameSignature(frame: Frame): string {
  const params = Object.keys(frame.locals).slice(0, 3).join(', ')
  return `${frame.function}(${params})`
}

/** staying.fun-style scope cards: one black card per stack frame,
 * innermost last, connected by a spine. */
export default function FrameCards({ step, prevStep }: Props) {
  const heap = step.heap
  const prevHeap = prevStep?.heap ?? {}
  const changedVars = new Set(step.changed.vars)
  const stepNo = step.step

  // each structured object is drawn fully only in the INNERMOST frame that
  // references it; outer frames show a small tag (kills the repeated-array noise
  // in recursion, where every frame shares `result`)
  const ownerFrame = new Map<number, number>()
  step.stack.forEach((frame, fi) => {
    const es: Value[] = [...Object.values(frame.locals)]
    if (frame.this) es.push(frame.this)
    for (const v of es) if (isRef(v)) ownerFrame.set(v.id, fi)
  })

  return (
    <div className="frame-cards">
      {step.stack.map((frame, fi) => {
        const isTop = fi === step.stack.length - 1
        const entries: [string, Value][] = []
        if (frame.this) entries.push(['this', frame.this])
        entries.push(...Object.entries(frame.locals))

        const prims: React.ReactNode[] = []
        const structures: React.ReactNode[] = []

        for (const [name, v] of entries) {
          const hot = changedVars.has(`${frame.id}.${name}`)
          if (isRef(v)) {
            const obj = heap[String(v.id)]
            const prev = prevHeap[String(v.id)]
            const ownedHere = ownerFrame.get(v.id) === fi
            if (
              !ownedHere &&
              (obj?.type === 'array' || obj?.type === 'collection' || obj?.type === 'map')
            ) {
              // drawn in an inner frame already; just tag it here
              prims.push(
                <Pill key={name} name={name} value={`↓ ${obj.class}`} hot={hot} stepNo={stepNo} />,
              )
              continue
            }
            if (obj?.type === 'array') {
              if (name === 'args' && obj.class === 'String[]') continue
              // 2D arrays render as stacked rows
              const is2d = obj.items.some((x) => isRef(x) && heap[String((x as { id: number }).id)]?.type === 'array')
              if (is2d) {
                structures.push(
                  <div key={name} className="pillrow-block">
                    <div className="pill-name">
                      {name} <span className="pill-cls">{obj.class}</span>
                    </div>
                    <div className="pillgrid">
                      {obj.items.map((row, ri) => {
                        const rowObj = isRef(row) ? heap[String(row.id)] : undefined
                        const prevRowObj = isRef(row) ? prevHeap[String(row.id)] : undefined
                        if (rowObj?.type !== 'array') {
                          return <Pill key={ri} value={cellText(row, heap)} hot={false} stepNo={stepNo} sub={String(ri)} />
                        }
                        return (
                          <div key={ri} className="pillrow">
                            {rowObj.items.map((cell, ci) => {
                              const prevCell =
                                prevRowObj?.type === 'array' ? prevRowObj.items[ci] : undefined
                              const cellHot = prevStep ? !sameValue(cell, prevCell) : false
                              return (
                                <Pill
                                  key={ci}
                                  value={cellText(cell, heap)}
                                  hot={cellHot}
                                  stepNo={stepNo}
                                  sub={ri === obj.items.length - 1 ? String(ci) : undefined}
                                />
                              )
                            })}
                          </div>
                        )
                      })}
                    </div>
                  </div>,
                )
              } else {
                structures.push(
                  <PillRow
                    key={name}
                    name={name}
                    items={obj.items}
                    prevItems={prev?.type === 'array' ? prev.items : null}
                    heap={heap}
                    stepNo={stepNo}
                    cls={obj.class}
                    pointers={indexPointers(entries, name, obj.items.length)}
                  />,
                )
              }
            } else if (obj?.type === 'collection') {
              const vertical = obj.class === 'Stack' || obj.class === 'ArrayDeque'
              const items = obj.class === 'Stack' ? [...obj.elements].reverse() : obj.elements
              const prevItems =
                prev?.type === 'collection'
                  ? prev.class === 'Stack'
                    ? [...prev.elements].reverse()
                    : prev.elements
                  : null
              structures.push(
                <PillRow
                  key={name}
                  name={name}
                  items={items}
                  prevItems={prevItems}
                  heap={heap}
                  stepNo={stepNo}
                  cls={`${obj.class}${vertical ? ' · top first' : ''}`}
                  vertical={vertical}
                />,
              )
            } else if (obj?.type === 'map') {
              structures.push(
                <MapPills key={name} name={name} obj={obj} prev={prev} heap={heap} stepNo={stepNo} />,
              )
            } else if (obj?.type === 'string') {
              prims.push(
                <Pill key={name} name={name} value={`"${obj.value}"`} hot={hot} stepNo={stepNo} />,
              )
            } else if (obj?.type === 'object' && nodeKind(obj, heap) != null) {
              // list/tree nodes are drawn in the structure diagrams; show a small tag pill
              prims.push(
                <Pill key={name} name={name} value={shortValue(v, heap)} hot={hot} stepNo={stepNo} />,
              )
            } else {
              prims.push(
                <Pill key={name} name={name} value={shortValue(v, heap)} hot={hot} stepNo={stepNo} />,
              )
            }
          } else if (typeof v.v === 'string' && v.v.length >= 2 && v.v.length <= 40) {
            // short strings become character pill rows so l/r/i markers land on them
            const chars: Value[] = [...v.v].map((ch) => ({ k: 'prim', v: ch }))
            const prevFrame = prevStep?.stack.find((f) => f.id === frame.id)
            const pv = prevFrame?.locals[name]
            const prevChars: Value[] | null =
              pv && pv.k === 'prim' && typeof pv.v === 'string'
                ? [...pv.v].map((ch) => ({ k: 'prim', v: ch }))
                : null
            structures.push(
              <PillRow
                key={name}
                name={name}
                items={chars}
                prevItems={prevChars}
                heap={heap}
                stepNo={stepNo}
                cls="str"
                pointers={indexPointers(entries, name, chars.length)}
              />,
            )
          } else {
            prims.push(<Pill key={name} name={name} value={primText(v)} hot={hot} stepNo={stepNo} />)
          }
        }

        return (
          <div key={frame.id} className={`frame-card ${isTop ? 'frame-card-top' : ''}`}>
            <div className="frame-card-title">
              {frameSignature(frame)}
              <span className="frame-card-line">:{frame.line}</span>
            </div>
            {prims.length > 0 && <div className="pill-cluster">{prims}</div>}
            {structures}
            {isTop && step.return !== undefined && (
              <div className="return-pill">
                return <span>{shortValue(step.return, heap)}</span>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
