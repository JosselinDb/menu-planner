import { supabase } from '../supabase'
import { deleteRecipeImageByUrl, uploadRecipeImage } from './storage'
import { deleteUnusedIngredients, ensureIngredientNamesLowercase, findOrCreateIngredient } from './ingredients'
import {
  formatIngredientName,
  normalizeIngredientCategory,
  type RecipeListItem,
  type RecipeFormData,
  type RecipeImageInput,
  type RecipeWithDetails,
} from '../types'

const recipeSelect = `
  *,
  recipe_ingredients (
    *,
    ingredient:ingredients (*)
  ),
  recipe_instructions (*)
`

export async function fetchRecipes(): Promise<RecipeListItem[]> {
  const { data, error } = await supabase
    .from('recipes')
    .select(`
      *,
      recipe_ingredients (
        ingredient:ingredients (
          name
        )
      )
    `)
    .order('name')

  if (error) throw error
  return (data ?? []).map((recipe) => {
    const names = new Set<string>()
    for (const line of recipe.recipe_ingredients ?? []) {
      const ingredient = Array.isArray(line.ingredient) ? line.ingredient[0] : line.ingredient
      if (ingredient?.name) names.add(ingredient.name)
    }
    return {
      id: recipe.id,
      name: recipe.name,
      source_link: recipe.source_link,
      prep_duration_minutes: recipe.prep_duration_minutes,
      cook_duration_minutes: recipe.cook_duration_minutes,
      servings: recipe.servings,
      image_url: recipe.image_url,
      rating: recipe.rating ?? null,
      times_cooked: recipe.times_cooked ?? 0,
      created_at: recipe.created_at,
      updated_at: recipe.updated_at,
      ingredientNames: [...names],
    }
  })
}

export async function fetchRecipe(id: string): Promise<RecipeWithDetails> {
  void ensureIngredientNamesLowercase().catch(() => {})
  const { data, error } = await supabase
    .from('recipes')
    .select(recipeSelect)
    .eq('id', id)
    .single()

  if (error) throw error

  const recipe = data as RecipeWithDetails
  recipe.rating = recipe.rating ?? null
  recipe.times_cooked = recipe.times_cooked ?? 0
  recipe.recipe_ingredients.sort((a, b) => a.sort_order - b.sort_order)
  recipe.recipe_instructions.sort((a, b) => a.step_number - b.step_number)
  return recipe
}

export async function setRecipeRating(id: string, rating: number | null): Promise<void> {
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw new Error('Rating must be from 1 to 5.')
  }

  const { error } = await supabase.from('recipes').update({ rating }).eq('id', id)
  if (error) throw new Error(recipeStatsError(error.message))
}

export async function incrementTimesCooked(id: string, current: number): Promise<number> {
  const next = current + 1
  const { error } = await supabase.from('recipes').update({ times_cooked: next }).eq('id', id)
  if (error) throw new Error(recipeStatsError(error.message))
  return next
}

function recipeStatsError(message: string): string {
  if (message.includes('rating') || message.includes('times_cooked') || message.includes('schema cache')) {
    return 'Run supabase/migration-recipe-stats.sql in the Supabase SQL editor, then try again.'
  }
  return message
}

export async function createRecipe(
  form: RecipeFormData,
  image?: RecipeImageInput,
): Promise<string> {
  const { data: recipe, error: recipeError } = await supabase
    .from('recipes')
    .insert({
      name: form.name.trim(),
      source_link: form.source_link.trim() || null,
      prep_duration_minutes: form.prep_duration_minutes,
      cook_duration_minutes: form.cook_duration_minutes,
      servings: form.servings,
    })
    .select('id')
    .single()

  if (recipeError) throw recipeError

  await saveRecipeRelations(recipe.id, form)

  if (image?.file) {
    const imageUrl = await uploadRecipeImage(recipe.id, image.file)
    const { error } = await supabase
      .from('recipes')
      .update({ image_url: imageUrl })
      .eq('id', recipe.id)
    if (error) throw error
  }

  return recipe.id
}

