import { useEffect, useRef, useState } from 'react'
import { ImageOff, Search } from 'lucide-react'
import { Button } from '../ui/Button'
import { Heading } from '../ui/Heading'
import { getArtworkUrl } from './artwork'
import { titleKey, type Title } from './title'
import { normalizeQuery, useTitleSearch } from './titleSearch'
import styles from './CatalogSearch.module.css'

const MAX_QUERY_LENGTH = 100

interface SearchPosterProps {
  path: string | null
}

const SearchPoster = ({ path }: SearchPosterProps) => {
  const [failed, setFailed] = useState(false)
  return (
    <span className={styles.poster}>
      {path && !failed ? (
        <img src={getArtworkUrl(path, 'w342')} alt="" onError={() => setFailed(true)} />
      ) : (
        <ImageOff aria-hidden />
      )}
    </span>
  )
}

interface GridTitle extends Title {
  year?: number | null
}

interface TitleGridProps {
  titles: GridTitle[]
  onDetails: (title: Title) => void
}

const TitleGrid = ({ titles, onDetails }: TitleGridProps) => (
  <div className={styles.grid}>
    {titles.map((title) => (
      <Button className={styles.titleButton} key={titleKey(title)} onClick={() => onDetails(title)}>
        <SearchPoster path={title.posterPath} />
        <span>{title.title}</span>
        <small className={styles.metadata}>
          {title.titleType === 'movie' ? 'Movie' : 'Series'}
          {typeof title.year === 'number' && ' · ' + title.year}
        </small>
      </Button>
    ))}
  </div>
)

interface SearchResultsProps {
  query: string
  onDetails: (title: Title) => void
  focusInput: () => void
}

const resultMessage = (count: number) => {
  if (count === 0) {
    return 'No matches found. Try a different title or check the spelling.'
  }
  return count === 1 ? '1 result' : count + ' results'
}

const SearchResults = ({ query, onDetails, focusInput }: SearchResultsProps) => {
  const { state, retry } = useTitleSearch(query)
  if (state.status === 'error') {
    if (state.setupRequired) {
      return <p role="alert">The catalog needs attention from your host.</p>
    }
    const retrySearch = () => {
      focusInput()
      retry()
    }
    return (
      <div role="alert">
        <p>Search is unavailable. Try again in a moment.</p>
        <Button variant="secondary" onClick={retrySearch}>
          Retry
        </Button>
      </div>
    )
  }
  if (state.status === 'loading') {
    return <p role="status">Searching…</p>
  }
  const hasResults = state.titles.length > 0
  return (
    <>
      <p role="status" className={hasResults ? styles.visuallyHidden : undefined}>
        {resultMessage(state.titles.length)}
      </p>
      {hasResults && <TitleGrid titles={state.titles} onDetails={onDetails} />}
    </>
  )
}

interface CatalogSearchProps {
  featured: Title[]
  onDetails: (title: Title) => void
  onCancel: () => void
}

export const CatalogSearch = ({ featured, onDetails, onCancel }: CatalogSearchProps) => {
  const [phrase, setPhrase] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const query = normalizeQuery(phrase)
  const tooLong = [...query].length > MAX_QUERY_LENGTH
  const showFeatured = query === '' && featured.length > 0

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing) {
        return
      }
      if (document.querySelector('dialog[open]')) {
        return
      }
      event.preventDefault()
      onCancel()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [onCancel])

  return (
    <section aria-label="Title search">
      <h1 className={styles.visuallyHidden}>Search movies and series</h1>
      <div className={styles.field}>
        <Search size={24} aria-hidden />
        <input
          className={styles.input}
          ref={input}
          type="search"
          aria-label="Search movies and series"
          placeholder="Search movies and series"
          autoFocus
          autoComplete="off"
          aria-invalid={tooLong}
          aria-describedby={tooLong ? 'search-limit' : undefined}
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
        />
      </div>
      {tooLong && (
        <p id="search-limit" role="status">
          Enter a title of {MAX_QUERY_LENGTH} characters or fewer.
        </p>
      )}
      {showFeatured && (
        <>
          <Heading as="h2" variant="section">
            Featured titles
          </Heading>
          <TitleGrid titles={featured} onDetails={onDetails} />
        </>
      )}
      {/* Each phrase owns its results and cancels the previous request on unmount. */}
      {query && !tooLong && (
        <SearchResults
          key={query}
          query={query}
          onDetails={onDetails}
          focusInput={() => input.current?.focus()}
        />
      )}
    </section>
  )
}
