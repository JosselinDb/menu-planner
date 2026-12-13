export const INGREDIENT_CATEGORIES = [
  'produce',
  'herbs_spices',
  'condiments',
  'starches',
  'baking',
  'dairy',
  'meat',
  'fish',
  'frozen',
  'other',
] as const

export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number]

const INGREDIENT_CATEGORY_LABELS: Record<IngredientCategory, string> = {
  produce: 'Produce',
  herbs_spices: 'Herbs & spices',
  condiments: 'Condiments',
  starches: 'Starches',
  baking: 'Baking',
  dairy: 'Dairy',
  meat: 'Meat',
  fish: 'Fish',
  frozen: 'Frozen',
  other: 'Other',
}

export function normalizeIngredientCategory(category: string): IngredientCategory {
  if (category === 'spices') return 'herbs_spices'
  if (category === 'pantry') return 'condiments'
  if ((INGREDIENT_CATEGORIES as readonly string[]).includes(category)) {
    return category as IngredientCategory
  }
  return 'other'
}

export function ingredientCategoryLabel(category: string): string {
  return INGREDIENT_CATEGORY_LABELS[normalizeIngredientCategory(category)]
}

export function ingredientCategoryOrder(category: string): number {
  const index = INGREDIENT_CATEGORIES.indexOf(normalizeIngredientCategory(category))
  return index === -1 ? INGREDIENT_CATEGORIES.length : index
}

export function normalizeIngredientName(name: string): string {
  return name.trim().toLocaleLowerCase('fr')
}

export function formatIngredientName(name: string): string {
  const normalized = normalizeIngredientName(name)
  if (!normalized) return ''
  return normalized.charAt(0).toLocaleUpperCase('fr') + normalized.slice(1)
}

export const QUANTITY_UNITS = [
  'g',
  'kg',
  'ml',
  'L',
  'tbsp',
  'tsp',
  'cup',
  'piece',
  'pinch',
  'clove',
  'slice',
  'can',
  'pack',
] as const

export type QuantityUnit = (typeof QUANTITY_UNITS)[number]

export interface Ingredient {
  id: string
  name: string
  category: IngredientCategory
  created_at: string
}

export interface Recipe {
  id: string
  name: string
  source_link: string | null
  prep_duration_minutes: number
  cook_duration_minutes: number
  servings: number
  image_url: string | null
  rating: number | null
  times_cooked: number
  created_at: string
  updated_at: string
}

export interface RecipeImageInput {
  file?: File | null
  remove?: boolean
  currentUrl?: string | null
}

export interface RecipeIngredient {
  id: string
  recipe_id: string
  ingredient_id: string
  quantity_value: number
  quantity_unit: string
  sort_order: number
  section: string
  ingredient?: Ingredient
}

export interface RecipeInstruction {
  id: string
  recipe_id: string
  step_number: number
  instruction_text: string
}

export interface RecipeListItem extends Recipe {
  ingredientNames: string[]
}

export interface RecipeWithDetails extends Recipe {
  recipe_ingredients: RecipeIngredient[]
  recipe_instructions: RecipeInstruction[]
}

export interface ShoppingListItem {
  id: string
  ingredient_id: string | null
  custom_name: string | null
  quantity_value: number
  quantity_unit: string
  checked: boolean
  created_at: string
  ingredient?: Ingredient | null
}

export interface MenuItem {
  id: string
  recipe_id: string
  sort_order: number
  menu_date: string | null
  created_at: string
  recipe?: Recipe
}

export interface RecipeIngredientInput {
  ingredient_name: string
  ingredient_category: IngredientCategory
  quantity_value: number
  quantity_unit: string
  section: string
}

export interface RecipeFormData {
  name: string
  source_link: string
  prep_duration_minutes: number
  cook_duration_minutes: number
  servings: number
  ingredients: RecipeIngredientInput[]
  instructions: string[]
}

export function groupBySection<T extends { section: string }>(items: T[]) {
  const groups: { section: string; start: number; items: T[] }[] = []
  items.forEach((item, index) => {
    const last = groups[groups.length - 1]
    if (last && last.section === item.section) last.items.push(item)
    else groups.push({ section: item.section, start: index, items: [item] })
  })
  return groups
}

export function scaleQuantity(value: number, fromServings: number, toServings: number): number {
  if (fromServings <= 0) return value
  const scaled = (value * toServings) / fromServings
  return Math.round(scaled * 100) / 100
}

export function formatDuration(prepMinutes: number, cookMinutes: number): string {
  const total = prepMinutes + cookMinutes
  if (total === 0) return '—'
  const parts: string[] = []
  if (prepMinutes > 0) parts.push(`${prepMinutes} min prep`)
  if (cookMinutes > 0) parts.push(`${cookMinutes} min cook`)
  return parts.join(' · ')
}

export function formatQuantity(value: number, unit: string): string {
  const formatted = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '')
  return unit ? `${formatted} ${unit}` : formatted
}
