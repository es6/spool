import { useEffect, useState } from 'react'
import { z } from 'zod'
import { parseCatalogFailure, type CatalogFailure } from './catalogFailure'
import { titleSchema, toTitle } from './title'

const searchTitle = titleSchema
  .extend({ year: z.int().positive().max(9999).nullable() })
  .transform(toTitle)
const searchResponse = z.object({ titles: z.array(searchTitle).max(20) })

const SEARCH_DEBOUNCE_MS = 300
const SEARCH_TIMEOUT_MS = 8000

type SearchState =
  | { status: 'loading' }
  | CatalogFailure
  | { status: 'ready'; titles: z.infer<typeof searchTitle>[] }

export const normalizeQuery = (phrase: string) => phrase.replace(/[\p{Cc}\s]+/gu, ' ').trim()

const searchTitles = async (query: string, signal: AbortSignal): Promise<SearchState> => {
  const response = await fetch('/api/catalog/search', {
    method: 'POST',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
    signal,
  })
  if (response.ok) {
    const { titles } = searchResponse.parse(await response.json())
    return { status: 'ready', titles }
  }
  return parseCatalogFailure(response)
}

export const useTitleSearch = (query: string) => {
  const [state, setState] = useState<SearchState>({ status: 'loading' })

  useEffect(() => {
    if (state.status !== 'loading') {
      return
    }
    const controller = new AbortController()
    const load = async () => {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(SEARCH_TIMEOUT_MS)])
      const result = await searchTitles(query, signal).catch((): SearchState => ({
        status: 'error',
        setupRequired: false,
      }))
      if (!controller.signal.aborted) {
        setState(result)
      }
    }
    const timer = window.setTimeout(() => void load(), SEARCH_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, state.status])

  return { state, retry: () => setState({ status: 'loading' }) }
}
