import { useEffect, useState } from 'react'
import { z } from 'zod'

const path = z.string().regex(/^\/[a-zA-Z0-9]+\.(jpg|png)$/)
export const catalogTitle = z.object({
  kind: z.enum(['movie', 'series']),
  tmdbId: z.int().positive(),
  title: z.string().trim().min(1),
  overview: z
    .string()
    .trim()
    .nullable()
    .transform((text) => text || null),
  posterPath: path.nullable(),
})
export type CatalogTitle = z.infer<typeof catalogTitle>

const title = catalogTitle.extend({
  logoPath: path.nullable(),
  backdrop: z.object({ path, width: z.int().positive().max(3840) }).nullable(),
})

export const selection = z.object({ titles: z.array(title), partial: z.boolean() })
export type Title = z.infer<typeof title>
type Featured =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: z.infer<typeof selection> }

const unavailable = 'Couldn’t load featured titles.'
const failureMessage = (body: unknown) => {
  const error = z.object({ code: z.string() }).safeParse(body)
  switch (error.data?.code) {
    case 'catalog_unconfigured':
      return 'Set the TMDB read token and restart the API to browse titles.'
    case 'catalog_token_invalid':
      return 'Check the TMDB read token format and restart the API.'
    case 'catalog_client_initialization_failed':
      return 'Spool couldn’t start its HTTP client. Check the server configuration.'
    case 'catalog_token_rejected':
      return 'TMDB rejected the read token. Update it and restart the API.'
    default:
      return unavailable
  }
}

export const artwork = (file: string, size: 'w342' | 'w500' | 'w780' | 'w1280' | 'original') =>
  `https://image.tmdb.org/t/p/${size}${file}`

export const useFeatured = () => {
  const [state, setState] = useState<Featured>({ status: 'loading' })

  useEffect(() => {
    if (state.status !== 'loading') {
      return
    }
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch('/api/catalog/featured', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
          redirect: 'error',
        })
        const body: unknown = await response.json()
        if (!controller.signal.aborted) {
          setState(
            response.ok
              ? { status: 'ready', data: selection.parse(body) }
              : { status: 'error', message: failureMessage(body) },
          )
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({ status: 'error', message: unavailable })
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [state.status])

  return { state, retry: () => setState({ status: 'loading' }) }
}
