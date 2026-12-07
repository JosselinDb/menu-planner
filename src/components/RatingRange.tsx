import { useRef } from 'react'

interface RatingRangeProps {
  min: number
  max: number
  includeUnrated: boolean
  onChange: (next: { min: number; max: number; includeUnrated: boolean }) => void
}

export function RatingRange({ min, max, includeUnrated, onChange }: RatingRangeProps) {
  const drag = useRef<'min' | 'max' | null>(null)

  function starFromEvent(event: React.PointerEvent | PointerEvent): number | null {
    const target = document.elementFromPoint(event.clientX, event.clientY)
    const star = target?.closest<HTMLElement>('[data-star]')
    if (!star) return null
    const value = Number(star.dataset.star)
    return value >= 1 && value <= 5 ? value : null
  }

  function apply(bound: 'min' | 'max', star: number) {
    if (bound === 'min') onChange({ min: Math.min(star, max), max, includeUnrated })
    else onChange({ min, max: Math.max(star, min), includeUnrated })
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const star = starFromEvent(event)
    if (star == null) return
    drag.current = Math.abs(star - min) <= Math.abs(star - max) ? 'min' : 'max'
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is unavailable for untrusted events.
    }
    apply(drag.current, star)
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const star = starFromEvent(event)
    if (star == null) return
    apply(drag.current, star)
  }

  function onPointerUp() {
    drag.current = null
  }

  return (
    <div className="rating-range">
      <button
        type="button"
        className={`rating-range-unrated${includeUnrated ? ' is-on' : ''}`}
        aria-pressed={includeUnrated}
        aria-label={includeUnrated ? 'Unrated recipes are included' : 'Unrated recipes are excluded'}
        onClick={() => onChange({ min, max, includeUnrated: !includeUnrated })}
      >
        <span aria-hidden>★</span>
      </button>
      <div
        className="rating-range-stars"
        role="group"
        aria-label={`Rating from ${min} to ${max} stars`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star >= min && star <= max
          return (
            <span
              key={star}
              data-star={star}
              className={filled ? 'is-on' : ''}
              aria-hidden
            >
              ★
            </span>
          )
        })}
      </div>
    </div>
  )
}
