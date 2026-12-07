import { supabase } from '../supabase'
import type { Ingredient, IngredientCategory } from '../types'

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
