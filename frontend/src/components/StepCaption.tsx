import type { Step, Value } from '../types'
import { isRef, sameValue, shortValue } from '../lib/values'

interface Props {
  step: Step
  prevStep: Step | null
}

/** One-line plain-language description of what this step did. */
export default function StepCaption({ step, prevStep }: Props) {
  const heap = step.heap
  const parts: string[] = []

  if (step.event === 'call') parts.push(`→ enter ${step.function}`)
  if (step.event === 'return') {
    parts.push(
      step.return !== undefined
        ? `${step.function} returns ${shortValue(step.return, heap)}`
        : `${step.function} returns`,
    )
  }
  if (step.event === 'exception' && step.exception) {
    parts.push(`${step.exception.class}: ${step.exception.message}`)
  }

  const frameById = new Map(step.stack.map((f) => [f.id, f]))
  const prevFrameById = new Map((prevStep?.stack ?? []).map((f) => [f.id, f]))

  // variable changes, innermost frame first
  for (const key of [...step.changed.vars].reverse()) {
    if (parts.length >= 4) break
    const dot = key.indexOf('.')
    const fid = Number(key.slice(0, dot))
    const name = key.slice(dot + 1)
    const frame = frameById.get(fid)
    if (!frame) continue
    const nv: Value | undefined = name === 'this' ? frame.this : frame.locals[name]
    if (!nv) continue
    const pf = prevFrameById.get(fid)
    const ov: Value | undefined = pf ? (name === 'this' ? pf.this : pf.locals[name]) : undefined
    if (ov !== undefined && prevStep && !sameValue(ov, nv)) {
      parts.push(`${name}: ${shortValue(ov, prevStep.heap)} → ${shortValue(nv, heap)}`)
    } else {
      parts.push(`${name} = ${shortValue(nv, heap)}`)
    }
  }

  // array cell mutations (e.g. a swap): name[i]: old → new
  if (prevStep) {
    for (const idStr of step.changed.heap) {
      if (parts.length >= 4) break
      const obj = heap[idStr]
      const pobj = prevStep.heap[idStr]
      if (obj?.type !== 'array' || pobj?.type !== 'array') continue
      let label: string | null = null
      outer: for (const f of [...step.stack].reverse()) {
        for (const [n, v] of Object.entries(f.locals)) {
          if (isRef(v) && String(v.id) === idStr) {
            label = n
            break outer
          }
        }
      }
      if (!label) continue
      const n = Math.min(obj.items.length, pobj.items.length)
      for (let i = 0; i < n; i++) {
        if (!sameValue(obj.items[i], pobj.items[i])) {
          parts.push(
            `${label}[${i}]: ${shortValue(pobj.items[i], prevStep.heap)} → ${shortValue(obj.items[i], heap)}`,
          )
          break
        }
      }
    }
  }

  if (parts.length === 0) return null
  return <div className="step-caption">{parts.join('  ·  ')}</div>
}
