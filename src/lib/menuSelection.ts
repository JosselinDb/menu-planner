import { INGREDIENT_CATEGORIES, type IngredientCategory } from './types'

export type MenuStrategy = 'random' | 'least_cooked' | 'weighted'

export interface MenuCandidate {
  id: string
  times_cooked: number
  rating: number | null
  /** Distinct ingredient ids in each category. Shared ids count once for the whole menu. */
  ingredientCategories?: Partial<Record<IngredientCategory, readonly string[]>>
}

export const UNRATED_SCORE = 2.5
const WEIGHTED_STARTS = 16

export type CategoryWeights = Record<IngredientCategory, number>

export interface MenuWeights {
  cooked: number
  rating: number
  categories: CategoryWeights
}

export function emptyCategoryWeights(): CategoryWeights {
  return Object.fromEntries(INGREDIENT_CATEGORIES.map((category) => [category, 0])) as CategoryWeights
}

export const DEFAULT_MENU_WEIGHTS: MenuWeights = {
  cooked: -1,
  rating: 1,
  categories: emptyCategoryWeights(),
}

export function recipeScore(recipe: MenuCandidate, weights: MenuWeights): number {
  const rating = recipe.rating ?? UNRATED_SCORE
  return weights.cooked * recipe.times_cooked + weights.rating * rating
}

export function matchesRatingFilter(
  recipe: MenuCandidate,
  minRating: number,
  maxRating: number,
  includeUnrated = true,
): boolean {
  if (recipe.rating == null) return includeUnrated
  return recipe.rating >= minRating && recipe.rating <= maxRating
}

export function selectRecipes<T extends MenuCandidate>(
  recipes: T[],
  count: number,
  strategy: MenuStrategy,
  weights: MenuWeights = DEFAULT_MENU_WEIGHTS,
  random: () => number = Math.random,
): T[] {
  const target = Math.min(recipes.length, Math.max(0, Math.floor(count)))
  if (target === 0) return []

  if (strategy === 'random') {
    const pool = [...recipes]
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1))
      ;[pool[index], pool[swap]] = [pool[swap], pool[index]]
    }
    return pool.slice(0, target)
  }

  if (strategy === 'least_cooked') {
    const ranked = recipes.map((recipe) => ({
      recipe,
      score: -recipe.times_cooked,
      tie: random(),
    }))
    ranked.sort((a, b) => b.score - a.score || a.tie - b.tie)
    return ranked.slice(0, target).map((item) => item.recipe)
  }

  return selectWeightedMenu(recipes, target, weights, random)
}

export function menuScore<T extends MenuCandidate>(recipes: readonly T[], weights: MenuWeights): number {
  const seen = emptyIngredientSets()
  let score = 0
  for (const recipe of recipes) {
    score += marginalScore(recipe, seen, weights)
    rememberIngredients(recipe, seen)
  }
  return score
}

function selectWeightedMenu<T extends MenuCandidate>(
  recipes: T[],
  target: number,
  weights: MenuWeights,
  random: () => number,
): T[] {
  if (target >= recipes.length) return [...recipes]

  const startCount = Math.min(recipes.length, WEIGHTED_STARTS)
  const starts = recipes.map((_, index) => index)
  for (let index = starts.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[starts[index], starts[swap]] = [starts[swap], starts[index]]
  }

  const runs = starts.slice(0, startCount).map((start) => {
    const menu = buildGreedyMenu(recipes, target, weights, start, random)
    return { menu, score: menuScore(menu, weights) }
  })

  let best = Number.NEGATIVE_INFINITY
  let worst = Number.POSITIVE_INFINITY
  for (const run of runs) {
    if (run.score > best) best = run.score
    if (run.score < worst) worst = run.score
  }
  const cutoff = best - (best - worst) * 0.25
  const pool = runs.filter((run) => run.score >= cutoff - 1e-9)
  return pool[Math.floor(random() * pool.length)].menu
}

function buildGreedyMenu<T extends MenuCandidate>(
  recipes: T[],
  target: number,
  weights: MenuWeights,
  firstIndex: number,
  random: () => number,
): T[] {
  const selected: T[] = []
  const used = new Set<number>()
  const seen = emptyIngredientSets()

  const add = (index: number) => {
    used.add(index)
    selected.push(recipes[index])
    rememberIngredients(recipes[index], seen)
  }

  add(firstIndex)
  while (selected.length < target) {
    let best = Number.NEGATIVE_INFINITY
    let options: number[] = []
    for (let index = 0; index < recipes.length; index += 1) {
      if (used.has(index)) continue
      const delta = marginalScore(recipes[index], seen, weights)
      if (delta > best + 1e-9) {
        best = delta
        options = [index]
      } else if (delta >= best - 1e-9) {
        options.push(index)
      }
    }
    if (!options.length) break
    add(options[Math.floor(random() * options.length)])
  }

  return selected
}

function marginalScore(
  recipe: MenuCandidate,
  seen: Map<IngredientCategory, Set<string>>,
  weights: MenuWeights,
): number {
  let delta = recipeScore(recipe, weights)
  const groups = recipe.ingredientCategories
  if (!groups) return delta

  for (const category of INGREDIENT_CATEGORIES) {
    const weight = weights.categories[category] ?? 0
    const ids = groups[category]
    if (!weight || !ids?.length) continue
    const have = seen.get(category)
    let fresh = 0
    for (const id of ids) {
      if (!have?.has(id)) fresh += 1
    }
    delta += weight * fresh
  }
  return delta
}

function rememberIngredients(recipe: MenuCandidate, seen: Map<IngredientCategory, Set<string>>) {
  const groups = recipe.ingredientCategories
  if (!groups) return
  for (const category of INGREDIENT_CATEGORIES) {
    const ids = groups[category]
    if (!ids?.length) continue
    const have = seen.get(category)
    if (!have) continue
    for (const id of ids) have.add(id)
  }
}

function emptyIngredientSets(): Map<IngredientCategory, Set<string>> {
  return new Map(INGREDIENT_CATEGORIES.map((category) => [category, new Set<string>()]))
}
