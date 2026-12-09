import { supabase } from '../supabase'
import { normalizeIngredientName, type ShoppingListItem } from '../types'
import { ensureIngredientNamesLowercase, findIngredientByName } from './ingredients'

const selectWithIngredient = '*, ingredient:ingredients (*)'

export async function fetchShoppingList(): Promise<ShoppingListItem[]> {
  void ensureIngredientNamesLowercase().catch(() => {})
  const { data, error } = await supabase
    .from('shopping_list_items')
    .select(selectWithIngredient)
    .order('checked')
    .order('created_at')

  if (error) throw error
  return (data ?? []) as ShoppingListItem[]
}

export async function addShoppingItem(
  name: string,
  quantityValue: number,
  quantityUnit: string,
): Promise<void> {
  const trimmed = normalizeIngredientName(name)
  if (!trimmed) return
  const ingredient = await findIngredientByName(trimmed)

  let existingQuery = supabase
    .from('shopping_list_items')
    .select('*')
    .eq('quantity_unit', quantityUnit)
    .eq('checked', false)

  existingQuery = ingredient
    ? existingQuery.eq('ingredient_id', ingredient.id)
    : existingQuery.is('ingredient_id', null).ilike('custom_name', trimmed)

  const { data: existingRows, error: existingError } = await existingQuery
  if (existingError) throw new Error(shoppingSetupError(existingError.message))

  const existing = (existingRows ?? []).find((row) =>
    ingredient
      ? row.ingredient_id === ingredient.id
      : String(row.custom_name ?? '').toLowerCase() === trimmed.toLowerCase(),
  )

  if (existing) {
    const { error } = await supabase
      .from('shopping_list_items')
      .update({
        quantity_value: Number(existing.quantity_value) + quantityValue,
      })
      .eq('id', existing.id)
    if (error) throw error
    return
  }

  const { error } = await supabase.from('shopping_list_items').insert(
    ingredient
      ? {
          ingredient_id: ingredient.id,
          quantity_value: quantityValue,
          quantity_unit: quantityUnit,
        }
      : {
          ingredient_id: null,
          custom_name: trimmed,
          quantity_value: quantityValue,
          quantity_unit: quantityUnit,
        },
  )

  if (error) throw new Error(shoppingSetupError(error.message))
}

function shoppingSetupError(message: string): string {
  if (message.includes('custom_name') || message.includes('schema cache') || message.includes('null value in column "ingredient_id"')) {
    return 'Run supabase/migration-shopping-custom-names.sql in the Supabase SQL editor, then try again.'
  }
  return message
}

export async function updateShoppingItem(
  id: string,
  updates: Partial<Pick<ShoppingListItem, 'quantity_value' | 'quantity_unit' | 'checked'>>,
): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').update(updates).eq('id', id)
  if (error) throw error
}

export async function removeShoppingItem(id: string): Promise<void> {
  const { error } = await supabase.from('shopping_list_items').delete().eq('id', id)
  if (error) throw error
}

export async function clearShoppingList(): Promise<void> {
  const { error } = await supabase
    .from('shopping_list_items')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')

  if (error) throw error
}

export async function clearCheckedItems(): Promise<void> {
  const { error } = await supabase
    .from('shopping_list_items')
    .delete()
    .eq('checked', true)

  if (error) throw error
}

export async function addMenuIngredientsToShoppingList(
  items: { name: string; quantity_value: number; quantity_unit: string }[],
): Promise<void> {
  for (const item of items) {
    await addShoppingItem(item.name, item.quantity_value, item.quantity_unit)
  }
}
