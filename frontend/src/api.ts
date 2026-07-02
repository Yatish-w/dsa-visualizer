import type { TraceResponse } from './types'

export async function requestTrace(
  code: string,
  stepCap: number,
  timeoutS: number,
): Promise<TraceResponse> {
  const res = await fetch('/api/trace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, step_cap: stepCap, timeout_s: timeoutS }),
  })
  if (!res.ok) {
    throw new Error(`API error ${res.status}: ${await res.text()}`)
  }
  return res.json()
}
