import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Info, Pause, Play } from 'lucide-react'
import { Button, IconButton } from '../ui/Button'
import { titleKey } from './title'
import type { FeaturedTitle } from './featured'
import { getArtworkUrl, getBackdropSrcSet, backdropSizes, type BackdropImage } from './artwork'
import { TitleArt } from './TitleArt'
import { getCuratedFeature } from './showcase'
import styles from './FeaturedShowcase.module.css'

const ROTATION_INTERVAL_MS = 8000

interface BackdropProps {
  title: FeaturedTitle
}

const Backdrop = ({ title }: BackdropProps) => {
  const curatedBackdrop = getCuratedFeature(title)?.backdrop
  const [image, setImage] = useState<BackdropImage | null>(curatedBackdrop ?? title.backdrop)
  if (!image) {
    return null
  }
  const backdropClassName =
    image === curatedBackdrop
      ? `${styles.backdropImage} ${styles[curatedBackdrop.presentation]}`
      : styles.backdropImage
  const handleError = () => {
    const fallback = title.backdrop
    if (image.path === fallback?.path) {
      setImage(null)
      return
    }
    setImage(fallback)
  }
  return (
    <picture className={styles.backdrop}>
      <img
        className={backdropClassName}
        alt=""
        fetchPriority="high"
        sizes={backdropSizes}
        srcSet={getBackdropSrcSet(image)}
        src={getArtworkUrl(image.path, 'original')}
        onError={handleError}
      />
    </picture>
  )
}

interface FeaturedShowcaseProps {
  titles: FeaturedTitle[]
  paused: boolean
  onPausedChange: (paused: boolean) => void
  suspended: boolean
  onDetails: (title: FeaturedTitle) => void
}

export const FeaturedShowcase = (props: FeaturedShowcaseProps) => {
  const { titles, suspended, onDetails, paused, onPausedChange } = props
  const [index, setIndex] = useState(0)
  const [focused, setFocused] = useState(false)
  const current = titles[index]
  const count = titles.length
  const rotating = count > 1 && !paused && !focused && !suspended
  const nextTitle = titles[(index + 1) % count]
  const nextArt = nextTitle && (getCuratedFeature(nextTitle)?.backdrop ?? nextTitle.backdrop)
  const dots = useRef<HTMLDivElement>(null)
  const showAdjacentTitle = (next: number) => {
    const arrowWillDisappear = next === 0 || next === count - 1
    if (arrowWillDisappear) {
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
        timer = window.setTimeout(() => setIndex((index + 1) % count), ROTATION_INTERVAL_MS)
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
  const summary = getCuratedFeature(current)?.copy ?? current.overview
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
          imageSrcSet={getBackdropSrcSet(nextArt)}
          imageSizes={backdropSizes}
        />
      )}
      <Backdrop key={titleKey(current)} title={current} />
      <h1 className={styles.title}>
        <TitleArt
          className={styles.titleLogo}
          variant="logo"
          key={titleKey(current)}
          title={current}
        />
      </h1>
      {summary && <p className={styles.summary}>{summary}</p>}
      <Button className={styles.moreInfo} variant="secondary" onClick={() => onDetails(current)}>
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
              onClick={() => showAdjacentTitle(index - 1)}
            />
          )}
          {index < count - 1 && (
            <IconButton
              className={styles.next}
              icon={ChevronRight}
              aria-label="Next title"
              onClick={() => showAdjacentTitle(index + 1)}
            />
          )}
          <IconButton
            className={styles.pause}
            icon={paused ? Play : Pause}
            iconSize={16}
            aria-label={paused ? 'Resume rotation' : 'Pause rotation'}
            onClick={() => {
              setFocused(false)
              onPausedChange(!paused)
            }}
          />
          <div className={styles.dots} ref={dots}>
            {titles.map((title, i) => (
              <button
                type="button"
                className={styles.dot}
                key={titleKey(title)}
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
