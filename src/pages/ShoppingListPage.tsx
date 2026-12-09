import { useEffect, useState } from 'react'
import {
  Layout,
  Button,
  LoadingState,
  ErrorState,
  EmptyState,
  SetupBanner,
} from '../components/Layout'
import {
  addShoppingItem,
  clearCheckedItems,
  clearShoppingList,
  fetchShoppingList,
  removeShoppingItem,
  updateShoppingItem,
} from '../lib/api/shoppingList'
import { fetchMenuRecipesWithDetails } from '../lib/api/menu'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  INGREDIENT_CATEGORIES,
  QUANTITY_UNITS,
  formatIngredientName,
  formatQuantity,
  ingredientCategoryLabel,
  normalizeIngredientCategory,
  scaleQuantity,
  type IngredientCategory,
  type ShoppingListItem,
} from '../lib/types'

export function ShoppingListPage() {
  const [items, setItems] = useState<ShoppingListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [unit, setUnit] = useState('piece')

  async function load() {
    setError(null)
    try {
      setItems(await fetchShoppingList())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shopping list')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }
    load()
  }, [])

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) return

    setBusy(true)
    try {
      await addShoppingItem(name, quantity, unit)
      setName('')
      setQuantity(1)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add item')
    } finally {
      setBusy(false)
    }
  }

  async function toggleChecked(item: ShoppingListItem) {
    const checked = !item.checked
    setItems((current) => current.map((row) => (row.id === item.id ? { ...row, checked } : row)))
    try {
      await updateShoppingItem(item.id, { checked })
    } catch (err) {
      setItems((current) =>
        current.map((row) => (row.id === item.id ? { ...row, checked: item.checked } : row)),
      )
      setError(err instanceof Error ? err.message : 'Failed to update item')
    }
  }

  async function handleRemove(id: string) {
    try {
      await removeShoppingItem(id)
      setItems((current) => current.filter((item) => item.id !== id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item')
    }
  }

  async function importFromMenu() {
    setBusy(true)
    setError(null)
    try {
      const recipes = await fetchMenuRecipesWithDetails()
      if (!recipes.length) {
        setError('Your menu is empty. Generate a menu first.')
        return
      }

      for (const recipe of recipes) {
        for (const ri of recipe.recipe_ingredients) {
          if (!ri.ingredient) continue
          await addShoppingItem(
            ri.ingredient.name,
            scaleQuantity(Number(ri.quantity_value), recipe.servings, recipe.servings),
            ri.quantity_unit,
          )
        }
      }
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import from menu')
    } finally {
      setBusy(false)
    }
  }

  async function handleClear() {
    if (!items.length) return
    if (!window.confirm('Remove every item from the shopping list?')) return
    setBusy(true)
    try {
      await clearShoppingList()
      setItems([])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear the shopping list')
    } finally {
      setBusy(false)
    }
  }

  async function handleClearChecked() {
    setBusy(true)
    try {
      await clearCheckedItems()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear checked items')
    } finally {
      setBusy(false)
    }
  }

  const groups = INGREDIENT_CATEGORIES.map((category) => ({
    category,
    items: items
      .filter((item) => itemCategory(item) === category)
      .sort((a, b) => itemName(a).localeCompare(itemName(b), 'fr')),
  })).filter((group) => group.items.length > 0)

  const hasChecked = items.some((item) => item.checked)

  return (
    <Layout
      title="Shopping list"
      action={
        <div className="header-actions">
          <Button variant="secondary" onClick={importFromMenu} disabled={busy}>
            From menu
          </Button>
          {hasChecked && (
            <Button variant="ghost" onClick={handleClearChecked} disabled={busy}>
              Clear done
            </Button>
          )}
          {items.length > 0 && (
            <Button variant="ghost" onClick={() => void handleClear()} disabled={busy}>
              Clear
            </Button>
          )}
        </div>
      }
    >
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}

      <form className="card add-item-form" onSubmit={handleAdd}>
        <div className="shopping-add-row">
          <label className="field shopping-add-name">
            Ingredient
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Milk"
            />
          </label>
          <label className="field">
            Qty
            <input
              type="number"
              min={0}
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value) || 0)}
            />
          </label>
          <label className="field">
            Unit
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              {QUANTITY_UNITS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={busy || !name.trim()}>
            Add
          </Button>
        </div>
      </form>

      {!loading && items.length === 0 && <EmptyState message="Your shopping list is empty." />}

      {groups.map((group) => (
        <section key={group.category} className="card">
          <h2>{ingredientCategoryLabel(group.category)}</h2>
          <ul className="shopping-list">
            {group.items.map((item) => (
              <ShoppingRow
                key={item.id}
                item={item}
                onToggle={() => void toggleChecked(item)}
                onRemove={() => void handleRemove(item.id)}
              />
            ))}
          </ul>
        </section>
      ))}
    </Layout>
  )
}

function ShoppingRow({
  item,
  onToggle,
  onRemove,
}: {
  item: ShoppingListItem
  onToggle: () => void
  onRemove: () => void
}) {
  const name = itemName(item)
  return (
    <li className={`shopping-row${item.checked ? ' checked' : ''}`}>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={item.checked}
          onChange={onToggle}
          aria-label={`Mark ${name} as ${item.checked ? 'not done' : 'done'}`}
        />
        <span className="shopping-name">{name}</span>
      </label>
      <span className="shopping-qty">{formatQuantity(Number(item.quantity_value), item.quantity_unit)}</span>
      <Button type="button" variant="ghost" onClick={onRemove} aria-label={`Remove ${name}`}>
        ×
      </Button>
    </li>
  )
}

function itemName(item: ShoppingListItem): string {
  const name = item.ingredient?.name ?? item.custom_name
  return name ? formatIngredientName(name) : 'Unknown'
}

function itemCategory(item: ShoppingListItem): IngredientCategory {
  if (!item.ingredient) return 'other'
  return normalizeIngredientCategory(item.ingredient.category)
}
