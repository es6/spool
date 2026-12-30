import { useEffect, useState } from 'react'
import { z } from 'zod'

import { artworkPath, backdropSchema } from './artwork'
import { titleSchema } from './title'
import { parseCatalogFailure, type CatalogFailure } from './catalogFailure'

const FEATURED_TIMEOUT_MS = 8000

const featuredTitle = titleSchema.extend({
  logoPath: artworkPath.nullable(),
  backdrop: backdropSchema.nullable(),
})

export const selection = z.object({ titles: z.array(featuredTitle), partial: z.boolean() })
export type FeaturedTitle = z.infer<typeof featuredTitle>

export type Featured =
  { status: 'loading' } | CatalogFailure | { status: 'ready'; data: z.infer<typeof selection> }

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
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(FEATURED_TIMEOUT_MS)]),
          redirect: 'error',
        })
        if (!response.ok) {
          const failure = await parseCatalogFailure(response)
          if (!controller.signal.aborted) {
            setState(failure)
          }
          return
        }
        const data = selection.parse(await response.json())
        if (!controller.signal.aborted) {
          setState({ status: 'ready', data })
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({ status: 'error', setupRequired: false })
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [state.status])

  return { state, retry: () => setState({ status: 'loading' }) }
}
