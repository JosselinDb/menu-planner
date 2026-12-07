import { useRef, useState } from 'react'
import { Button } from './Layout'
import {
  INGREDIENT_CATEGORIES,
  QUANTITY_UNITS,
  groupBySection,
  ingredientCategoryLabel,
  type IngredientCategory,
  type RecipeIngredientInput,
} from '../lib/types'

interface IngredientEditorProps {
  ingredients: RecipeIngredientInput[]
  onChange: (ingredients: RecipeIngredientInput[]) => void
}

interface DragState {
  index: number
  offsetY: number
  target: number
  rowHeight: number
}

export function IngredientEditor({ ingredients, onChange }: IngredientEditorProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const idsRef = useRef<string[]>([])
  const dragRef = useRef<{
    index: number
    startY: number
    target: number
    midpoints: number[]
    headers: { index: number; top: number; bottom: number }[]
    rowHeight: number
  } | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)

  if (idsRef.current.length !== ingredients.length) {
    idsRef.current = ingredients.map((_, index) => idsRef.current[index] ?? crypto.randomUUID())
  }

  function commit(next: RecipeIngredientInput[], ids: string[]) {
    idsRef.current = ids
    onChange(next.length > 0 ? next : [emptyIngredient()])
  }

  function updateIngredient(index: number, patch: Partial<RecipeIngredientInput>) {
    commit(
      ingredients.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
      idsRef.current,
    )
  }

  function removeIngredient(index: number) {
    commit(
      ingredients.filter((_, itemIndex) => itemIndex !== index),
      idsRef.current.filter((_, itemIndex) => itemIndex !== index),
    )
  }

  function insertIngredient(section: string) {
    const next = [...ingredients]
    const ids = [...idsRef.current]
    const id = crypto.randomUUID()
    if (section === '') {
      let end = 0
      while (end < next.length && next[end].section === '') end += 1
      next.splice(end, 0, emptyIngredient(''))
      ids.splice(end, 0, id)
    } else {
      let last = -1
      next.forEach((item, index) => {
        if (item.section === section) last = index
      })
      const at = last === -1 ? next.length : last + 1
      next.splice(at, 0, emptyIngredient(section))
      ids.splice(at, 0, id)
    }
    commit(next, ids)
  }

  function addSection() {
    const used = new Set(ingredients.map((item) => item.section))
    let name = 'Sauce'
    let count = 2
    while (used.has(name)) {
      name = `Section ${count}`
      count += 1
    }
    commit([...ingredients, emptyIngredient(name)], [...idsRef.current, crypto.randomUUID()])
  }

  function renameSection(section: string, name: string) {
    commit(
      ingredients.map((item) => (item.section === section ? { ...item, section: name } : item)),
      idsRef.current,
    )
  }

  function removeSection(section: string) {
    const kept: RecipeIngredientInput[] = []
    const keptIds: string[] = []
    const released: RecipeIngredientInput[] = []
    const releasedIds: string[] = []
    ingredients.forEach((item, index) => {
      if (item.section === section) {
        released.push({ ...item, section: '' })
        releasedIds.push(idsRef.current[index])
      } else {
        kept.push(item)
        keptIds.push(idsRef.current[index])
      }
    })
    let insertAt = 0
    while (insertAt < kept.length && kept[insertAt].section === '') insertAt += 1
    kept.splice(insertAt, 0, ...released)
    keptIds.splice(insertAt, 0, ...releasedIds)
    commit(kept, keptIds)
  }

  function onPointerDown(event: React.PointerEvent<HTMLButtonElement>, index: number) {
    if (ingredients.length < 2 || event.button !== 0) return
    const row = event.currentTarget.closest('.ingredient-row')
    if (!(row instanceof HTMLElement) || !listRef.current) return

    const margin = Number.parseFloat(getComputedStyle(row).marginBottom) || 0
    const midpoints = [...listRef.current.querySelectorAll<HTMLElement>('[data-ingredient-index]')].map(
      (item) => {
        const rect = item.getBoundingClientRect()
        return rect.top + rect.height / 2
      },
    )
    const headers = [...listRef.current.querySelectorAll<HTMLElement>('[data-section-drop]')].map(
      (item) => {
        const rect = item.getBoundingClientRect()
        return { index: Number(item.dataset.sectionDrop), top: rect.top, bottom: rect.bottom }
      },
    )
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Dragging still tracks the pointer if capture is unavailable.
    }
    dragRef.current = {
      index,
      startY: event.clientY,
      target: index,
      midpoints,
      headers,
      rowHeight: row.getBoundingClientRect().height + margin,
    }
    setDrag({ index, offsetY: 0, target: index, rowHeight: row.getBoundingClientRect().height + margin })
  }

  function onPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const current = dragRef.current
    if (!current) return

    const header = current.headers.find(
      (zone) => event.clientY >= zone.top && event.clientY <= zone.bottom,
    )
    let target = header ? header.index : current.index
    if (!header) {
      current.midpoints.forEach((midpoint, rowIndex) => {
        if (rowIndex === current.index) return
        if (event.clientY > midpoint && rowIndex > target) target = rowIndex
        if (event.clientY < midpoint && rowIndex < target) target = rowIndex
      })
    }

    dragRef.current = { ...current, target }
    setDrag({
      index: current.index,
      offsetY: event.clientY - current.startY,
      target,
      rowHeight: current.rowHeight,
    })
  }

  function onPointerUp() {
    const current = dragRef.current
    if (!current) return
    const target = current.target
    dragRef.current = null
    setDrag(null)
    if (target === current.index) return

    const section = ingredients[target].section
    const next = [...ingredients]
    const ids = [...idsRef.current]
    const [item] = next.splice(current.index, 1)
    const [id] = ids.splice(current.index, 1)
    const insertAt = current.index < target ? target - 1 : target
    next.splice(insertAt, 0, { ...item, section })
    ids.splice(insertAt, 0, id)
    commit(next, ids)
  }

  const groups = groupBySection(ingredients)

  return (
    <div ref={listRef} className={drag ? 'ingredient-editor is-sorting' : 'ingredient-editor'}>
      <div className="section-header">
        <h2>Ingredients</h2>
        <div className="ingredient-actions">
          <Button type="button" variant="secondary" onClick={() => insertIngredient('')}>
            + Add ingredient
          </Button>
          <Button type="button" variant="secondary" onClick={addSection}>
            + Add section
          </Button>
        </div>
      </div>

      {groups.map((group) => (
        <div
          key={idsRef.current[group.start]}
          className={
            drag && ingredients[drag.target]?.section === group.section
              ? 'ingredient-section is-drop-target'
              : 'ingredient-section'
          }
        >
          {group.section && (
            <div className="ingredient-section-header" data-section-drop={group.start}>
              <input
                value={group.section}
                onChange={(event) => renameSection(group.section, event.target.value)}
                aria-label="Section name"
              />
              <Button type="button" variant="ghost" onClick={() => removeSection(group.section)}>
                Remove section
              </Button>
            </div>
          )}

          {group.items.map((item, offset) => {
            const index = group.start + offset
            return (
              <div
                key={idsRef.current[index]}
                className={drag?.index === index ? 'ingredient-row is-dragging' : 'ingredient-row'}
                data-ingredient-index={index}
                style={{ transform: rowTransform(index, drag) }}
              >
                <button
                  type="button"
                  className="step-handle"
                  aria-label={`Drag ${item.ingredient_name || 'ingredient'} to another section`}
                  onPointerDown={(event) => onPointerDown(event, index)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                >
                  <span className="step-grip" aria-hidden>
                    ⋮⋮
                  </span>
                </button>
                <label className="field">
                  Name
                  <input
                    value={item.ingredient_name}
                    onChange={(event) => updateIngredient(index, { ingredient_name: event.target.value })}
                    placeholder="Tomato"
                  />
                </label>
                <label className="field">
                  Category
                  <select
                    value={item.ingredient_category}
                    onChange={(event) =>
                      updateIngredient(index, {
                        ingredient_category: event.target.value as IngredientCategory,
                      })
                    }
                  >
                    {INGREDIENT_CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {ingredientCategoryLabel(category)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Qty
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={item.quantity_value}
                    onChange={(event) =>
                      updateIngredient(index, { quantity_value: Number(event.target.value) || 0 })
                    }
                  />
                </label>
                <label className="field">
                  Unit
                  <select
                    value={item.quantity_unit}
                    onChange={(event) => updateIngredient(index, { quantity_unit: event.target.value })}
                  >
                    {QUANTITY_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </label>
                {ingredients.length > 1 && (
                  <Button type="button" variant="ghost" onClick={() => removeIngredient(index)}>
                    Remove
                  </Button>
                )}
              </div>
            )
          })}

          {group.section && (
            <Button type="button" variant="ghost" onClick={() => insertIngredient(group.section)}>
              + Add to {group.section}
            </Button>
          )}
        </div>
      ))}
    </div>
  )
}

function emptyIngredient(section = ''): RecipeIngredientInput {
  return {
    ingredient_name: '',
    ingredient_category: 'other',
    quantity_value: 1,
    quantity_unit: 'g',
    section,
  }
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
