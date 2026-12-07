import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Layout, Button, LoadingState, ErrorState, SetupBanner } from '../components/Layout'
import { createRecipe, fetchRecipe, recipeToFormData, updateRecipe } from '../lib/api/recipes'
import { validateImageFile } from '../lib/api/storage'
import { parsedRecipeToForm, type ParsedRecipe } from '../lib/import/parseRecipeHtml'
import { isSupabaseConfigured } from '../lib/supabase'
import { RecipeImage } from '../components/RecipeImage'
import { IngredientEditor } from '../components/IngredientEditor'
import { InstructionEditor } from '../components/InstructionEditor'
import {
  type RecipeFormData,
} from '../lib/types'

const emptyIngredient = (section = ''): RecipeFormData['ingredients'][0] => ({
  ingredient_name: '',
  ingredient_category: 'other',
  quantity_value: 1,
  quantity_unit: 'g',
  section,
})

const defaultForm = (): RecipeFormData => ({
  name: '',
  source_link: '',
  prep_duration_minutes: 15,
  cook_duration_minutes: 30,
  servings: 4,
  ingredients: [emptyIngredient()],
  instructions: [''],
})

export function RecipeFormPage() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const [form, setForm] = useState<RecipeFormData>(defaultForm())
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [importUrl, setImportUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id || !isSupabaseConfigured) {
      setLoading(false)
      return
    }

    fetchRecipe(id)
      .then((recipe) => {
        setForm(recipeToFormData(recipe))
        setExistingImageUrl(recipe.image_url)
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null)
      return
    }

    const objectUrl = URL.createObjectURL(imageFile)
    setImagePreview(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [imageFile])

  function handleImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    const validationError = validateImageFile(file)
    if (validationError) {
      setError(validationError)
      event.target.value = ''
      return
    }

    setError(null)
    setImageFile(file)
    setRemoveImage(false)
  }

  function handleRemoveImage() {
    setImageFile(null)
    setRemoveImage(true)
  }

  async function handleImport() {
    if (!importUrl.trim()) return

    setImporting(true)
    setError(null)

    try {
      const response = await fetch('/api/import-recipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim() }),
      })
      const payload = (await response.json()) as ParsedRecipe & {
        error?: string
        image_base64?: string | null
        image_content_type?: string | null
      }
      if (!response.ok) throw new Error(payload.error || 'Could not import this recipe.')

      setForm(parsedRecipeToForm(payload))
      if (payload.image_base64 && payload.image_content_type) {
        setImageFile(base64ToImageFile(payload.image_base64, payload.image_content_type))
        setRemoveImage(false)
        setExistingImageUrl(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import this recipe.')
    } finally {
      setImporting(false)
    }
  }

  const displayedImageUrl = removeImage ? null : (imagePreview ?? existingImageUrl)

  function updateField<K extends keyof RecipeFormData>(key: K, value: RecipeFormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!form.name.trim()) {
      setError('Recipe name is required.')
      return
    }

    setSaving(true)
    setError(null)

    try {
      const imageInput = {
        file: imageFile,
        remove: removeImage,
        currentUrl: existingImageUrl,
      }

      if (isEdit && id) {
        await updateRecipe(id, form, imageInput)
        navigate(`/recipes/${id}`)
      } else {
        const newId = await createRecipe(form, imageInput)
        navigate(`/recipes/${newId}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save recipe')
      setSaving(false)
    }
  }

  return (
    <Layout title={isEdit ? 'Edit recipe' : 'Add recipe'}>
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}

      {!loading && (
        <form className="recipe-form" onSubmit={handleSubmit}>
          <Link to={isEdit && id ? `/recipes/${id}` : '/'} className="back-link">
            ← Cancel
          </Link>

          {!isEdit && (
            <section className="card">
              <h2>Import from a link</h2>
              <p className="muted import-hint">
                Paste a recipe page, for example from Marmiton. The form fills in so you can edit it
                before saving. The page needs to publish its recipe in a standard format.
              </p>
              <div className="import-row">
                <input
                  type="url"
                  value={importUrl}
                  onChange={(event) => setImportUrl(event.target.value)}
                  placeholder="https://www.marmiton.org/recettes/..."
                  aria-label="Recipe link"
                />
                <Button type="button" variant="secondary" onClick={() => void handleImport()} disabled={importing}>
                  {importing ? 'Importing…' : 'Import'}
                </Button>
              </div>
            </section>
          )}

          <section className="card">
            <h2>Photo</h2>
            <div className="image-upload">
              <RecipeImage
                src={displayedImageUrl}
                alt={form.name || 'Recipe preview'}
                variant="form"
              />
              <div className="image-upload-actions">
                <label className="btn btn-secondary image-upload-label">
                  {displayedImageUrl ? 'Change photo' : 'Upload photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleImageChange}
                    hidden
                  />
                </label>
                {displayedImageUrl && (
                  <Button type="button" variant="ghost" onClick={handleRemoveImage}>
                    Remove photo
                  </Button>
                )}
                <p className="muted image-upload-hint">
                  JPEG, PNG, WebP or GIF · resized to 500×500 JPEG on save
                </p>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>Basics</h2>
            <div className="form-grid">
              <label className="field span-2">
                Name
                <input
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="Chicken stir-fry"
                  required
                />
              </label>
              <label className="field span-2">
                Source link
                <input
                  type="url"
                  value={form.source_link}
                  onChange={(e) => updateField('source_link', e.target.value)}
                  placeholder="https://..."
                />
              </label>
              <label className="field">
                Prep (min)
                <input
                  type="number"
                  min={0}
                  value={form.prep_duration_minutes}
                  onChange={(e) =>
                    updateField('prep_duration_minutes', Number(e.target.value) || 0)
                  }
                />
              </label>
              <label className="field">
                Cook (min)
                <input
                  type="number"
                  min={0}
                  value={form.cook_duration_minutes}
                  onChange={(e) =>
                    updateField('cook_duration_minutes', Number(e.target.value) || 0)
                  }
                />
              </label>
              <label className="field">
                Servings
                <input
                  type="number"
                  min={1}
                  value={form.servings}
                  onChange={(e) => updateField('servings', Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
            </div>
          </section>

          <section className="card">
            <IngredientEditor
              ingredients={form.ingredients}
              onChange={(ingredients) => updateField('ingredients', ingredients)}
            />
          </section>

          <section className="card">
            <div className="section-header">
              <h2>Instructions</h2>
              <Button
                type="button"
                variant="secondary"
                onClick={() => updateField('instructions', [...form.instructions, ''])}
              >
                + Add step
              </Button>
            </div>

            <InstructionEditor
              steps={form.instructions}
              onChange={(instructions) => updateField('instructions', instructions)}
            />
          </section>

          <div className="form-actions">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create recipe'}
            </Button>
          </div>
        </form>
      )}
    </Layout>
  )
}

function base64ToImageFile(base64: string, contentType: string): File {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  const extension = contentType.split('/')[1] || 'jpg'
  return new File([bytes], `imported.${extension}`, { type: contentType })
}
