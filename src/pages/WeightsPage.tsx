import { useEffect, useState } from 'react'
import { Layout, Button, LoadingState, ErrorState, SetupBanner } from '../components/Layout'
import { fetchMenuWeights, saveMenuWeights } from '../lib/api/menu'
import { isSupabaseConfigured } from '../lib/supabase'
import { UNRATED_SCORE } from '../lib/menuSelection'

export function WeightsPage() {
  const [cooked, setCooked] = useState('1')
  const [rating, setRating] = useState('1')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    fetchMenuWeights()
      .then((weights) => {
        setCooked(String(weights.cooked))
        setRating(String(weights.rating))
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load weights'))
      .finally(() => setLoading(false))
  }, [])

  async function handleSave(event: React.FormEvent) {
    event.preventDefault()
    const cookedWeight = Number(cooked)
    const ratingWeight = Number(rating)
    if (!Number.isFinite(cookedWeight) || !Number.isFinite(ratingWeight)) {
      setError('Both weights need to be numbers.')
      return
    }

    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      await saveMenuWeights({ cooked: cookedWeight, rating: ratingWeight })
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save weights')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Layout title="Weights">
      {!isSupabaseConfigured && <SetupBanner />}
      {loading && <LoadingState />}
      {error && <ErrorState message={error} />}
      {!loading && (
        <form className="card weights-form" onSubmit={(event) => void handleSave(event)}>
          <p className="muted">
            The weighted menu picks the recipes with the highest score. Score = −a × times cooked + b ×
            rating. A recipe with no stars counts as {UNRATED_SCORE}.
          </p>
          <label className="field">
            a — times cooked
            <input
              type="number"
              step="any"
              value={cooked}
              onChange={(event) => {
                setCooked(event.target.value)
                setSaved(false)
              }}
            />
          </label>
          <label className="field">
            b — rating
            <input
              type="number"
              step="any"
              value={rating}
              onChange={(event) => {
                setRating(event.target.value)
                setSaved(false)
              }}
            />
          </label>
          <div className="form-actions">
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save weights'}
            </Button>
            {saved && <p className="menu-notice">Saved.</p>}
          </div>
        </form>
      )}
    </Layout>
  )
}
