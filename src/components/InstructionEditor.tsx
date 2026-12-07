import { useRef, useState } from 'react'
import { Button } from './Layout'

interface InstructionEditorProps {
  steps: string[]
  onChange: (steps: string[]) => void
}

interface DragState {
  index: number
  offsetY: number
  target: number
  rowHeight: number
}

export function InstructionEditor({ steps, onChange }: InstructionEditorProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const idsRef = useRef<string[]>([])
  const dragRef = useRef<{
    index: number
    startY: number
    target: number
    midpoints: number[]
    rowHeight: number
  } | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)

  if (idsRef.current.length < steps.length) {
    idsRef.current = [
      ...idsRef.current,
      ...Array.from({ length: steps.length - idsRef.current.length }, () => crypto.randomUUID()),
    ]
  } else if (idsRef.current.length > steps.length) {
    idsRef.current = idsRef.current.slice(0, steps.length)
  }

  function updateStep(index: number, value: string) {
    onChange(steps.map((step, stepIndex) => (stepIndex === index ? value : step)))
  }

  function removeStep(index: number) {
    idsRef.current = idsRef.current.filter((_, stepIndex) => stepIndex !== index)
    onChange(steps.filter((_, stepIndex) => stepIndex !== index))
  }

  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>, index: number) {
    if (steps.length < 2 || event.button !== 0) return
    const row = event.currentTarget.closest('.instruction-row')
    if (!(row instanceof HTMLElement)) return

    const margin = Number.parseFloat(getComputedStyle(row).marginBottom) || 0
    const midpoints = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-instruction-index]') ?? [])].map(
      (item) => {
        const rect = item.getBoundingClientRect()
        return rect.top + rect.height / 2
      },
    )
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Some browsers reject capture until the pointer is active. Dragging still works on the handle.
    }
    dragRef.current = {
      index,
      startY: event.clientY,
      target: index,
      midpoints,
      rowHeight: row.getBoundingClientRect().height + margin,
    }
    setDrag({
      index,
      offsetY: 0,
      target: index,
      rowHeight: row.getBoundingClientRect().height + margin,
    })
  }

  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const current = dragRef.current
    const list = listRef.current
    if (!current || !list) return

    const offsetY = event.clientY - current.startY
    let target = current.index
    current.midpoints.forEach((midpoint, rowIndex) => {
      if (rowIndex === current.index) return
      if (event.clientY > midpoint && rowIndex > target) target = rowIndex
      if (event.clientY < midpoint && rowIndex < target) target = rowIndex
    })

    dragRef.current = { ...current, target }
    setDrag({ index: current.index, offsetY, target, rowHeight: current.rowHeight })
  }

  function onPointerUp() {
    const current = dragRef.current
    if (!current) return
    const target = current.target
    dragRef.current = null
    setDrag(null)
    if (target === current.index) return

    idsRef.current = moveItem(idsRef.current, current.index, target)
    onChange(moveItem(steps, current.index, target))
  }

  return (
    <div ref={listRef} className={drag ? 'instruction-editor is-sorting' : 'instruction-editor'}>
      {steps.map((step, index) => (
        <div
          key={idsRef.current[index]}
          className={drag?.index === index ? 'instruction-row is-dragging' : 'instruction-row'}
          data-instruction-index={index}
          style={{ transform: rowTransform(index, drag) }}
        >
          <button
            type="button"
            className="step-handle"
            aria-label={`Drag to reorder step ${index + 1}`}
            onPointerDown={(event) => onPointerDown(event, index)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <span className="step-grip" aria-hidden>
              ⋮⋮
            </span>
            <span className="step-number">{index + 1}</span>
          </button>
          <textarea
            value={step}
            onChange={(event) => updateStep(index, event.target.value)}
            placeholder="Describe this step…"
            rows={2}
          />
          {steps.length > 1 && (
            <Button type="button" variant="ghost" onClick={() => removeStep(index)}>
              Remove
            </Button>
          )}
        </div>
      ))}
    </div>
  )
}

function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function rowTransform(index: number, drag: DragState | null): string | undefined {
  if (!drag) return undefined
  if (index === drag.index) return `translateY(${drag.offsetY}px)`
  if (drag.target > drag.index && index > drag.index && index <= drag.target) {
    return `translateY(-${drag.rowHeight}px)`
  }
  if (drag.target < drag.index && index < drag.index && index >= drag.target) {
    return `translateY(${drag.rowHeight}px)`
  }
  return undefined
}
