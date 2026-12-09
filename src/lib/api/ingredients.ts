import { supabase } from '../supabase'
import { normalizeIngredientName, type Ingredient, type IngredientCategory } from '../types'

let lowercaseNamesPromise: Promise<void> | null = null

export function ensureIngredientNamesLowercase(): Promise<void> {
  lowercaseNamesPromise ??= lowercaseStoredIngredientNames().catch((error) => {
    lowercaseNamesPromise = null
    throw error
  })
  return lowercaseNamesPromise
}

async function lowercaseStoredIngredientNames(): Promise<void> {
  const { data, error } = await supabase.from('ingredients').select('id, name')
  if (error) throw error

  const pending = (data ?? []).filter((row) => {
    const stored = normalizeIngredientName(row.name)
    return stored.length > 0 && row.name !== stored
  })

  await Promise.all(
    pending.map((row) =>
      supabase.from('ingredients').update({ name: normalizeIngredientName(row.name) }).eq('id', row.id),
    ),
  )

  const { data: customRows, error: customError } = await supabase
    .from('shopping_list_items')
    .select('id, custom_name')
    .not('custom_name', 'is', null)

  if (customError) return

  const customPending = (customRows ?? []).filter((row) => {
    const stored = normalizeIngredientName(row.custom_name ?? '')
    return stored.length > 0 && row.custom_name !== stored
  })

  await Promise.all(
    customPending.map((row) =>
      supabase
        .from('shopping_list_items')
        .update({ custom_name: normalizeIngredientName(row.custom_name ?? '') })
        .eq('id', row.id),
    ),
  )
}

export async function findIngredientByName(name: string): Promise<Ingredient | null> {
  const stored = normalizeIngredientName(name)
  if (!stored) return null

  const { data, error } = await supabase.from('ingredients').select('*').ilike('name', stored).limit(10)
  if (error) throw error

  const match = (data ?? []).find((ingredient) => normalizeIngredientName(ingredient.name) === stored)
  return (match as Ingredient | undefined) ?? null
}

export async function findOrCreateIngredient(
  name: string,
  category: IngredientCategory,
): Promise<Ingredient> {
  const stored = normalizeIngredientName(name)
  if (!stored) throw new Error('Ingredient name cannot be empty.')

  const { data: existing, error: lookupError } = await supabase
    .from('ingredients')
    .select('*')
    .ilike('name', stored)
    .maybeSingle()

  if (lookupError) throw lookupError

  if (existing) {
    const patch: { name?: string; category?: IngredientCategory } = {}
    if (existing.name !== stored) patch.name = stored
    if (existing.category !== category) patch.category = category
    if (Object.keys(patch).length === 0) return existing as Ingredient

    const { data: updated, error } = await supabase
      .from('ingredients')
      .update(patch)
      .eq('id', existing.id)
      .select()
      .single()
    if (error) throw error
    return updated as Ingredient
  }

  const { data, error } = await supabase
    .from('ingredients')
    .insert({ name: stored, category })
    .select()
    .single()

  if (error) throw error
  return data as Ingredient
}

export async function fetchIngredients(): Promise<Ingredient[]> {
  void ensureIngredientNamesLowercase().catch(() => {})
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
    const name = normalizeIngredientName(updates.name)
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
