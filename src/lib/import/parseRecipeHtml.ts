import type { IngredientCategory, RecipeFormData, RecipeIngredientInput } from '../types'

export interface ParsedRecipe {
  name: string
  source_link: string
  prep_duration_minutes: number
  cook_duration_minutes: number
  servings: number
  ingredients: RecipeIngredientInput[]
  instructions: string[]
  image_url: string | null
}

const UNIT_RULES: { pattern: RegExp; unit: string; scale?: number }[] = [
  { pattern: /^cuilleres?\s+a\s+soupe\b/i, unit: 'tbsp' },
  { pattern: /^cuilleres?\s+a\s+cafe\b/i, unit: 'tsp' },
  { pattern: /^c\.?\s*a\s+soupe\b/i, unit: 'tbsp' },
  { pattern: /^c\.?\s*a\s+cafe\b/i, unit: 'tsp' },
  { pattern: /^cas\b/i, unit: 'tbsp' },
  { pattern: /^cac\b/i, unit: 'tsp' },
  { pattern: /^tbsp\b/i, unit: 'tbsp' },
  { pattern: /^tsp\b/i, unit: 'tsp' },
  { pattern: /^kilogrammes?\b/i, unit: 'kg' },
  { pattern: /^kg\b/i, unit: 'kg' },
  { pattern: /^grammes?\b/i, unit: 'g' },
  { pattern: /^millilitres?\b/i, unit: 'ml' },
  { pattern: /^ml\b/i, unit: 'ml' },
  { pattern: /^centilitres?\b/i, unit: 'ml', scale: 10 },
  { pattern: /^cl\b/i, unit: 'ml', scale: 10 },
  { pattern: /^litres?\b/i, unit: 'L' },
  { pattern: /^l\b/i, unit: 'L' },
  { pattern: /^g\b/i, unit: 'g' },
  { pattern: /^pincees?\b/i, unit: 'pinch' },
  { pattern: /^pinches?\b/i, unit: 'pinch' },
  { pattern: /^gousses?\b/i, unit: 'clove' },
  { pattern: /^cloves?\b/i, unit: 'clove' },
  { pattern: /^tranches?\b/i, unit: 'slice' },
  { pattern: /^slices?\b/i, unit: 'slice' },
  { pattern: /^tasses?\b/i, unit: 'cup' },
  { pattern: /^cups?\b/i, unit: 'cup' },
  { pattern: /^boites?\b/i, unit: 'can' },
  { pattern: /^cans?\b/i, unit: 'can' },
  { pattern: /^sachets?\b/i, unit: 'pack' },
  { pattern: /^packs?\b/i, unit: 'pack' },
  { pattern: /^pieces?\b/i, unit: 'piece' },
]

const CATEGORY_KEYWORDS: [IngredientCategory, string[]][] = [
  ['herbs_spices', ['sel', 'poivre', 'cumin', 'paprika', 'cannelle', 'muscade', 'curry', 'epice', 'thym', 'romarin', 'basilic', 'persil', 'coriandre', 'menthe', 'origan', 'laurier', 'ciboulette', 'herbe']],
  ['condiments', ['huile', 'vinaigre', 'moutarde', 'ketchup', 'mayonnaise', 'sauce', 'soja', 'miel']],
  ['starches', ['pates', 'riz', 'pain', 'pomme de terre', 'patate', 'quinoa', 'semoule', 'nouille', 'lentille', 'haricot', 'pois chiche']],
  ['baking', ['farine', 'sucre', 'levure', 'bicarbonate', 'maizena', 'vanille', 'cacao', 'chocolat']],
  ['dairy', ['lait', 'beurre', 'creme', 'fromage', 'yaourt', 'mozzarella', 'parmesan']],
  ['meat', ['poulet', 'boeuf', 'porc', 'lard', 'jambon', 'viande', 'steak', 'bacon', 'dinde', 'agneau', 'saucisse']],
  ['fish', ['saumon', 'thon', 'poisson', 'crevette', 'cabillaud']],
  ['produce', ['oignon', 'ail', 'tomate', 'carotte', 'citron', 'poivron', 'courgette', 'champignon', 'echalote', 'salade']],
  ['frozen', ['surgele']],
]

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
}

