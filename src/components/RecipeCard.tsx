import { Link } from 'react-router-dom'
import { RecipeImage } from './RecipeImage'
import type { Recipe } from '../lib/types'
import { formatDuration } from '../lib/types'

export function RecipeCard({
  recipe,
  variant = 'tile',
}: {
  recipe: Recipe
  variant?: 'tile' | 'row'
}) {
  if (variant === 'row') {
    return (
      <Link to={`/recipes/${recipe.id}`} className="recipe-card recipe-card-row">
        <RecipeImage src={recipe.image_url} alt="" variant="thumb" />
        <div className="recipe-card-body">
          <h2 className="recipe-card-title">{recipe.name}</h2>
          <p className="recipe-card-meta">
            {formatDuration(recipe.prep_duration_minutes, recipe.cook_duration_minutes)}
          </p>
          <p className="recipe-card-meta">{recipe.servings} servings</p>
        </div>
        <span className="recipe-card-arrow" aria-hidden>
          →
        </span>
      </Link>
    )
  }

  return (
    <Link to={`/recipes/${recipe.id}`} className="recipe-card recipe-card-tile">
      <span className="recipe-card-media">
        <RecipeImage src={recipe.image_url} alt="" variant="tile" />
        {recipe.rating != null && (
          <span className="recipe-card-rating" aria-label={`${recipe.rating} out of 5`}>
            {'★'.repeat(recipe.rating)}
          </span>
        )}
      </span>
      <h2 className="recipe-card-tile-title" title={recipe.name}>
        <span>{recipe.name}</span>
      </h2>
    </Link>
  )
}
