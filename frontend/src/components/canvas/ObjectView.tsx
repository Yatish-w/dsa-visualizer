import type { Heap, HeapObject } from '../../types'
import { shortValue } from '../../lib/values'

interface Props {
  obj: HeapObject & { type: 'object' | 'string' | 'opaque' }
  heap: Heap
  changed: boolean
}

/** Fallback box for plain objects, StringBuilders, and opaque values. */
export default function ObjectView({ obj, heap, changed }: Props) {
  if (obj.type === 'string') {
    return (
      <div className={`obj-box ${changed ? 'obj-changed' : ''}`}>
        <div className="obj-title">{obj.class}</div>
        <div className="obj-string">"{obj.value}"</div>
      </div>
    )
  }
  if (obj.type === 'opaque') {
    return (
      <div className="obj-box">
        <div className="obj-title">{obj.class}</div>
        <div className="obj-string svg-muted">{obj.note}</div>
      </div>
    )
  }
  return (
    <div className={`obj-box ${changed ? 'obj-changed' : ''}`}>
      <div className="obj-title">{obj.class}</div>
      <table>
        <tbody>
          {Object.entries(obj.fields).map(([name, v]) => (
            <tr key={name}>
              <td className="var-name">{name}</td>
              <td className="var-value">{shortValue(v, heap)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
