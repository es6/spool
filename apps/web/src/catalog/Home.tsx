import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Info, Pause, Play, Search } from 'lucide-react'
import { Button, IconButton } from '../ui/Button'
import { artwork, useFeatured, type CatalogTitle, type Title } from './featured'
import { Ratings } from './Ratings'
import { CatalogSearch } from './Search'
import { showcase } from './showcase'
import styles from './Home.module.css'

const filters = { Home: null, Movies: 'movie', Series: 'series' } as const
type Filter = keyof typeof filters

interface ArtProps {
  title: Title
  poster?: boolean
}

const TitleArt = (props: ArtProps) => {
  const { title, poster } = props
  const fallback = poster ? title.posterPath : title.logoPath
  const [path, setPath] = useState(poster ? fallback : (showcase(title)?.logo ?? fallback))
  if (path) {
    return (
      <img
        alt={title.title}
        src={artwork(path, poster ? 'w342' : 'w500')}
        onError={() => setPath(path === fallback ? null : fallback)}
      />
    )
  }
  return title.title
}

const showDetails = (dialog: HTMLDialogElement | null) => dialog?.showModal()
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

type Artwork = NonNullable<Title['backdrop']>
const sizes = '(max-width: 1920px) min(100vw, 1280px), 100vw'
const backdropSources = ({ path, width }: Artwork) =>
  [
    width > 780 && artwork(path, 'w780') + ' 780w',
    width > 1280 && artwork(path, 'w1280') + ' 1280w',
    artwork(path, 'original') + ' ' + width + 'w',
  ]
    .filter(Boolean)
    .join(', ')

const Backdrop = ({ title }: { title: Title }) => {
  const preferred = showcase(title)?.backdrop
  const [image, setImage] = useState(preferred ?? title.backdrop)
  if (!image) {
    return null
  }
  const fallback = title.backdrop
  return (
    <picture data-movie={image === preferred ? title.tmdbId : undefined}>
      <img
        alt=""
        fetchPriority="high"
        sizes={sizes}
        srcSet={backdropSources(image)}
        src={artwork(image.path, 'original')}
        onError={() => setImage(image.path === fallback?.path ? null : fallback)}
      />
    </picture>
  )
}

interface HeroProps {
  titles: Title[]
  paused: boolean
  onPause: (paused: boolean) => void
  detailsOpen: boolean
  onDetails: (title: Title) => void
}

