import { useRef } from 'react'

interface DualRangeProps {
  min: number
  max: number
  lower: number
  upper: number
  label: string
  onChange: (lower: number, upper: number) => void
}

export function DualRange({ min, max, lower, upper, label, onChange }: DualRangeProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const drag = useRef<'lower' | 'upper' | null>(null)
  const span = Math.max(1, max - min)
  const lowerPercent = ((lower - min) / span) * 100
  const upperPercent = ((upper - min) / span) * 100

  function valueFromClientX(clientX: number): number {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return lower
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    return Math.round(min + ratio * (max - min))
  }

  function move(value: number) {
    if (drag.current === 'lower') onChange(Math.min(value, upper), upper)
    else if (drag.current === 'upper') onChange(lower, Math.max(value, lower))
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (max <= min) return
    const value = valueFromClientX(event.clientX)
    drag.current = Math.abs(value - lower) <= Math.abs(value - upper) ? 'lower' : 'upper'
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is unavailable for untrusted events.
    }
    move(value)
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    move(valueFromClientX(event.clientX))
  }

  function onPointerUp() {
    drag.current = null
  }

  return (
    <div className="dual-range-field">
      <span className="dual-range-label">
        {label}
        <strong>
          {lower}–{upper}
        </strong>
      </span>
      <div
        ref={trackRef}
        className="dual-range"
        role="group"
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <span className="dual-range-track" />
        <span
          className="dual-range-fill"
          style={{ left: `${lowerPercent}%`, width: `${upperPercent - lowerPercent}%` }}
        />
        <span className="dual-range-thumb" style={{ left: `${lowerPercent}%` }} />
        <span className="dual-range-thumb" style={{ left: `${upperPercent}%` }} />
      </div>
    </div>
  )
}
