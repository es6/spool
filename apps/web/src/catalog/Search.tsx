import { useEffect, useRef, useState } from 'react'
import { ImageOff, Search } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/Button'
import { artwork, catalogTitle, type CatalogTitle } from './featured'
import styles from './Search.module.css'

const searchTitle = catalogTitle.extend({ year: z.int().positive().max(9999).nullable() })
const searchResponse = z.object({ titles: z.array(searchTitle).max(20) })
type Result = z.infer<typeof searchTitle>
type SearchState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; titles: Result[] }

interface SearchProps {
  onDetails: (title: CatalogTitle) => void
}

const useSearch = (query: string) => {
  const [state, setState] = useState<SearchState>({ status: 'loading' })

  useEffect(() => {
    if (state.status !== 'loading') {
      return
    }
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch('/api/catalog/search', {
          method: 'POST',
          mode: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        })
        if (!response.ok) {
          throw new Error('Search unavailable')
        }
        const { titles } = searchResponse.parse(await response.json())
        if (!controller.signal.aborted) {
          setState({ status: 'ready', titles })
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({ status: 'error' })
        }
      }
    }
    const timer = window.setTimeout(() => void load(), 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, state.status])

  return { state, retry: () => setState({ status: 'loading' }) }
}

const Poster = ({ path }: { path: string | null }) => {
  const [failed, setFailed] = useState(false)
  return (
    <span className={styles.poster}>
      {path && !failed ? (
        <img src={artwork(path, 'w342')} alt="" onError={() => setFailed(true)} />
      ) : (
        <ImageOff aria-hidden />
      )}
    </span>
  )
}

interface GridProps extends SearchProps {
  titles: (Result | CatalogTitle)[]
}

const TitleGrid = ({ titles, onDetails }: GridProps) => (
  <div className={styles.grid}>
    {titles.map((title) => (
      <Button key={title.kind + title.tmdbId} onClick={() => onDetails(title)}>
        <Poster path={title.posterPath} />
        <span>{title.title}</span>
        <small>
          {title.kind === 'movie' ? 'Movie' : 'Series'}
          {'year' in title && title.year !== null && ' · ' + title.year}
        </small>
      </Button>
    ))}
  </div>
)

interface ResultsProps extends SearchProps {
  query: string
  focusInput: () => void
}

const Results = ({ query, onDetails, focusInput }: ResultsProps) => {
  const { state, retry } = useSearch(query)
  switch (state.status) {
    case 'loading':
      return <p role="status">Searching…</p>
    case 'error':
      return (
        <div role="alert">
          <p>Search is unavailable. Try again in a moment.</p>
          <Button
            variant="secondary"
            onClick={() => {
              focusInput()
              retry()
            }}
          >
            Retry
          </Button>
        </div>
      )
    case 'ready':
      if (!state.titles.length) {
        return <p role="status">No matches found. Try a different title or check the spelling.</p>
      }
      return <TitleGrid titles={state.titles} onDetails={onDetails} />
  }
}

interface CatalogSearchProps extends SearchProps {
  featured: CatalogTitle[]
}

export const CatalogSearch = ({ featured, onDetails }: CatalogSearchProps) => {
  const [phrase, setPhrase] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const query = phrase.trim().replace(/\s+/g, ' ')
  return (
    <section aria-label="Title search">
      <div className={styles.field}>
        <Search size={24} aria-hidden />
        <input
          ref={input}
          type="search"
          aria-label="Search movies and series"
          placeholder="Search movies and series"
          autoFocus
          autoComplete="off"
          maxLength={100}
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
        />
      </div>
      {query ? (
        <Results
          key={query}
          query={query}
          onDetails={onDetails}
          focusInput={() => input.current?.focus()}
        />
      ) : (
        featured.length > 0 && (
          <>
            <h2>Featured titles</h2>
            <TitleGrid titles={featured} onDetails={onDetails} />
          </>
        )
      )}
    </section>
  )
}
