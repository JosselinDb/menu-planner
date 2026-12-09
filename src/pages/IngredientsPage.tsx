import { useEffect, useState } from 'react'
import {
  Layout,
  LoadingState,
  ErrorState,
  EmptyState,
  SetupBanner,
} from '../components/Layout'
import { fetchIngredients, updateIngredient } from '../lib/api/ingredients'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  INGREDIENT_CATEGORIES,
  formatIngredientName,
  ingredientCategoryLabel,
  normalizeIngredientCategory,
  normalizeIngredientName,
  type Ingredient,
  type IngredientCategory,
} from '../lib/types'

export function IngredientsPage() {
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    fetchIngredients()
      .then(setIngredients)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load ingredients'))
      .finally(() => setLoading(false))
  }, [])

  function replaceIngredient(updated: Ingredient) {
    setIngredients((current) =>
      current.map((ingredient) => (ingredient.id === updated.id ? updated : ingredient)),
    )
  }

  const groups = INGREDIENT_CATEGORIES.map((category) => ({
    category,
    items: ingredients
      .filter((ingredient) => normalizeIngredientCategory(ingredient.category) === category)
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((group) => group.items.length > 0)

  return (
    <Layout title="Ingredients">
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}
      {!loading && !error && ingredients.length === 0 && (
        <EmptyState message="No ingredients yet. They appear here when you add them to a recipe." />
      )}

      {groups.map((group) => (
        <section key={group.category} className="card">
          <h2>{ingredientCategoryLabel(group.category)}</h2>
          <ul className="catalog-list">
            {group.items.map((ingredient) => (
              <IngredientRow
                key={ingredient.id}
                ingredient={ingredient}
                onSaved={replaceIngredient}
                onError={setError}
              />
            ))}
          </ul>
        </section>
      ))}
    </Layout>
  )
}

function IngredientRow({
  ingredient,
  onSaved,
  onError,
}: {
  ingredient: Ingredient
  onSaved: (ingredient: Ingredient) => void
  onError: (message: string) => void
}) {
  const [name, setName] = useState(formatIngredientName(ingredient.name))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setName(formatIngredientName(ingredient.name))
  }, [ingredient.name])

  async function save(updates: { name?: string; category?: IngredientCategory }) {
    setSaving(true)
    onError('')
    try {
      onSaved(await updateIngredient(ingredient.id, updates))
    } catch (err) {
      setName(formatIngredientName(ingredient.name))
      onError(err instanceof Error ? err.message : 'Failed to update ingredient')
    } finally {
      setSaving(false)
    }
  }

  function saveName() {
    const stored = normalizeIngredientName(name)
    if (!stored || stored === normalizeIngredientName(ingredient.name)) {
      setName(formatIngredientName(ingredient.name))
      return
    }
    void save({ name: stored })
  }

  return (
    <li className="catalog-row">
      <input
        value={name}
        aria-label={`Name for ${formatIngredientName(ingredient.name)}`}
        disabled={saving}
        onChange={(event) => setName(event.target.value)}
        onBlur={saveName}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      <select
        value={normalizeIngredientCategory(ingredient.category)}
        aria-label={`Category for ${formatIngredientName(ingredient.name)}`}
        disabled={saving}
        onChange={(event) => void save({ category: event.target.value as IngredientCategory })}
      >
        {INGREDIENT_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {ingredientCategoryLabel(category)}
          </option>
        ))}
      </select>
    </li>
  )
}
