import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Layout,
  Button,
  LoadingState,
  ErrorState,
  EmptyState,
  SetupBanner,
} from '../components/Layout'
import {
  clearMenu,
  fetchMenu,
  generateMenu,
  removeMenuItem,
  replaceMenuSlot,
} from '../lib/api/menu'
import { isSupabaseConfigured } from '../lib/supabase'
import { RecipeImage } from '../components/RecipeImage'
import type { MenuStrategy } from '../lib/menuSelection'
import { formatDuration, type MenuItem } from '../lib/types'

const STRATEGIES: { value: MenuStrategy; label: string }[] = [
  { value: 'random', label: 'Random' },
  { value: 'least_cooked', label: 'Least cooked' },
  { value: 'weighted', label: 'Weighted' },
]

export function MenuPage() {
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(5)
  const [strategy, setStrategy] = useState<MenuStrategy>('random')
  const [minRating, setMinRating] = useState(0)
  const [maxRating, setMaxRating] = useState(5)

  async function load() {
    setError(null)
    try {
      setItems(await fetchMenu())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load menu')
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

  async function handleGenerate() {
    setBusy(true)
    setError(null)
    try {
      await generateMenu(count, strategy, { min: minRating, max: maxRating })
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate menu')
    } finally {
      setBusy(false)
    }
  }

  async function handleReplace(id: string) {
    setBusy(true)
    try {
      await replaceMenuSlot(id)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to replace recipe')
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove(id: string) {
    try {
      await removeMenuItem(id)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item')
    }
  }

  async function handleClear() {
    if (!window.confirm('Clear the entire menu?')) return
    setBusy(true)
    try {
      await clearMenu()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear menu')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Layout
      title="Menu"
      action={
        items.length > 0 ? (
          <Button variant="ghost" onClick={handleClear} disabled={busy}>
            Clear
          </Button>
        ) : undefined
      }
    >
      {!isSupabaseConfigured && <SetupBanner />}

      <section className="card menu-actions">
        <div className="menu-generate-row">
          <label className="field">
            Recipes
            <input
              type="number"
              min={1}
              aria-label="Number of recipes"
              value={count}
              onChange={(event) => setCount(Math.max(1, Number(event.target.value) || 1))}
            />
          </label>
          <div className="strategy-slider">
            <input
              type="range"
              min={0}
              max={2}
              step={1}
              aria-label="How to choose"
              value={STRATEGIES.findIndex((option) => option.value === strategy)}
              onChange={(event) => setStrategy(STRATEGIES[Number(event.target.value)].value)}
            />
            <div className="strategy-ticks">
              {STRATEGIES.map((option) => (
                <span key={option.value} className={option.value === strategy ? 'is-active' : ''}>
                  {option.label}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="menu-generate-row">
          <label className="field">
            Min rating
            <input
              type="number"
              min={0}
              max={5}
              step={1}
              value={minRating}
              onChange={(event) => {
                const next = clampRating(event.target.value)
                setMinRating(Math.min(next, maxRating))
              }}
            />
          </label>
          <label className="field">
            Max rating
            <input
              type="number"
              min={0}
              max={5}
              step={1}
              value={maxRating}
              onChange={(event) => {
                const next = clampRating(event.target.value)
                setMaxRating(Math.max(next, minRating))
              }}
            />
          </label>
        </div>
        <p className="muted rating-filter-note">Recipes with no rating are always included.</p>
        {strategy === 'weighted' && (
          <p className="muted">
            <Link to="/weights">Set the weights a and b</Link>
          </p>
        )}
        <Button onClick={handleGenerate} disabled={busy || count < 1}>
          {busy ? 'Working…' : items.length ? 'Regenerate menu' : 'Generate menu'}
        </Button>
      </section>

      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}

      {!loading && items.length === 0 && (
        <EmptyState message="No menu yet. Choose how many recipes to sample." />
      )}

      <ul className="menu-list">
        {items.map((item) => (
          <li key={item.id} className="card menu-item">
            <div className="menu-item-header">
              {item.recipe && (
                <Link to={`/recipes/${item.recipe.id}`} className="menu-recipe-thumb" aria-hidden>
                  <RecipeImage src={item.recipe.image_url} alt="" variant="thumb" />
                </Link>
              )}
              <div className="menu-item-copy">
                {item.recipe && (
                  <>
                    <Link to={`/recipes/${item.recipe.id}`} className="menu-recipe-link">
                      <h2>{item.recipe.name}</h2>
                    </Link>
                    <p className="muted">
                      {formatDuration(
                        item.recipe.prep_duration_minutes,
                        item.recipe.cook_duration_minutes,
                      )}{' '}
                      · {item.recipe.servings} servings
                    </p>
                  </>
                )}
              </div>
              <div className="menu-item-actions">
                <Button variant="secondary" onClick={() => handleReplace(item.id)} disabled={busy}>
                  Shuffle
                </Button>
                <Button variant="ghost" onClick={() => handleRemove(item.id)} disabled={busy}>
                  Remove
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Layout>
  )
}

function clampRating(value: string): number {
  const rating = Math.round(Number(value))
  if (!Number.isFinite(rating)) return 0
  return Math.min(5, Math.max(0, rating))
}
