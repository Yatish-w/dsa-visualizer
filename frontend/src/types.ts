export type Prim = { k: 'prim'; v: number | string | boolean | null }
export type Ref = { k: 'ref'; id: number }
export type Value = Prim | Ref

export type HeapObject =
  | { type: 'array'; class: string; length: number; items: Value[]; truncated?: boolean }
  | { type: 'object'; class: string; fields: Record<string, Value> }
  | { type: 'collection'; class: string; size: number; elements: Value[]; truncated?: boolean }
  | { type: 'map'; class: string; size: number; entries: [Value, Value][]; truncated?: boolean }
  | { type: 'string'; class: string; value: string }
  | { type: 'opaque'; class: string; note: string }

export type Heap = Record<string, HeapObject>

export interface Frame {
  id: number
  function: string
  class: string
  line: number
  locals: Record<string, Value>
  this?: Value
}

export type StepEvent = 'line' | 'call' | 'return' | 'exception'

export interface Step {
  t: 'step'
  step: number
  event: StepEvent
  line: number
  function: string
  stack: Frame[] // bottom -> top
  heap: Heap
  changed: { vars: string[]; heap: string[] }
  return?: Value
  exception?: { class: string; message: string }
  stdoutLen: number
  heapOverflow?: boolean
}

export interface TraceError {
  type: string
  message: string
  line?: number
}

export interface TraceResponse {
  status: 'ok' | 'compile_error' | 'driver_error'
  main_class?: string
  error: TraceError | null
  stdout: string
  exit_code?: number | null
  steps: Step[]
  step_limit_hit: boolean
  truncated_by?: 'step_cap' | 'timeout' | null
  timeout_s?: number
}
