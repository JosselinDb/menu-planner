import { useEffect, useState } from 'react'
import { Layout, LoadingState, ErrorState, EmptyState, LinkButton, SetupBanner } from '../components/Layout'
import { DualRange } from '../components/DualRange'
import { RatingRange } from '../components/RatingRange'
import { RecipeCard } from '../components/RecipeCard'
import { fetchRecipes } from '../lib/api/recipes'
import { matchesRatingFilter } from '../lib/menuSelection'
import { isSupabaseConfigured } from '../lib/supabase'
import type { Recipe } from '../lib/types'

type RecipeSort = 'name' | 'rating-asc' | 'rating-desc' | 'cooked-asc' | 'cooked-desc'

const SORT_OPTIONS: { value: RecipeSort; label: string }[] = [
  { value: 'name', label: 'Alphabetical' },
  { value: 'rating-asc', label: 'Rating ascending' },
  { value: 'rating-desc', label: 'Rating descending' },
  { value: 'cooked-asc', label: 'Times cooked ascending' },
  { value: 'cooked-desc', label: 'Times cooked descending' },
]

export function RecipesPage() {
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [minRating, setMinRating] = useState(1)
  const [maxRating, setMaxRating] = useState(5)
  const [includeUnrated, setIncludeUnrated] = useState(true)
  const [cookedLower, setCookedLower] = useState(0)
  const [cookedUpper, setCookedUpper] = useState<number | null>(null)
  const [sort, setSort] = useState<RecipeSort>('name')

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    fetchRecipes()
      .then(setRecipes)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const cookedCeiling = recipes.reduce((highest, recipe) => Math.max(highest, recipe.times_cooked ?? 0), 0)
  const cookedLimit = Math.min(cookedUpper ?? cookedCeiling, cookedCeiling)
  const visible = recipes.filter((recipe) => {
    const cooked = recipe.times_cooked ?? 0
    return (
      matchesRatingFilter(
        { id: recipe.id, rating: recipe.rating, times_cooked: cooked },
        minRating,
        maxRating,
        includeUnrated,
      ) &&
      cooked >= cookedLower &&
      cooked <= cookedLimit
    )
  }).sort((a, b) => compareRecipes(a, b, sort))

  return (
    <Layout
      title="Recipes"
      action={<LinkButton to="/recipes/new">+ Add recipe</LinkButton>}
    >
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}
      {!loading && !error && recipes.length === 0 && (
        <EmptyState
          message="No recipes yet. Add your first one!"
          action={<LinkButton to="/recipes/new">Add recipe</LinkButton>}
        />
      )}
      {!loading && recipes.length > 0 && (
        <section className="card recipe-filters">
          <div className="recipe-filter-toolbar">
            <p className="recipe-count">{recipes.length} recipes</p>
            <label className="recipe-sort">
              Sort
              <select value={sort} onChange={(event) => setSort(event.target.value as RecipeSort)}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="recipe-filter-row">
            <span className="dual-range-label">Rating</span>
            <RatingRange
              min={minRating}
              max={maxRating}
              includeUnrated={includeUnrated}
              onChange={(next) => {
                setMinRating(next.min)
                setMaxRating(next.max)
                setIncludeUnrated(next.includeUnrated)
              }}
            />
          </div>
          <DualRange
            min={0}
            max={cookedCeiling}
            lower={Math.min(cookedLower, cookedLimit)}
            upper={cookedLimit}
            label="Times cooked"
            onChange={(lower, upper) => {
              setCookedLower(lower)
              setCookedUpper(upper >= cookedCeiling ? null : upper)
            }}
          />
        </section>
      )}
      {!loading && recipes.length > 0 && visible.length === 0 && (
        <EmptyState message="No recipes match these filters." />
      )}
      <ul className="recipe-list">
        {visible.map((recipe) => (
          <li key={recipe.id}>
            <RecipeCard recipe={recipe} />
          </li>
        ))}
      </ul>
    </Layout>
  )
}

function compareRecipes(a: Recipe, b: Recipe, sort: RecipeSort): number {
  const byName = a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
  if (sort === 'name') return byName

  if (sort === 'rating-asc' || sort === 'rating-desc') {
    if (a.rating == null && b.rating == null) return byName
    if (a.rating == null) return 1
    if (b.rating == null) return -1
    const direction = sort === 'rating-asc' ? 1 : -1
    return (a.rating - b.rating) * direction || byName
  }

  const direction = sort === 'cooked-asc' ? 1 : -1
  return ((a.times_cooked ?? 0) - (b.times_cooked ?? 0)) * direction || byName
}
