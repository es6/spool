import { useEffect, useState } from 'react'
import { z } from 'zod'
import { artworkPath, backdropSchema } from './artwork'
import { parseCatalogFailure } from './catalogFailure'
import { titleSchema, toTitle } from './title'

const featuredTitle = titleSchema
  .extend({
    logoPath: artworkPath.nullable(),
    backdrop: backdropSchema.nullable(),
  })
  .transform(toTitle)

export const selection = z.object({ titles: z.array(featuredTitle), partial: z.boolean() })
export type FeaturedTitle = z.infer<typeof featuredTitle>

type Featured =
  | { status: 'loading' }
  | { status: 'error'; setupRequired: boolean }
  | { status: 'ready'; data: z.infer<typeof selection> }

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
