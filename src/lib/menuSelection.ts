export type MenuStrategy = 'random' | 'least_cooked' | 'weighted'

export interface MenuCandidate {
  id: string
  times_cooked: number
  rating: number | null
}

export const UNRATED_SCORE = 2.5

export interface MenuWeights {
  cooked: number
  rating: number
}

export const DEFAULT_MENU_WEIGHTS: MenuWeights = { cooked: 1, rating: 1 }

export function recipeScore(recipe: MenuCandidate, weights: MenuWeights): number {
  const rating = recipe.rating ?? UNRATED_SCORE
  return -weights.cooked * recipe.times_cooked + weights.rating * rating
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

  const ranked = recipes.map((recipe) => ({
    recipe,
    score: strategy === 'least_cooked' ? -recipe.times_cooked : recipeScore(recipe, weights),
    tie: random(),
  }))
  ranked.sort((a, b) => b.score - a.score || a.tie - b.tie)
  return ranked.slice(0, target).map((item) => item.recipe)
}
