import { parseRecipeHtml, type ParsedRecipe } from './parseRecipeHtml'

const MAX_HTML_BYTES = 2_000_000
const MAX_IMAGE_BYTES = 1_500_000

export interface ImportedRecipe extends ParsedRecipe {
  image_base64: string | null
  image_content_type: string | null
}

export async function loadRecipeFromUrl(rawUrl: string): Promise<ImportedRecipe> {
  const page = await fetchPublic(rawUrl, 'text/html,application/xhtml+xml')
  if (!page.ok) {
    throw new Error(`The page responded with ${page.status}. Try another link.`)
  }

  const htmlBytes = new Uint8Array(await page.arrayBuffer())
  if (htmlBytes.byteLength > MAX_HTML_BYTES) {
    throw new Error('That page is too large to import.')
  }

  const html = new TextDecoder().decode(htmlBytes)
  const parsed = parseRecipeHtml(html, page.url)
  const image = parsed.image_url ? await fetchImage(parsed.image_url) : null

  return {
    ...parsed,
    image_base64: image?.base64 ?? null,
    image_content_type: image?.contentType ?? null,
  }
}

async function fetchImage(url: string): Promise<{ base64: string; contentType: string } | null> {
  try {
    const response = await fetchPublic(url, 'image/*')
    if (!response.ok) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null

    const headerType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    const contentType = normalizeImageType(headerType, url)
    if (!contentType) return null

    return { base64: bytesToBase64(bytes), contentType }
  } catch {
    return null
  }
}

function normalizeImageType(headerType: string | undefined, url: string): string | null {
  if (headerType === 'image/jpg') return 'image/jpeg'
  if (headerType && ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(headerType)) {
    return headerType
  }
  if (/\.png(\?|$)/i.test(url)) return 'image/png'
  if (/\.webp(\?|$)/i.test(url)) return 'image/webp'
  if (/\.gif(\?|$)/i.test(url)) return 'image/gif'
  if (/\.jpe?g(\?|$)/i.test(url)) return 'image/jpeg'
  return null
}

async function fetchPublic(rawUrl: string, accept: string): Promise<Response> {
  let current = assertPublicHttpUrl(rawUrl)

  for (let hop = 0; hop < 5; hop += 1) {
    const response = await fetch(current, {
      redirect: 'manual',
      headers: {
        Accept: accept,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(12000),
    })

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new Error('The page redirected without a destination.')
      current = assertPublicHttpUrl(new URL(location, current).toString())
      continue
    }

    return response
  }

  throw new Error('That link redirected too many times.')
}

function assertPublicHttpUrl(rawUrl: string): URL {
  if (!rawUrl || rawUrl.length > 2000) throw new Error('Enter a recipe link.')

  let url: URL
  try {
    url = new URL(rawUrl.trim())
  } catch {
    throw new Error('Enter a valid recipe link.')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Only http and https links can be imported.')
  }
  if (url.username || url.password) throw new Error('That link cannot be imported.')

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    isPrivateIp(host)
  ) {
    throw new Error('That link cannot be imported.')
  }

  return url
}

function isPrivateIp(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!match) return false
  const parts = match.slice(1).map(Number)
  if (parts.some((part) => part > 255)) return true
  const [a, b] = parts
  if (a === 10 || a === 127 || a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  return false
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}