export async function updateRecipe(
  id: string,
  form: RecipeFormData,
  image?: RecipeImageInput,
): Promise<void> {
  const updates: Record<string, unknown> = {
    name: form.name.trim(),
    source_link: form.source_link.trim() || null,
    prep_duration_minutes: form.prep_duration_minutes,
    cook_duration_minutes: form.cook_duration_minutes,
    servings: form.servings,
  }

  if (image?.remove && image.currentUrl) {
    await deleteRecipeImageByUrl(image.currentUrl)
    updates.image_url = null
  } else if (image?.file) {
    if (image.currentUrl) {
      await deleteRecipeImageByUrl(image.currentUrl)
    }
    updates.image_url = await uploadRecipeImage(id, image.file)
  }

  const previousIngredientIds = await ingredientIdsForRecipe(id)

  const { error: recipeError } = await supabase.from('recipes').update(updates).eq('id', id)
  if (recipeError) throw recipeError

  const { error: ingredientsError } = await supabase
    .from('recipe_ingredients')
    .delete()
    .eq('recipe_id', id)
  if (ingredientsError) throw ingredientsError

  const { error: instructionsError } = await supabase
    .from('recipe_instructions')
    .delete()
    .eq('recipe_id', id)
  if (instructionsError) throw instructionsError

  try {
    await saveRecipeRelations(id, form)
  } finally {
    await deleteUnusedIngredients(previousIngredientIds)
  }
}

export async function deleteRecipe(id: string): Promise<void> {
  const { data, error: fetchError } = await supabase
    .from('recipes')
    .select('image_url')
    .eq('id', id)
    .single()

  if (fetchError) throw fetchError

  if (data?.image_url) {
    await deleteRecipeImageByUrl(data.image_url)
  }

  const previousIngredientIds = await ingredientIdsForRecipe(id)

  const { error } = await supabase.from('recipes').delete().eq('id', id)
  if (error) throw error

  await deleteUnusedIngredients(previousIngredientIds)
}

async function ingredientIdsForRecipe(recipeId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('recipe_ingredients')
    .select('ingredient_id')
    .eq('recipe_id', recipeId)

  if (error) throw error
  return [...new Set((data ?? []).map((row) => row.ingredient_id as string))]
}

async function saveRecipeRelations(recipeId: string, form: RecipeFormData): Promise<void> {
  const ingredientRows = []
  for (let i = 0; i < form.ingredients.length; i++) {
    const item = form.ingredients[i]
    if (!item.ingredient_name.trim()) continue

    const ingredient = await findOrCreateIngredient(
      item.ingredient_name,
      item.ingredient_category,
    )

    ingredientRows.push({
      recipe_id: recipeId,
      ingredient_id: ingredient.id,
      quantity_value: item.quantity_value,
      quantity_unit: item.quantity_unit,
      sort_order: i,
      section: item.section.trim(),
    })
  }

  if (ingredientRows.length > 0) {
    const { error } = await supabase.from('recipe_ingredients').insert(ingredientRows)
    if (error) throw error
  }

  const instructionRows = form.instructions
    .map((text, index) => ({ text: text.trim(), step: index + 1 }))
    .filter(({ text }) => text.length > 0)
    .map(({ text, step }) => ({
      recipe_id: recipeId,
      step_number: step,
      instruction_text: text,
    }))

  if (instructionRows.length > 0) {
    const { error } = await supabase.from('recipe_instructions').insert(instructionRows)
    if (error) throw error
  }
}

export function recipeToFormData(recipe: RecipeWithDetails): RecipeFormData {
  return {
    name: recipe.name,
    source_link: recipe.source_link ?? '',
    prep_duration_minutes: recipe.prep_duration_minutes,
    cook_duration_minutes: recipe.cook_duration_minutes,
    servings: recipe.servings,
    ingredients: recipe.recipe_ingredients.map((ri) => ({
      ingredient_name: ri.ingredient?.name ? formatIngredientName(ri.ingredient.name) : '',
      ingredient_category: normalizeIngredientCategory(ri.ingredient?.category ?? 'other'),
      quantity_value: Number(ri.quantity_value),
      quantity_unit: ri.quantity_unit,
      section: ri.section ?? '',
    })),
    instructions: recipe.recipe_instructions.map((i) => i.instruction_text),
  }
}
