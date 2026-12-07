import { supabase } from '../supabase'
import type { Ingredient, IngredientCategory } from '../types'

export async function findIngredientByName(name: string): Promise<Ingredient | null> {
  const trimmed = name.trim()
  if (!trimmed) return null

  const { data, error } = await supabase.from('ingredients').select('*').ilike('name', trimmed).limit(10)
  if (error) throw error

  const match = (data ?? []).find(
    (ingredient) => ingredient.name.toLowerCase() === trimmed.toLowerCase(),
  )
  return (match as Ingredient | undefined) ?? null
}

export async function findOrCreateIngredient(
  name: string,
  category: IngredientCategory,
): Promise<Ingredient> {
  const trimmed = name.trim()
  const { data: existing } = await supabase
    .from('ingredients')
    .select('*')
    .ilike('name', trimmed)
    .maybeSingle()

  if (existing) {
    if (existing.category !== category) {
      const { data: updated, error } = await supabase
        .from('ingredients')
        .update({ category })
        .eq('id', existing.id)
        .select()
        .single()
      if (error) throw error
      return updated as Ingredient
    }
    return existing as Ingredient
  }

  const { data, error } = await supabase
    .from('ingredients')
    .insert({ name: trimmed, category })
    .select()
    .single()

  if (error) throw error
  return data as Ingredient
}

export async function fetchIngredients(): Promise<Ingredient[]> {
  const { data, error } = await supabase
    .from('ingredients')
    .select('*')
    .order('name')

  if (error) throw error
  return (data ?? []) as Ingredient[]
}

export async function updateIngredient(
  id: string,
  updates: { name?: string; category?: IngredientCategory },
): Promise<Ingredient> {
  const payload: { name?: string; category?: IngredientCategory } = {}
  if (updates.name !== undefined) {
    const name = updates.name.trim()
    if (!name) throw new Error('Ingredient name cannot be empty.')
    payload.name = name
  }
  if (updates.category !== undefined) payload.category = updates.category

  const { data, error } = await supabase
    .from('ingredients')
    .update(payload)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    if (error.code === '23505') throw new Error('An ingredient with that name already exists.')
    throw error
  }
  return data as Ingredient
}

export async function deleteUnusedIngredients(ids: string[]): Promise<void> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return

  const { data: stillUsed, error: usedError } = await supabase
    .from('recipe_ingredients')
    .select('ingredient_id')
    .in('ingredient_id', unique)

  if (usedError) throw usedError

  const used = new Set((stillUsed ?? []).map((row) => row.ingredient_id as string))
  const unused = unique.filter((id) => !used.has(id))
  if (unused.length === 0) return

  const { data: onList, error: listError } = await supabase
    .from('shopping_list_items')
    .select('ingredient_id')
    .in('ingredient_id', unused)

  if (listError) throw listError

  const listed = new Set((onList ?? []).map((row) => row.ingredient_id as string))
  const removable = unused.filter((id) => !listed.has(id))
  if (removable.length === 0) return

  const { error } = await supabase.from('ingredients').delete().in('id', removable)
  if (error) throw error
}

export async function searchIngredients(query: string): Promise<Ingredient[]> {
  const { data, error } = await supabase
    .from('ingredients')
    .select('*')
    .ilike('name', `%${query}%`)
    .order('name')
    .limit(20)

  if (error) throw error
  return (data ?? []) as Ingredient[]
}
