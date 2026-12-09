import { supabase } from '../supabase'
import {
  DEFAULT_MENU_WEIGHTS,
  emptyCategoryWeights,
  matchesRatingFilter,
  selectRecipes,
  type CategoryWeights,
  type MenuStrategy,
  type MenuWeights,
} from '../menuSelection'
import { INGREDIENT_CATEGORIES, normalizeIngredientCategory, type IngredientCategory, type MenuItem, type RecipeWithDetails } from '../types'
import { fetchRecipe } from './recipes'

export type { MenuStrategy, MenuWeights }

const selectWithRecipe = '*, recipe:recipes (*)'

export async function fetchMenu(): Promise<MenuItem[]> {
  const { data, error } = await supabase
    .from('menu_items')
    .select(selectWithRecipe)
    .order('sort_order')

  if (error) throw error
  return (data ?? []) as MenuItem[]
}

export async function generateMenu(
  count: number,
  strategy: MenuStrategy,
  ratingRange: { min: number; max: number; includeUnrated?: boolean } = {
    min: 1,
    max: 5,
    includeUnrated: true,
  },
): Promise<number> {
  const { data: recipes, error: recipesError } = await supabase.from('recipes').select(`
      id,
      times_cooked,
      rating,
      recipe_ingredients (
        ingredient:ingredients (
          id,
          category
        )
      )
    `)

  if (recipesError) throw new Error(menuSetupError(recipesError.message))
  if (!recipes?.length) throw new Error('Add some recipes before generating a menu.')

  const weights = strategy === 'weighted' ? await fetchMenuWeights() : DEFAULT_MENU_WEIGHTS
  const eligible = recipes
    .map((recipe) => ({
      id: recipe.id as string,
      times_cooked: Number(recipe.times_cooked) || 0,
      rating: recipe.rating == null ? null : Number(recipe.rating),
      ingredientCategories: ingredientCategoriesFromRecipe(recipe),
    }))
    .filter((recipe) =>
      matchesRatingFilter(recipe, ratingRange.min, ratingRange.max, ratingRange.includeUnrated !== false),
    )

  if (!eligible.length) throw new Error('No recipes match this rating range.')

  const selected = selectRecipes(eligible, count, strategy, weights)

  const { error: clearError } = await supabase
    .from('menu_items')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')
  if (clearError) throw clearError

  const rows = selected.map((recipe, index) => ({
    recipe_id: recipe.id,
    sort_order: index,
    menu_date: null,
  }))

  const { error } = await supabase.from('menu_items').insert(rows)
  if (error) throw error
  return rows.length
}

export async function fetchMenuWeights(): Promise<MenuWeights> {
  const { data, error } = await supabase
    .from('menu_weights')
    .select('cooked_weight, rating_weight, category_weights')
    .eq('id', 1)
    .maybeSingle()

  if (error) throw new Error(weightsSetupError(error.message))
  if (!data) return DEFAULT_MENU_WEIGHTS

  return {
    cooked: Number(data.cooked_weight),
    rating: Number(data.rating_weight),
    categories: categoryWeightsFromJson(data.category_weights),
  }
}

export async function saveMenuWeights(weights: MenuWeights): Promise<void> {
  const { error } = await supabase.from('menu_weights').upsert({
    id: 1,
    cooked_weight: weights.cooked,
    rating_weight: weights.rating,
    category_weights: weights.categories,
    direct_weights: true,
  })

  if (error) throw new Error(weightsSetupError(error.message))
}

function categoryWeightsFromJson(value: unknown): CategoryWeights {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const weights = emptyCategoryWeights()
  for (const category of INGREDIENT_CATEGORIES) {
    const parsed = Number(source[category])
    if (Number.isFinite(parsed)) weights[category] = parsed
  }
  return weights
}

function ingredientCategoriesFromRecipe(recipe: {
  recipe_ingredients?: {
    ingredient?: { id?: string; category?: string } | { id?: string; category?: string }[] | null
  }[] | null
}): Partial<Record<IngredientCategory, string[]>> {
  const grouped: Partial<Record<IngredientCategory, string[]>> = {}
  const seen = new Set<string>()
  for (const line of recipe.recipe_ingredients ?? []) {
    const ingredient = Array.isArray(line.ingredient) ? line.ingredient[0] : line.ingredient
    if (!ingredient?.id || seen.has(ingredient.id)) continue
    seen.add(ingredient.id)
    const category = normalizeIngredientCategory(ingredient.category ?? 'other')
    const ids = grouped[category] ?? []
    ids.push(ingredient.id)
    grouped[category] = ids
  }
  return grouped
}

function menuSetupError(message: string): string {
  if (message.includes('times_cooked') || message.includes('rating') || message.includes('schema cache')) {
    return 'Run supabase/migration-recipe-stats.sql in the Supabase SQL editor, then try again.'
  }
  return message
}

function weightsSetupError(message: string): string {
  if (
    message.includes('category_weights') ||
    message.includes('direct_weights') ||
    message.includes('menu_weights') ||
    message.includes('schema cache')
  ) {
    return 'Run supabase/migration-menu-category-weights.sql in the Supabase SQL editor, then try again.'
  }
  return message
}

export async function replaceMenuSlot(menuItemId: string): Promise<void> {
  const { data: menuItem, error: fetchError } = await supabase
    .from('menu_items')
    .select('id, recipe_id')
    .eq('id', menuItemId)
    .single()

  if (fetchError) throw fetchError

  const { data: recipes, error: recipesError } = await supabase
    .from('recipes')
    .select('id')

  if (recipesError) throw recipesError
  if (!recipes?.length) throw new Error('No recipes available.')

  const alternatives = recipes.filter((r) => r.id !== menuItem.recipe_id)
  const pool = alternatives.length > 0 ? alternatives : recipes
  const pick = pool[Math.floor(Math.random() * pool.length)]

  const { error } = await supabase
    .from('menu_items')
    .update({ recipe_id: pick.id })
    .eq('id', menuItemId)

  if (error) throw error
}

export async function addRecipeToMenu(recipeId: string): Promise<void> {
  const menu = await fetchMenu()
  const sortOrder = menu.reduce((max, item) => Math.max(max, item.sort_order), -1) + 1

  const { error } = await supabase.from('menu_items').insert({
    recipe_id: recipeId,
    sort_order: sortOrder,
    menu_date: null,
  })
  if (error) throw error
}

export async function removeMenuItem(id: string): Promise<void> {
  const { error } = await supabase.from('menu_items').delete().eq('id', id)
  if (error) throw error
}

export async function fetchMenuRecipesWithDetails(): Promise<RecipeWithDetails[]> {
  const menu = await fetchMenu()
  const recipes: RecipeWithDetails[] = []

  for (const item of menu) {
    if (item.recipe_id) {
      recipes.push(await fetchRecipe(item.recipe_id))
    }
  }

  return recipes
}

export async function clearMenu(): Promise<void> {
  const { error } = await supabase.from('menu_items').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  if (error) throw error
}