export function parseRecipeHtml(html: string, sourceLink: string): ParsedRecipe {
  const recipe = findRecipeNode(html)
  if (!recipe) {
    throw new Error(
      'This page does not publish a readable recipe. Try another link, or add it by hand.',
    )
  }

  const name = textValue(recipe.name).trim()
  if (!name) {
    throw new Error('This page has a recipe block, but no title.')
  }

  const prep = durationToMinutes(recipe.prepTime)
  const cook = durationToMinutes(recipe.cookTime)
  const total = durationToMinutes(recipe.totalTime)

  const ingredients = parseIngredientEntries(asArray(recipe.recipeIngredient))

  const instructions = flattenInstructions(recipe.recipeInstructions)

  return {
    name,
    source_link: sourceLink,
    prep_duration_minutes: prep,
    cook_duration_minutes: cook > 0 ? cook : prep > 0 ? 0 : total,
    servings: parseServings(recipe.recipeYield),
    ingredients: ingredients.length > 0 ? ingredients : [],
    instructions,
    image_url: pickImage(recipe.image),
  }
}

export function parsedRecipeToForm(recipe: ParsedRecipe): RecipeFormData {
  return {
    name: recipe.name,
    source_link: recipe.source_link,
    prep_duration_minutes: recipe.prep_duration_minutes,
    cook_duration_minutes: recipe.cook_duration_minutes,
    servings: recipe.servings,
    ingredients:
      recipe.ingredients.length > 0
        ? recipe.ingredients
        : [
            {
              ingredient_name: '',
              ingredient_category: 'other',
              quantity_value: 1,
              quantity_unit: 'g',
              section: '',
            },
          ],
    instructions: recipe.instructions.length > 0 ? recipe.instructions : [''],
  }
}

function findRecipeNode(html: string): Record<string, unknown> | null {
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(html))) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown
      const recipe = walk(parsed).find((node) => hasType(node, 'Recipe'))
      if (recipe) return recipe
    } catch {
      // Ignore broken JSON-LD blocks and keep looking.
    }
  }
  return null
}

function walk(value: unknown, seen = new Set<unknown>()): Record<string, unknown>[] {
  if (!value || typeof value !== 'object' || seen.has(value)) return []
  seen.add(value)
  if (Array.isArray(value)) return value.flatMap((item) => walk(item, seen))

  const record = value as Record<string, unknown>
  return [record, ...Object.values(record).flatMap((child) => walk(child, seen))]
}

function hasType(node: Record<string, unknown>, typeName: string): boolean {
  const type = node['@type']
  if (type === typeName) return true
  return Array.isArray(type) && type.includes(typeName)
}

function asArray(value: unknown): unknown[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

function textValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  return ''
}

function durationToMinutes(value: unknown): number {
  if (typeof value !== 'string') return 0
  const match = value.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?/i)
  if (!match) return 0
  const days = Number(match[1] || 0)
  const hours = Number(match[2] || 0)
  const minutes = Number(match[3] || 0)
  const seconds = Number(match[4] || 0)
  return days * 24 * 60 + hours * 60 + minutes + Math.round(seconds / 60)
}

function parseServings(value: unknown): number {
  const text = asArray(value).map(textValue).find((item) => item.trim().length > 0) ?? ''
  const match = text.match(/(\d+)/)
  const servings = match ? Number(match[1]) : 4
  return servings > 0 ? servings : 4
}

function flattenInstructions(value: unknown): string[] {
  const steps: string[] = []

  const visit = (item: unknown) => {
    if (!item) return
    if (typeof item === 'string') {
      for (const line of item.split(/\n+/)) {
        const trimmed = line.trim()
        if (trimmed) steps.push(trimmed)
      }
      return
    }
    if (Array.isArray(item)) {
      item.forEach(visit)
      return
    }
    if (typeof item === 'object') {
      const record = item as Record<string, unknown>
      if (record.itemListElement) {
        visit(record.itemListElement)
        return
      }
      if (typeof record.text === 'string') visit(record.text)
    }
  }

  visit(value)
  return steps
}

