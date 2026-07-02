import { useEffect, useRef, useState } from 'react'
import { loader } from '@monaco-editor/react'
import type { StepEvent } from '../types'

interface Props {
  code: string
  language: string
  currentLine: number | null
  eventKind: StepEvent | null
  zoom: number
}

/** staying.fun-style stage: the code itself, rendered large, with an
 * overlay highlight gliding over the executing line. */
export default function CodeStage({ code, language, currentLine, eventKind, zoom }: Props) {
  const [lines, setLines] = useState<string[]>([])
  const lineRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    let cancelled = false
    loader.init().then((monaco) => {
      monaco.editor.colorize(code, language, { tabSize: 4 }).then((html: string) => {
        if (!cancelled) setLines(html.split(/<br\/?>/))
      })
    })
    return () => {
      cancelled = true
    }
  }, [code, language])

  useEffect(() => {
    if (currentLine == null) return
    const el = lineRefs.current[currentLine - 1]
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [currentLine])

  return (
    <div className="code-stage" style={{ fontSize: `${Math.round(22 * zoom)}px` }}>
      <div className="code-stage-inner">
        {lines.map((html, i) => {
          const active = currentLine === i + 1
          return (
            <div
              key={i}
              ref={(el) => {
                lineRefs.current[i] = el
              }}
              className={`stage-line ${active ? `stage-active stage-${eventKind ?? 'line'}` : ''}`}
              dangerouslySetInnerHTML={{ __html: html || '&nbsp;' }}
            />
          )
        })}
      </div>
    </div>
  )
}
