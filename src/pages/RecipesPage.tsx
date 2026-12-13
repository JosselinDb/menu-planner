import { useEffect, useState } from 'react'
import { Layout, LoadingState, ErrorState, EmptyState, LinkButton, SetupBanner } from '../components/Layout'
import { DualRange } from '../components/DualRange'
import { RatingRange } from '../components/RatingRange'
import { RecipeCard } from '../components/RecipeCard'
import { fetchRecipes } from '../lib/api/recipes'
import { matchesRatingFilter } from '../lib/menuSelection'
import { isSupabaseConfigured } from '../lib/supabase'
import type { Recipe, RecipeListItem } from '../lib/types'

type RecipeSort = 'name' | 'rating-asc' | 'rating-desc' | 'cooked-asc' | 'cooked-desc'

const SORT_OPTIONS: { value: RecipeSort; label: string }[] = [
  { value: 'name', label: 'Alphabetical' },
  { value: 'rating-asc', label: 'Rating ascending' },
  { value: 'rating-desc', label: 'Rating descending' },
  { value: 'cooked-asc', label: 'Times cooked ascending' },
  { value: 'cooked-desc', label: 'Times cooked descending' },
]

const FILTERS_KEY = 'menu-planner-recipe-filters'

interface RecipeFilters {
  sort: RecipeSort
  minRating: number
  maxRating: number
  includeUnrated: boolean
  cookedLower: number
  cookedUpper: number | null
  query: string
}

export function RecipesPage() {
  const saved = loadRecipeFilters()
  const [recipes, setRecipes] = useState<RecipeListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [minRating, setMinRating] = useState(saved.minRating)
  const [maxRating, setMaxRating] = useState(saved.maxRating)
  const [includeUnrated, setIncludeUnrated] = useState(saved.includeUnrated)
  const [cookedLower, setCookedLower] = useState(saved.cookedLower)
  const [cookedUpper, setCookedUpper] = useState<number | null>(saved.cookedUpper)
  const [sort, setSort] = useState<RecipeSort>(saved.sort)
  const [query, setQuery] = useState(saved.query)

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

  useEffect(() => {
    saveRecipeFilters({ sort, minRating, maxRating, includeUnrated, cookedLower, cookedUpper, query })
  }, [sort, minRating, maxRating, includeUnrated, cookedLower, cookedUpper, query])

  const cookedCeiling = recipes.reduce((highest, recipe) => Math.max(highest, recipe.times_cooked ?? 0), 0)
  const cookedLimit = Math.min(cookedUpper ?? cookedCeiling, cookedCeiling)
  const cookedFloor = Math.min(cookedLower, cookedLimit)
  const visible = recipes.filter((recipe) => {
    const cooked = recipe.times_cooked ?? 0
    return (
      matchesRatingFilter(
        { id: recipe.id, rating: recipe.rating, times_cooked: cooked },
        minRating,
        maxRating,
        includeUnrated,
      ) &&
      cooked >= cookedFloor &&
      cooked <= cookedLimit &&
      matchesQuery(recipe, query)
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
          <label className="recipe-search">
            Search
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or ingredient"
              type="search"
            />
          </label>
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
            lower={cookedFloor}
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

function loadRecipeFilters(): RecipeFilters {
  const defaults: RecipeFilters = {
    sort: 'name',
    minRating: 1,
    maxRating: 5,
    includeUnrated: true,
    cookedLower: 0,
    cookedUpper: null,
    query: '',
  }
  try {
    const raw = localStorage.getItem(FILTERS_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<RecipeFilters>
    const sort = SORT_OPTIONS.some((option) => option.value === parsed.sort) ? parsed.sort! : defaults.sort
    const minRating = clampRating(parsed.minRating, defaults.minRating)
    const maxRating = clampRating(parsed.maxRating, defaults.maxRating)
    return {
      sort,
      minRating: Math.min(minRating, maxRating),
      maxRating: Math.max(minRating, maxRating),
      includeUnrated: parsed.includeUnrated !== false,
      cookedLower: finiteNumber(parsed.cookedLower, 0),
      cookedUpper: parsed.cookedUpper == null ? null : finiteNumber(parsed.cookedUpper, 0),
      query: typeof parsed.query === 'string' ? parsed.query : '',
    }
  } catch {
    return defaults
  }
}

function saveRecipeFilters(filters: RecipeFilters) {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(filters))
  } catch {
    // The list still works if the browser refuses to store the filters.
  }
}

function clampRating(value: unknown, fallback: number) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 5) return fallback
  return number
}

function finiteNumber(value: unknown, fallback: number) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : fallback
}

function matchesQuery(recipe: RecipeListItem, query: string) {
  const terms = foldSearch(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const haystack = foldSearch([recipe.name, ...recipe.ingredientNames].join(' '))
  return terms.every((term) => haystack.includes(term))
}

function foldSearch(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr')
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