const Hero = (props: HeroProps) => {
  const { titles, detailsOpen, onDetails, paused, onPause } = props
  const [index, setIndex] = useState(0)
  const [focused, setFocused] = useState(false)
  const current = titles[index]
  const count = titles.length
  const rotating = count > 1 && !paused && !focused && !detailsOpen
  const nextTitle = titles[(index + 1) % count]
  const nextArt = nextTitle && (showcase(nextTitle)?.backdrop ?? nextTitle.backdrop)
  const dots = useRef<HTMLDivElement>(null)
  const step = (next: number) => {
    if (next === 0 || next === count - 1) {
      dots.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true })
    }
    setIndex(next)
  }

  useEffect(() => {
    if (!rotating) {
      return
    }
    let timer: number
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden) {
        timer = window.setTimeout(() => setIndex((index + 1) % count), 8000)
      }
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [count, index, rotating])

  if (!current) {
    return null
  }
  const summary = showcase(current)?.copy ?? current.overview
  return (
    <section
      className={styles.hero}
      aria-label="Featured"
      onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      {rotating && nextArt && (
        <link
          rel="preload"
          as="image"
          fetchPriority="low"
          imageSrcSet={backdropSources(nextArt)}
          imageSizes={sizes}
        />
      )}
      <Backdrop key={current.kind + current.tmdbId} title={current} />
      <h1>
        <TitleArt key={current.kind + current.tmdbId} title={current} />
      </h1>
      {summary && <p>{summary}</p>}
      <Button variant="secondary" onClick={() => onDetails(current)}>
        <Info size={20} aria-hidden />
        More info
      </Button>
      {count > 1 && (
        <>
          {index > 0 && (
            <IconButton
              className={styles.previous}
              icon={ChevronLeft}
              aria-label="Previous title"
              onClick={() => step(index - 1)}
            />
          )}
          {index < count - 1 && (
            <IconButton
              className={styles.next}
              icon={ChevronRight}
              aria-label="Next title"
              onClick={() => step(index + 1)}
            />
          )}
          <IconButton
            className={styles.pause}
            icon={paused ? Play : Pause}
            iconSize={16}
            aria-label={paused ? 'Resume rotation' : 'Pause rotation'}
            onClick={() => {
              setFocused(false)
              onPause(!paused)
            }}
          />
          <div className={styles.dots} ref={dots}>
            {titles.map((title, i) => (
              <button
                key={title.kind + title.tmdbId}
                aria-label={'Show ' + title.title}
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}

export const Home = () => {
  const { state, retry } = useFeatured()
  const [filter, setFilter] = useState<Filter>('Home')
  const [searching, setSearching] = useState(false)
  const searchButton = useRef<HTMLButtonElement>(null)
  const [details, setDetails] = useState<CatalogTitle | null>(null)
  const [paused, setPaused] = useState(reducedMotion.matches)
  useEffect(() => {
    const update = () => {
      if (reducedMotion.matches) {
        setPaused(true)
      }
    }
    reducedMotion.addEventListener('change', update)
    return () => reducedMotion.removeEventListener('change', update)
  }, [])

  const main = useRef<HTMLElement>(null)
  const kind = filters[filter]
  const browse = searching ? null : state
  const featured = state.status === 'ready' ? state.data.titles : []
  const titles = featured.filter((title) => !kind || title.kind === kind)
  const ratedTitle = featured.find(
    (title) => title.kind === details?.kind && title.tmdbId === details.tmdbId,
  )
  useEffect(() => {
    if (!searching) {
      return
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) {
        return
      }
      // The browser clears open before it delivers the dialog's close event.
      if (main.current?.querySelector('dialog[open]')) {
        return
      }
      event.preventDefault()
      setSearching(false)
      searchButton.current?.focus()
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [searching])

  return (
    <main className={styles.home} ref={main} tabIndex={-1}>
      <header className={styles.header}>
        <picture>
          <source media="(max-width: 700px)" srcSet="/brand/hub.svg" />
          <img src="/brand/print.svg" alt="Spool" />
        </picture>
        <nav aria-label="Catalog">
          {(Object.keys(filters) as Filter[]).map((name) => (
            <Button
              key={name}
              aria-pressed={!searching && filter === name}
              onClick={() => {
                setSearching(false)
                setFilter(name)
              }}
            >
              {name}
            </Button>
          ))}
        </nav>
        <div className={styles.actions}>
          <Button
            ref={searchButton}
            aria-label={searching ? 'Cancel search' : 'Search'}
            onClick={() => setSearching(!searching)}
          >
            {searching ? 'Cancel' : <Search size={21} aria-hidden />}
          </Button>
          <a href="/umbra">Play sample</a>
        </div>
      </header>
      {searching && <CatalogSearch featured={featured} onDetails={setDetails} />}
      {browse?.status === 'loading' && <p role="status">Loading featured titles…</p>}
      {browse?.status === 'error' && (
        <div role="alert">
          <p>{browse.message}</p>
          <Button
            variant="secondary"
            onClick={() => {
              main.current?.focus()
              retry()
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {browse?.status === 'ready' && !titles.length && (
        <p role="status">No featured titles available.</p>
      )}
      {titles.length > 0 && (
        <div hidden={searching}>
          <Hero
            key={filter}
            paused={paused || searching}
            onPause={setPaused}
            titles={titles}
            detailsOpen={!!details}
            onDetails={setDetails}
          />
          <h2>{filter === 'Home' ? 'Featured titles' : filter}</h2>
          <div className={styles.shelf}>
            {titles.map((title) => (
              <Button key={title.kind + title.tmdbId} onClick={() => setDetails(title)}>
                <TitleArt title={title} poster />
              </Button>
            ))}
          </div>
        </div>
      )}
      {browse?.status === 'ready' && browse.data.partial && (
        <p role="status">Some titles are unavailable.</p>
      )}
      {details && (
        <dialog aria-labelledby="details-title" ref={showDetails} onClose={() => setDetails(null)}>
          <div>
            <h2 id="details-title">{details.title}</h2>
            <p>{details.overview ?? 'No synopsis available.'}</p>
            {ratedTitle && <Ratings key={details.kind + details.tmdbId} title={ratedTitle} />}
          </div>
          <form method="dialog">
            <Button variant="primary" type="submit">
              Close
            </Button>
          </form>
        </dialog>
      )}
    </main>
  )
}
