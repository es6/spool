import { useEffect, useState } from 'react'
import { Button } from '../ui/Button'
import { Heading } from '../ui/Heading'
import type { Featured } from './featured'
import { titleKey, type Title } from './title'
import type { Filter } from './Home'
import { FeaturedShowcase } from './FeaturedShowcase'
import { TitleArt } from './TitleArt'
import styles from './Home.module.css'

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

interface FeaturedCatalogProps {
  state: Featured
  filter: Filter
  suspended: boolean
  onDetails: (title: Title) => void
  onRetry: () => void
}

export const FeaturedCatalog = (props: FeaturedCatalogProps) => {
  const { state, filter, suspended, onDetails, onRetry } = props
  const { paused, setPaused } = useRotationPause()
  if (state.status === 'loading') {
    return <p role="status">Loading featured titles…</p>
  }
  if (state.status === 'error') {
    return (
      <div role="alert">
        <p>
          {state.setupRequired
            ? 'The catalog needs attention from your host.'
            : 'Couldn’t load featured titles. Please try again.'}
        </p>
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }
  const titles = state.data.titles.filter(
    (title) => filter.id === 'home' || title.titleType === filter.id,
  )
  if (titles.length === 0) {
    return (
      <p role="status">
        {state.data.partial
          ? 'Some titles are unavailable. Try this filter again later.'
          : 'No featured titles available.'}
      </p>
    )
  }
  return (
    <>
      <FeaturedShowcase
        key={filter.id}
        paused={paused}
        onPausedChange={setPaused}
        titles={titles}
        suspended={suspended}
        onDetails={onDetails}
      />
      <Heading as="h2" variant="section">
        {filter.id === 'home' ? 'Featured titles' : filter.label}
      </Heading>
      <div className={styles.shelf}>
        {titles.map((title) => (
          <Button className={styles.poster} key={titleKey(title)} onClick={() => onDetails(title)}>
            <TitleArt title={title} variant="poster" />
          </Button>
        ))}
      </div>
      {state.data.partial && <p role="status">Some titles are unavailable.</p>}
    </>
  )
}
