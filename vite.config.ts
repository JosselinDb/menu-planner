import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function importRecipeDevApi() {
  return {
    name: 'import-recipe-dev-api',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/api/import-recipe', async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Method not allowed' }))
          return
        }

        try {
          const raw = await readBody(req)
          const body = raw ? (JSON.parse(raw) as { url?: string }) : {}
          const mod = await server.ssrLoadModule('/src/lib/import/loadRecipeFromUrl.ts')
          const recipe = await mod.loadRecipeFromUrl(body.url ?? '')
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(recipe))
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not import this recipe.'
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: message }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), importRecipeDevApi()],
})
