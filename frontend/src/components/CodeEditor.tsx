import { useEffect, useRef } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import type { editor } from 'monaco-editor'
import type { StepEvent } from '../types'

type Monaco = typeof import('monaco-editor')

interface Props {
  code: string
  onChange: (code: string) => void
  currentLine: number | null
  eventKind: StepEvent | null
}

export default function CodeEditor({ code, onChange, currentLine, eventKind }: Props) {
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<Monaco | null>(null)
  const decorationsRef = useRef<string[]>([])

  const onMount: OnMount = (ed, monaco) => {
    editorRef.current = ed
    monacoRef.current = monaco
  }

  useEffect(() => {
    const ed = editorRef.current
    const monaco = monacoRef.current
    if (!ed || !monaco) return
    const decorations =
      currentLine == null
        ? []
        : [
            {
              range: new monaco.Range(currentLine, 1, currentLine, 1),
              options: {
                isWholeLine: true,
                className: `exec-line exec-${eventKind ?? 'line'}`,
                linesDecorationsClassName: 'exec-line-margin',
              },
            },
          ]
    decorationsRef.current = ed.deltaDecorations(decorationsRef.current, decorations)
    if (currentLine != null) ed.revealLineInCenterIfOutsideViewport(currentLine)
  }, [currentLine, eventKind])

  return (
    <Editor
      height="100%"
      language="java"
      theme="vs-dark"
      value={code}
      onChange={(v) => onChange(v ?? '')}
      onMount={onMount}
      options={{
        minimap: { enabled: false },
        fontSize: 13,
        scrollBeyondLastLine: false,
        automaticLayout: true,
        renderLineHighlight: 'none',
      }}
    />
  )
}
