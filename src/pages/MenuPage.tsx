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

const STRATEGIES: { value: MenuStrategy; label: string; detail: string }[] = [
  { value: 'random', label: 'Random', detail: 'Any recipes, with no preference.' },
  {
    value: 'least_cooked',
    label: 'Least cooked',
    detail: 'Prefer recipes you have made less often. Ties are chosen at random.',
  },
  {
    value: 'weighted',
    label: 'Weighted',
    detail: 'Prefer a high score: −a × times cooked + b × rating. No stars counts as 2.5.',
  },
]

export function MenuPage() {
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(5)
  const [strategy, setStrategy] = useState<MenuStrategy>('random')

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
      await generateMenu(count, strategy)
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
        <label className="field">
          Number of recipes
          <input
            type="number"
            min={1}
            value={count}
            onChange={(event) => setCount(Math.max(1, Number(event.target.value) || 1))}
          />
        </label>
        <fieldset className="choice-list">
          <legend>How to choose</legend>
          {STRATEGIES.map((option) => (
            <label key={option.value}>
              <input
                type="radio"
                name="menu-strategy"
                value={option.value}
                checked={strategy === option.value}
                onChange={() => setStrategy(option.value)}
              />
              <span>
                <strong>{option.label}</strong>
                <span className="muted">{option.detail}</span>
              </span>
            </label>
          ))}
        </fieldset>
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
