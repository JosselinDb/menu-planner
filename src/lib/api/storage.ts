import { supabase } from '../supabase'

export const RECIPE_IMAGES_BUCKET = 'recipe-images'
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
export const MAX_IMAGE_EDGE_PX = 500
export const JPEG_QUALITY = 0.82
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Please choose a JPEG, PNG, WebP, or GIF image.'
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'Image must be 5 MB or smaller.'
  }
  return null
}

export function getRecipeImagePath(recipeId: string): string {
  return `${recipeId}/cover.jpg`
}

export function getStoragePathFromUrl(imageUrl: string): string | null {
  const withoutQuery = imageUrl.split('?')[0]
  const marker = `/storage/v1/object/public/${RECIPE_IMAGES_BUCKET}/`
  const index = withoutQuery.indexOf(marker)
  if (index === -1) return null
  return decodeURIComponent(withoutQuery.slice(index + marker.length))
}

/** Fit inside 500×500 and re-encode as JPEG before upload. */
export async function compressImageToJpeg(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_IMAGE_EDGE_PX / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('Could not process this image.')
  }

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Could not compress this image.'))),
      'image/jpeg',
      JPEG_QUALITY,
    )
  })

  return new File([blob], 'cover.jpg', { type: 'image/jpeg' })
}

export async function uploadRecipeImage(recipeId: string, file: File): Promise<string> {
  const validationError = validateImageFile(file)
  if (validationError) throw new Error(validationError)

  const jpeg = await compressImageToJpeg(file)
  const path = getRecipeImagePath(recipeId)
  const { error } = await supabase.storage.from(RECIPE_IMAGES_BUCKET).upload(path, jpeg, {
    upsert: true,
    contentType: 'image/jpeg',
  })

  if (error) throw error

  const { data } = supabase.storage.from(RECIPE_IMAGES_BUCKET).getPublicUrl(path)
  return `${data.publicUrl}?v=${Date.now()}`
}

export async function deleteRecipeImageByUrl(imageUrl: string): Promise<void> {
  const path = getStoragePathFromUrl(imageUrl)
  if (!path) return

  const { error } = await supabase.storage.from(RECIPE_IMAGES_BUCKET).remove([path])
  if (error) throw error
}
