import { useEffect, useState } from 'react'
import letterboxd from './logos/letterboxd.svg'
import imdb from './logos/imdb.svg'
import fresh from './logos/fresh.svg'
import rotten from './logos/rotten.svg'
import { showcase } from './showcase'
import { parseRatings, type TitleRatings } from './titleRatings'
import type { Title } from './featured'
import styles from './Ratings.module.css'

interface RatingsProps {
  title: Title
}

export const Ratings = ({ title }: RatingsProps) => {
  const { kind, tmdbId } = title
  const [scores, setScores] = useState<TitleRatings | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
    const load = async () => {
      try {
        const response = await fetch(`/api/catalog/${kind}/${tmdbId}/ratings`, {
          mode: 'same-origin',
          redirect: 'error',
          signal,
        })
        if (!response.ok) {
          return
        }
        const data = parseRatings(await response.json(), kind, tmdbId)
        if (data && !signal.aborted) {
          setScores(data)
        }
      } catch {
        return
      }
    }
    void load()
    return () => controller.abort()
  }, [kind, tmdbId])

  if (!scores) {
    return null
  }

  const letterboxdUrl =
    kind === 'movie' ? 'https://letterboxd.com/tmdb/' + tmdbId : 'https://letterboxd.com/'
  const rottenTomatoesPath = showcase(title)?.rottenTomatoes
  const percent = scores.rottenTomatoes?.value
  return (
    <ul className={styles.ratings} aria-label="Ratings">
      {scores.letterboxd && (
        <li>
          <a href={letterboxdUrl} target="_blank" rel="noreferrer">
            <img src={letterboxd} alt="Letterboxd" width="120" />
            {scores.letterboxd.value.toFixed(1)} / 5
          </a>
        </li>
      )}
      {scores.imdb && (
        <li>
          <img src={imdb} alt="IMDb" width="56" />
          {scores.imdb.value.toFixed(1)} / 10
        </li>
      )}
      {percent !== undefined && (
        <li>
          <a
            className={styles.tomatometer}
            href={rottenTomatoesPath && 'https://www.rottentomatoes.com/' + rottenTomatoesPath}
            target="_blank"
            rel="noreferrer"
          >
            {percent >= 60 ? (
              <img src={fresh} alt="Rotten Tomatoes, Fresh" width="22" />
            ) : (
              <img src={rotten} alt="Rotten Tomatoes, Rotten" width="22" />
            )}
            {percent}%
          </a>
        </li>
      )}
    </ul>
  )
}
