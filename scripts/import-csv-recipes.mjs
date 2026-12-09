/**
 * Import CookManager CSV recipes into Menu Planner.
 *
 * node scripts/import-csv-recipes.mjs
 * node scripts/import-csv-recipes.mjs --dry-run
 * node scripts/import-csv-recipes.mjs --unrate
 * node scripts/import-csv-recipes.mjs --data <folder> --images <folder>
 *
 * Skips a recipe when its name already exists. Ingredient names are stored
 * in lowercase. The preference column is ignored, so imported recipes are unrated.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const DEFAULT_DATA = 'C:/Users/duboi/Documents/Developpement/AppDev/CookManager/data'
const DEFAULT_IMAGES = 'C:/Users/duboi/Documents/Developpement/AppDev/CookManager/images'

const CATEGORY_MAP = {
  vegetables: 'produce',
  fruits: 'produce',
  herbs: 'herbs_spices',
  condiments: 'condiments',
  dairy: 'dairy',
  meat: 'meat',
  seafood: 'fish',
  baking: 'baking',
  cereals: 'starches',
  legumes: 'starches',
  frozen: 'frozen',
  seeds: 'other',
  miscellaneous: 'other',
  prepared: 'other',
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const dataDir = argValue('--data') ?? DEFAULT_DATA
const imagesDir = argValue('--images') ?? path.resolve(dataDir, '../images')

loadEnv(path.resolve('C:/Users/duboi/menu-planner/.env'))
const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY
if (!supabaseUrl || !supabaseKey) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

const recipes = readCsv(path.join(dataDir, 'recipes.csv'))
const ingredients = readCsv(path.join(dataDir, 'ingredients.csv'))
const recipeIngredients = readCsv(path.join(dataDir, 'recipes_ingredients.csv'))
const recipeInstructions = readCsv(path.join(dataDir, 'recipes_instructions.csv'))

const ingredientByOldId = new Map(ingredients.map((row) => [row.id, row]))
const linesByRecipe = groupBy(recipeIngredients, 'recipe_id')
const stepsByRecipe = groupBy(recipeInstructions, 'recipe_id')

if (args.includes('--unrate')) {
  const csvNames = new Set(recipes.map((recipe) => nameKey(recipe.name)).filter(Boolean))
  const { data: rated, error: ratedError } = await supabase.from('recipes').select('id, name').not('rating', 'is', null)
  if (ratedError) throw ratedError
  const ids = (rated ?? []).filter((recipe) => csvNames.has(nameKey(recipe.name))).map((recipe) => recipe.id)
  if (ids.length) {
    const { error } = await supabase.from('recipes').update({ rating: null }).in('id', ids)
    if (error) throw error
  }
  console.log(`Cleared the rating on ${ids.length} recipes from the CSV.`)
  process.exit(0)
}

const { data: existingRecipes, error: existingError } = await supabase.from('recipes').select('name')
if (existingError) throw existingError
const existingNames = new Set((existingRecipes ?? []).map((recipe) => nameKey(recipe.name)))

const { data: existingIngredients, error: ingredientError } = await supabase.from('ingredients').select('id, name')
if (ingredientError) throw ingredientError
const ingredientIds = new Map((existingIngredients ?? []).map((row) => [nameKey(row.name), row.id]))

let imported = 0
let skipped = 0
let missingImages = 0
const failures = []

for (const recipe of recipes) {
  const name = recipe.name.trim()
  if (!name) continue
  if (existingNames.has(nameKey(name))) {
    skipped += 1
    continue
  }

  const lines = (linesByRecipe.get(recipe.id) ?? []).map((line, index) => ({ ...line, sort: index }))
  const steps = (stepsByRecipe.get(recipe.id) ?? [])
    .map((step) => ({
      number: Number(step.numero) || 0,
      text: step.instruction.trim(),
    }))
    .filter((step) => step.text)
    .sort((a, b) => a.number - b.number)

  if (dryRun) {
    const image = findImage(imagesDir, recipe.image_path)
    if (!image) missingImages += 1
    imported += 1
    existingNames.add(nameKey(name))
    continue
  }

  const { data: created, error: createError } = await supabase
    .from('recipes')
    .insert({
      name,
      source_link: recipe.source.trim() || null,
      prep_duration_minutes: nonNegativeInt(recipe.preparation_time),
      cook_duration_minutes: nonNegativeInt(recipe.cooking_time),
      servings: Math.max(1, nonNegativeInt(recipe.n_persons) || 1),
      rating: null,
      times_cooked: 0,
    })
    .select('id')
    .single()

  if (createError) {
    failures.push(`${name}: ${createError.message}`)
    continue
  }

  try {
    const ingredientRows = []
    for (const line of lines) {
      const source = ingredientByOldId.get(line.ingredient_id)
      if (!source?.name?.trim()) {
        failures.push(`${name}: unknown ingredient id ${line.ingredient_id}`)
        continue
      }
      const ingredientId = await ensureIngredient(source.name, source.category)
      const quantity = normalizeQuantity(line.quantity_value, line.quantity_unit)
      ingredientRows.push({
        recipe_id: created.id,
        ingredient_id: ingredientId,
        quantity_value: quantity.value,
        quantity_unit: quantity.unit,
        sort_order: line.sort,
        section: '',
      })
    }
    if (ingredientRows.length) {
      const { error } = await supabase.from('recipe_ingredients').insert(ingredientRows)
      if (error) throw error
    }

    const instructionRows = steps.map((step, index) => ({
      recipe_id: created.id,
      step_number: index + 1,
      instruction_text: step.text,
    }))
    if (instructionRows.length) {
      const { error } = await supabase.from('recipe_instructions').insert(instructionRows)
      if (error) throw error
    }

    const image = findImage(imagesDir, recipe.image_path)
    if (!image) {
      missingImages += 1
    } else {
      const uploaded = await uploadImage(created.id, image)
      if (!uploaded) missingImages += 1
    }

    imported += 1
    existingNames.add(nameKey(name))
    if (imported % 10 === 0) console.log(`Imported ${imported}…`)
  } catch (error) {
    await supabase.from('recipes').delete().eq('id', created.id)
    failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

console.log(
  `${dryRun ? 'Dry run' : 'Done'}: ${imported} imported, ${skipped} skipped (same name), ${missingImages} without an image.`,
)
if (failures.length) {
  console.log(`${failures.length} problems:`)
  for (const failure of failures) console.log(`- ${failure}`)
  process.exitCode = 1
}

function argValue(flag) {
  const index = args.indexOf(flag)
  return index === -1 ? undefined : args[index + 1]
}

function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)\s*$/)
    if (!match) continue
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, '')
  }
}

function readCsv(file) {
  const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  const headers = rows[0].map((header, index) => header.trim() || (index === 0 ? 'index' : `column_${index}`))
  return rows.slice(1).map((row) => {
    const record = {}
    headers.forEach((header, index) => {
      record[header] = row[index] ?? ''
    })
    return record
  })
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        cell += char
      }
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (char !== '\r') cell += char
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''))
}

function groupBy(rows, key) {
  const groups = new Map()
  for (const row of rows) {
    const id = row[key]
    const list = groups.get(id) ?? []
    list.push(row)
    groups.set(id, list)
  }
  return groups
}

function nameKey(name) {
  return name.trim().toLocaleLowerCase('fr').replace(/\s+/g, ' ')
}

function nonNegativeInt(value) {
  const number = Math.round(Number(value))
  return Number.isFinite(number) && number > 0 ? number : 0
}

function normalizeQuantity(value, unit) {
  const amount = Number(String(value).replace(',', '.'))
  const quantity = Number.isFinite(amount) ? amount : 1
  const raw = unit.trim().toLocaleLowerCase('fr')
  if (raw === 'u' || raw === 'unite' || raw === 'unité') return { value: quantity, unit: 'piece' }
  if (raw === 'cl') return { value: quantity * 10, unit: 'ml' }
  if (raw === 'cas' || raw === 'c.à.s' || raw === 'cs') return { value: quantity, unit: 'tbsp' }
  if (raw === 'cac' || raw === 'c.à.c' || raw === 'cc') return { value: quantity, unit: 'tsp' }
  if (raw === 'l') return { value: quantity, unit: 'L' }
  return { value: quantity, unit: raw || 'piece' }
}

async function ensureIngredient(name, category) {
  const stored = name.trim().toLocaleLowerCase('fr')
  const key = nameKey(stored)
  const cached = ingredientIds.get(key)
  if (cached) return cached

  const mapped = CATEGORY_MAP[category.trim().toLocaleLowerCase('fr')] ?? 'other'
  const { data, error } = await supabase
    .from('ingredients')
    .insert({ name: stored, category: mapped })
    .select('id')
    .single()

  if (error) {
    const { data: found, error: findError } = await supabase
      .from('ingredients')
      .select('id, name')
      .ilike('name', stored)
      .limit(10)
    if (findError) throw findError
    const match = (found ?? []).find((row) => nameKey(row.name) === key)
    if (!match) throw error
    ingredientIds.set(key, match.id)
    return match.id
  }

  ingredientIds.set(key, data.id)
  return data.id
}

function findImage(folder, imagePath) {
  const base = path.basename(imagePath.trim())
  if (!base) return null
  const candidates = [base]
  const stem = base.replace(/\.[^.]+$/, '')
  for (const extension of ['.jpg', '.jpeg', '.png']) candidates.push(`${stem}${extension}`)
  for (const candidate of candidates) {
    const full = path.join(folder, candidate)
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return full
  }
  return null
}

async function uploadImage(recipeId, file) {
  const extension = path.extname(file).toLowerCase()
  const isPng = extension === '.png'
  const storagePath = `${recipeId}/cover.${isPng ? 'png' : 'jpg'}`
  const bytes = fs.readFileSync(file)
  const { error } = await supabase.storage.from('recipe-images').upload(storagePath, bytes, {
    upsert: true,
    contentType: isPng ? 'image/png' : 'image/jpeg',
  })
  if (error) {
    console.warn(`Image skipped for ${recipeId}: ${error.message}`)
    return false
  }
  const { data } = supabase.storage.from('recipe-images').getPublicUrl(storagePath)
  const { error: updateError } = await supabase
    .from('recipes')
    .update({ image_url: data.publicUrl })
    .eq('id', recipeId)
  if (updateError) throw updateError
  return true
}
