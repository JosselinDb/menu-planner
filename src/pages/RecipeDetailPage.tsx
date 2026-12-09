import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Layout,
  LoadingState,
  ErrorState,
  Button,
  SetupBanner,
} from '../components/Layout'
import { addRecipeToMenu } from '../lib/api/menu'
import { addMenuIngredientsToShoppingList } from '../lib/api/shoppingList'
import { deleteRecipe, fetchRecipe, incrementTimesCooked, setRecipeRating } from '../lib/api/recipes'
import { isSupabaseConfigured } from '../lib/supabase'
import { RecipeImage } from '../components/RecipeImage'
import {
  formatDuration,
  formatIngredientName,
  formatQuantity,
  groupBySection,
  ingredientCategoryLabel,
  ingredientCategoryOrder,
  normalizeIngredientCategory,
  scaleQuantity,
  type RecipeIngredient,
  type RecipeWithDetails,
} from '../lib/types'

export function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [recipe, setRecipe] = useState<RecipeWithDetails | null>(null)
  const [servings, setServings] = useState(4)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [cooking, setCooking] = useState(false)
  const [addingToMenu, setAddingToMenu] = useState(false)
  const [addingToList, setAddingToList] = useState(false)
  const [menuNotice, setMenuNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!id || !isSupabaseConfigured) {
      setLoading(false)
      return
    }

    fetchRecipe(id)
      .then((data) => {
        setRecipe(data)
        setServings(data.servings)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [id])

  async function handleRate(rating: number | null) {
    if (!recipe) return
    const previous = recipe.rating
    setRecipe((current) => (current ? { ...current, rating } : current))
    try {
      await setRecipeRating(recipe.id, rating)
    } catch (err) {
      setRecipe((current) => (current ? { ...current, rating: previous } : current))
      setError(err instanceof Error ? err.message : 'Failed to save rating')
    }
  }

  async function handleCook() {
    if (!recipe) return
    setCooking(true)
    const previous = recipe.times_cooked
    try {
      const next = await incrementTimesCooked(recipe.id, previous)
      setRecipe((current) => (current ? { ...current, times_cooked: next } : current))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cook count')
    } finally {
      setCooking(false)
    }
  }

  async function handleAddToMenu() {
    if (!recipe) return
    setAddingToMenu(true)
    setMenuNotice(null)
    try {
      await addRecipeToMenu(recipe.id)
      setMenuNotice('Added to the menu.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add to menu')
    } finally {
      setAddingToMenu(false)
    }
  }

  async function handleAddToShoppingList() {
    if (!recipe) return
    const items = recipe.recipe_ingredients.flatMap((ri) =>
      ri.ingredient
        ? [
            {
              name: ri.ingredient.name,
              quantity_value: scaleQuantity(Number(ri.quantity_value), recipe.servings, servings),
              quantity_unit: ri.quantity_unit,
            },
          ]
        : [],
    )
    if (!items.length) {
      setError('This recipe has no ingredients to add.')
      return
    }

    setAddingToList(true)
    setMenuNotice(null)
    try {
      await addMenuIngredientsToShoppingList(items)
      setMenuNotice('Added to the shopping list.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add to the shopping list')
    } finally {
      setAddingToList(false)
    }
  }

  async function handleDelete() {
    if (!recipe || !window.confirm(`Delete "${recipe.name}"?`)) return
    setDeleting(true)
    try {
      await deleteRecipe(recipe.id)
      navigate('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete')
      setDeleting(false)
    }
  }

  return (
    <Layout
      title={recipe?.name ?? 'Recipe'}
      action={
        recipe && (
          <div className="header-actions">
            <Button type="button" variant="secondary" onClick={() => void handleAddToMenu()} disabled={addingToMenu}>
              {addingToMenu ? 'Adding…' : 'Add to menu'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleAddToShoppingList()}
              disabled={addingToList}
            >
              {addingToList ? 'Adding…' : 'Add to shopping list'}
            </Button>
            <Link to={`/recipes/${recipe.id}/edit`} className="btn btn-secondary">
              Edit
            </Link>
            <Button variant="danger" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        )
      }
    >
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}
      {menuNotice && <p className="menu-notice">{menuNotice}</p>}
      {recipe && (
        <article className="recipe-detail">
          <Link to="/" className="back-link">
            ← All recipes
          </Link>

          <div className="recipe-hero-row">
            <RecipeImage src={recipe.image_url} alt={recipe.name} variant="hero" />
            <section className="card recipe-overview">
              <h2>Overview</h2>
              <dl className="detail-list">
                <div>
                  <dt>Duration</dt>
                  <dd>
                    {formatDuration(recipe.prep_duration_minutes, recipe.cook_duration_minutes)}
                  </dd>
                </div>
                <div>
                  <dt>Base servings</dt>
                  <dd>{recipe.servings}</dd>
                </div>
                <div>
                  <dt>Rating</dt>
                  <dd>
                    <div className="star-rating" role="group" aria-label="Rating">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          className={recipe.rating != null && recipe.rating >= star ? 'is-on' : ''}
                          aria-pressed={recipe.rating === star}
                          aria-label={`${star} star${star === 1 ? '' : 's'}`}
                          onClick={() => void handleRate(recipe.rating === star ? null : star)}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                  </dd>
                </div>
                <div>
                  <dt>Cooked</dt>
                  <dd className="cook-count">
                    <span>{recipe.times_cooked}</span>
                    <Button type="button" variant="secondary" onClick={() => void handleCook()} disabled={cooking}>
                      {cooking ? 'Saving…' : 'Cook'}
                    </Button>
                  </dd>
                </div>
                {recipe.source_link && (
                  <div>
                    <dt>Source</dt>
                    <dd>
                      <a href={recipe.source_link} target="_blank" rel="noreferrer">
                        Open link
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>

          <div className="detail-grid">
            <section className="card">
              <div className="section-header">
                <h2>Ingredients</h2>
                <label className="servings-control">
                  For
                  <input
                    type="number"
                    min={1}
                    value={servings}
                    onChange={(e) => setServings(Math.max(1, Number(e.target.value) || 1))}
                  />
                  people
                </label>
              </div>
              <div className="ingredient-groups">
                {groupBySection(recipe.recipe_ingredients).map((group) => (
                  <div key={`${group.section}-${group.start}`}>
                    {group.section && <h3 className="ingredient-section-title">{group.section}</h3>}
                    {groupByCategory(group.items).map((categoryGroup) => (
                      <div key={categoryGroup.category}>
                        <h4 className="ingredient-category-title">
                          {ingredientCategoryLabel(categoryGroup.category)}
                        </h4>
                        <ul className="ingredient-list">
                          {categoryGroup.items.map((ri) => (
                            <li key={ri.id}>
                              <span>
                                {ri.ingredient?.name ? formatIngredientName(ri.ingredient.name) : 'Unknown'}
                              </span>
                              <span className="quantity">
                                {formatQuantity(
                                  scaleQuantity(Number(ri.quantity_value), recipe.servings, servings),
                                  ri.quantity_unit,
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <h2>Instructions</h2>
              <ol className="instruction-list">
                {recipe.recipe_instructions.map((step) => (
                  <li key={step.id}>
                    <span className="quantity">{step.step_number}.</span>
                    <span>{step.instruction_text}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </article>
      )}
    </Layout>
  )
}

function groupByCategory(items: RecipeIngredient[]) {
  const sorted = [...items].sort((a, b) => {
    const byCategory =
      ingredientCategoryOrder(a.ingredient?.category ?? 'other') -
      ingredientCategoryOrder(b.ingredient?.category ?? 'other')
    if (byCategory !== 0) return byCategory
    return (a.ingredient?.name ?? '').localeCompare(b.ingredient?.name ?? '', 'fr')
  })

  const groups: { category: string; items: RecipeIngredient[] }[] = []
  for (const item of sorted) {
    const category = normalizeIngredientCategory(item.ingredient?.category ?? 'other')
    const last = groups[groups.length - 1]
    if (last && last.category === category) last.items.push(item)
    else groups.push({ category, items: [item] })
  }
  return groups
}
