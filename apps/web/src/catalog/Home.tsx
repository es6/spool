import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { Heading } from '../ui/Heading'
import { useFeatured } from './featured'
import { titleKey, type Title, type TitleType } from './title'
import { FeaturedShowcase } from './FeaturedShowcase'
import { TitleArt } from './TitleArt'
import { TitleDetails } from './TitleDetails'
import styles from './Home.module.css'

interface Filter {
  id: TitleType | 'home'
  label: string
}
const home: Filter = { id: 'home', label: 'Home' }
const filters: Filter[] = [
  home,
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'Series' },
]
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

const useRotationPause = () => {
  const [viewerPaused, setViewerPaused] = useState(false)
  const [motionPaused, setMotionPaused] = useState(reducedMotion.matches)
  const setPaused = (paused: boolean) => {
    setViewerPaused(paused)
    if (!paused) {
      setMotionPaused(false)
    }
  }
  useEffect(() => {
    const update = () => setMotionPaused(reducedMotion.matches)
    reducedMotion.addEventListener('change', update)
    return () => reducedMotion.removeEventListener('change', update)
  }, [])

  return { paused: viewerPaused || motionPaused, setPaused }
}

export const Home = () => {
  const { state, retry } = useFeatured()
  const [filter, setFilter] = useState(home)
  const [details, setDetails] = useState<Title | null>(null)
  const { paused, setPaused } = useRotationPause()
  const main = useRef<HTMLElement>(null)

  const titles =
    state.status === 'ready'
      ? state.data.titles.filter((title) => filter.id === 'home' || title.titleType === filter.id)
      : []
  return (
    <main className={styles.home} ref={main} tabIndex={-1}>
      <header className={styles.header}>
        <picture>
          <source media="(max-width: 700px)" srcSet="/brand/hub.svg" />
          <img src="/brand/print.svg" alt="Spool" />
        </picture>
        <nav aria-label="Catalog">
          {filters.map((option) => (
            <Button
              className={styles.filter}
              key={option.id}
              aria-pressed={filter.id === option.id}
              onClick={() => setFilter(option)}
            >
              {option.label}
            </Button>
          ))}
        </nav>
        <a href="/umbra">Play sample</a>
      </header>
      {state.status === 'loading' && <p role="status">Loading featured titles…</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p>
            {state.setupRequired
              ? 'The catalog needs attention from your host.'
              : 'Couldn’t load featured titles. Please try again.'}
          </p>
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
      {state.status === 'ready' && !titles.length && (
        <p role="status">No featured titles available.</p>
      )}
      {titles.length > 0 && (
        <>
          <FeaturedShowcase
            key={filter.id}
            paused={paused}
            onPausedChange={setPaused}
            titles={titles}
            detailsOpen={!!details}
            onDetails={setDetails}
          />
          <Heading as="h2" variant="section">
            {filter.id === 'home' ? 'Featured titles' : filter.label}
          </Heading>
          <div className={styles.shelf}>
            {titles.map((title) => (
              <Button
                className={styles.poster}
                key={titleKey(title)}
                onClick={() => setDetails(title)}
              >
                <TitleArt title={title} variant="poster" />
              </Button>
            ))}
          </div>
        </>
      )}
      {state.status === 'ready' && state.data.partial && (
        <p role="status">Some titles are unavailable.</p>
      )}
      {details && <TitleDetails title={details} onClose={() => setDetails(null)} />}
    </main>
  )
}