function pickImage(value: unknown): string | null {
  const urls: string[] = []
  for (const item of asArray(value)) {
    if (typeof item === 'string') urls.push(item)
    else if (item && typeof item === 'object' && typeof (item as { url?: unknown }).url === 'string') {
      urls.push((item as { url: string }).url)
    }
  }
  const usable = urls.filter((url) => /^https?:\/\//i.test(url))
  return usable.find((url) => /\.jpe?g(\?|$)/i.test(url)) ?? usable[0] ?? null
}

export function parseIngredientLine(line: string): RecipeIngredientInput {
  const original = line.trim()
  const folded = fold(original)
  const quantity = readQuantity(folded)
  let index = quantity.consumed
  let value = quantity.value
  let unit = 'piece'

  if (quantity.found) {
    while (folded[index] === ' ') index += 1
    const matched = matchUnit(folded.slice(index))
    if (matched) {
      unit = matched.unit
      if (matched.scale) value = Math.round(value * matched.scale * 100) / 100
      index += matched.length
    }
  } else {
    value = 1
  }

  while (folded[index] === ' ') index += 1
  const leadIn = folded.slice(index).match(/^(?:de\s+|d['’]\s*|of\s+)/i)
  if (leadIn) index += leadIn[0].length

  const name = (folded.length === original.length ? original.slice(index) : folded.slice(index)).trim()

  return {
    ingredient_name: name || original,
    ingredient_category: guessCategory(fold(name || original)),
    quantity_value: value,
    quantity_unit: unit,
    section: '',
  }
}

function parseIngredientEntries(values: unknown[]): RecipeIngredientInput[] {
  let section = ''
  const ingredients: RecipeIngredientInput[] = []

  for (const value of values) {
    const line = ingredientText(value)
    if (!line) continue
    const header = sectionTitleFromLine(line)
    if (header) {
      section = header
      continue
    }
    const item = parseIngredientLine(line)
    if (!item.ingredient_name) continue
    ingredients.push({ ...item, section })
  }

  return ingredients
}

function ingredientText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.text === 'string') return record.text.trim()
    if (typeof record.name === 'string') return record.name.trim()
  }
  return ''
}

function sectionTitleFromLine(line: string): string | null {
  const trimmed = line.trim()
  const folded = fold(trimmed)
  if (readQuantity(folded).found) return null
  const isHeader = /:\s*$/.test(trimmed) || /^pour\s+(?:la|le|les|l['’])\s+/i.test(trimmed)
  if (!isHeader) return null

  const title = trimmed
    .replace(/:\s*$/, '')
    .replace(/^pour\s+(?:la|le|les|l['’])\s+/i, '')
    .trim()
  if (!title) return null
  return title.charAt(0).toUpperCase() + title.slice(1)
}

function readQuantity(value: string): { value: number; consumed: number; found: boolean } {
  const fraction = value.match(/^(\d+)\s*\/\s*(\d+)/)
  if (fraction) {
    const denominator = Number(fraction[2])
    return {
      value: denominator === 0 ? 0 : Number(fraction[1]) / denominator,
      consumed: fraction[0].length,
      found: true,
    }
  }

  const decimal = value.match(/^\d+(?:[.,]\d+)?/)
  if (decimal) {
    return {
      value: Number(decimal[0].replace(',', '.')),
      consumed: decimal[0].length,
      found: true,
    }
  }

  const glyph = UNICODE_FRACTIONS[value[0]]
  if (glyph) return { value: Math.round(glyph * 100) / 100, consumed: 1, found: true }

  return { value: 1, consumed: 0, found: false }
}

function matchUnit(value: string): { unit: string; length: number; scale?: number } | null {
  for (const rule of UNIT_RULES) {
    const match = value.match(rule.pattern)
    if (match) return { unit: rule.unit, length: match[0].length, scale: rule.scale }
  }
  return null
}

function guessCategory(name: string): IngredientCategory {
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => new RegExp(`(^|[^a-z])${keyword}([^a-z]|$)`).test(name))) {
      return category
    }
  }
  return 'other'
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}
