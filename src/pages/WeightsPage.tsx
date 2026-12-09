import { useEffect, useState } from 'react'
import { Layout, Button, LoadingState, ErrorState, SetupBanner } from '../components/Layout'
import { fetchMenuWeights, saveMenuWeights } from '../lib/api/menu'
import { isSupabaseConfigured } from '../lib/supabase'
import { emptyCategoryWeights, UNRATED_SCORE, type CategoryWeights } from '../lib/menuSelection'
import { INGREDIENT_CATEGORIES, ingredientCategoryLabel, type IngredientCategory } from '../lib/types'

export function WeightsPage() {
  const [cooked, setCooked] = useState('-1')
  const [rating, setRating] = useState('1')
  const [categories, setCategories] = useState<Record<IngredientCategory, string>>(() => stringWeights(emptyCategoryWeights()))
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    fetchMenuWeights()
      .then((weights) => {
        setCooked(String(weights.cooked))
        setRating(String(weights.rating))
        setCategories(stringWeights(weights.categories))
        setLoaded(true)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load weights'))
      .finally(() => setLoading(false))
  }, [])

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    const cookedWeight = Number(cooked)
    const ratingWeight = Number(rating)
    const categoryWeights = emptyCategoryWeights()
    for (const category of INGREDIENT_CATEGORIES) {
      const value = Number(categories[category])
      if (!Number.isFinite(value)) {
        setError('Every weight needs to be a number. Negative values are allowed.')
        return
      }
      categoryWeights[category] = value
    }
    if (!Number.isFinite(cookedWeight) || !Number.isFinite(ratingWeight)) {
      setError('Every weight needs to be a number. Negative values are allowed.')
      return
    }

    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      await saveMenuWeights({ cooked: cookedWeight, rating: ratingWeight, categories: categoryWeights })
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save weights')
    } finally {
      setSaving(false)
    }
  }

  function updateCategory(category: IngredientCategory, value: string) {
    setCategories((current) => ({ ...current, [category]: value }))
    setSaved(false)
  }

  return (
    <Layout title="Weights">
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}
      {!loading && loaded && (
        <form className="card weights-form" onSubmit={(event) => void handleSave(event)}>
          <p className="muted">
            A weighted menu maximizes rating weight × total rating + cooked weight × total times cooked +
            each category weight × how many different ingredients of that category the menu uses. A recipe
            with no stars counts as {UNRATED_SCORE}. Negative weights count against the menu: a cooked
            weight of −1 prefers recipes you have made less often, and a produce weight of −1 prefers fewer
            different produce items.
          </p>
          <div className="weights-grid">
            <label className="field">
              Rating
              <input
                type="number"
                step="any"
                value={rating}
                onChange={(event) => {
                  setRating(event.target.value)
                  setSaved(false)
                }}
              />
            </label>
            <label className="field">
              Times cooked
              <input
                type="number"
                step="any"
                value={cooked}
                onChange={(event) => {
                  setCooked(event.target.value)
                  setSaved(false)
                }}
              />
            </label>
            {INGREDIENT_CATEGORIES.map((category) => (
              <label className="field" key={category}>
                {ingredientCategoryLabel(category)}
                <input
                  type="number"
                  step="any"
                  value={categories[category]}
                  onChange={(event) => updateCategory(category, event.target.value)}
                />
              </label>
            ))}
          </div>
          <div className="form-actions">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save weights'}
            </Button>
            {saved && <p className="menu-notice">Saved.</p>}
          </div>
        </form>
      )}
    </Layout>
  )
}

function stringWeights(weights: CategoryWeights): Record<IngredientCategory, string> {
  return Object.fromEntries(
    INGREDIENT_CATEGORIES.map((category) => [category, String(weights[category] ?? 0)]),
  ) as Record<IngredientCategory, string>
}
