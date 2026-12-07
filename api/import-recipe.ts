import { loadRecipeFromUrl } from '../src/lib/import/loadRecipeFromUrl'

type ApiRequest = {
  method?: string
  body?: { url?: string } | string
}

type ApiResponse = {
  status: (code: number) => ApiResponse
  json: (body: unknown) => void
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  try {
    const body = typeof req.body === 'string' ? (JSON.parse(req.body) as { url?: string }) : req.body
    const recipe = await loadRecipeFromUrl(body?.url ?? '')
    res.status(200).json(recipe)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not import this recipe.'
    res.status(400).json({ error: message })
  }
}
