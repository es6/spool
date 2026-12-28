import { useEffect, useRef, useState } from 'react'
import { ImageOff, Search } from 'lucide-react'
import { Button } from '../ui/Button'
import { getArtworkUrl } from './artwork'
import { titleKey, type Title } from './title'
import { normalizeQuery, useTitleSearch } from './titleSearch'
import styles from './Search.module.css'

interface PosterProps {
  path: string | null
}

const Poster = ({ path }: PosterProps) => {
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
interface GridProps {
  titles: GridTitle[]
  onDetails: (title: Title) => void
}

const TitleGrid = ({ titles, onDetails }: GridProps) => (
  <div className={styles.grid}>
    {titles.map((title) => (
      <Button className={styles.titleButton} key={titleKey(title)} onClick={() => onDetails(title)}>
        <Poster path={title.posterPath} />
        <span>{title.title}</span>
        <small className={styles.metadata}>
          {title.titleType === 'movie' ? 'Movie' : 'Series'}
          {typeof title.year === 'number' && ' · ' + title.year}
        </small>
      </Button>
    ))}
  </div>
)

interface ResultsProps {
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

const Results = ({ query, onDetails, focusInput }: ResultsProps) => {
  const { state, retry } = useTitleSearch(query)
  const hasResults = state.status === 'ready' && state.titles.length > 0
  return (
    <>
      <p role="status" className={hasResults ? styles.visuallyHidden : undefined}>
        {state.status === 'loading' && 'Searching…'}
        {state.status === 'ready' && resultMessage(state.titles.length)}
      </p>
      {hasResults && <TitleGrid titles={state.titles} onDetails={onDetails} />}
      {state.status === 'error' && state.setupRequired && (
        <p role="alert">The catalog needs attention from your host.</p>
      )}
      {state.status === 'error' && !state.setupRequired && (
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
      )}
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
  const showFeatured = query === '' && featured.length > 0

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing) {
        return
      }
      // The browser clears open before it delivers the dialog's close event.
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
          maxLength={100}
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
        />
      </div>
      {showFeatured && (
        <>
          <h2>Featured titles</h2>
          <TitleGrid titles={featured} onDetails={onDetails} />
        </>
      )}
      {/* Each phrase owns its results and cancels the previous request on unmount. */}
      {query && (
        <Results
          key={query}
          query={query}
          onDetails={onDetails}
          focusInput={() => input.current?.focus()}
        />
      )}
    </section>
  )
}
