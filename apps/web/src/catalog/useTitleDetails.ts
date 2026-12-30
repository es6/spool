import { useEffect, useRef, useState } from 'react'
import { titleKey, titleSchema, type Title } from './title'

const DETAILS_TIMEOUT_MS = 8000

const externalIds = titleSchema.pick({ titleType: true, tmdbId: true, imdbId: true })

export const useTitleDetails = (featured: Title[]) => {
  const [details, setDetails] = useState<Title | null>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [])

  const selectTitle = (title: Title | null) => {
    pending.current?.abort()
    pending.current = null
    setDetails(title)
  }

  const openSearchResult = async (title: Title) => {
    const match = featured.find((item) => titleKey(item) === titleKey(title))
    const imdbId = title.imdbId ?? match?.imdbId ?? null
    selectTitle({ ...title, imdbId })
    if (imdbId) {
      return
    }

    const controller = new AbortController()
    pending.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(DETAILS_TIMEOUT_MS)])
    const { titleType, tmdbId } = title
    try {
      const response = await fetch(`/api/catalog/${titleType}/${tmdbId}/external-ids`, {
        mode: 'same-origin',
        redirect: 'error',
        signal,
      })
      if (!response.ok) {
        return
      }
      const { data } = externalIds.safeParse(await response.json())
      if (
        data?.imdbId &&
        data.titleType === titleType &&
        data.tmdbId === tmdbId &&
        !signal.aborted
      ) {
        setDetails({ ...title, imdbId: data.imdbId })
      }
    } catch {
      return
    }
  }

  return { details, selectTitle, openSearchResult }
}
