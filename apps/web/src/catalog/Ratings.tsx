import { useEffect, useState } from 'react'
import { Star } from 'lucide-react'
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

  return (
    <dl className={styles.ratings} aria-label="Ratings">
      {scores.letterboxd && (
        <div>
          <dt>
            <svg aria-hidden="true" width="32" height="16" viewBox="0 0 32 16">
              <circle cx="6" cy="8" r="6" fill="#ff8000" />
              <circle cx="26" cy="8" r="6" fill="#40bcf4" />
              <circle cx="16" cy="8" r="6" fill="#00e054" />
              <path
                fill="white"
                d="M11 4.68a6 6 0 0 1 0 6.64 6 6 0 0 1 0-6.64m10 0a6 6 0 0 1 0 6.64 6 6 0 0 1 0-6.64"
              />
            </svg>
            Letterboxd
          </dt>
          <dd>{scores.letterboxd.value.toFixed(1)} / 5</dd>
        </div>
      )}
      {scores.imdb && (
        <div>
          <dt>
            <Star aria-hidden="true" size={16} fill="#f5c518" strokeWidth={0} />
            IMDb
          </dt>
          <dd>{scores.imdb.value.toFixed(1)} / 10</dd>
        </div>
      )}
      {scores.rottenTomatoes && (
        <div>
          <dt>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
              <path fill="#ff4938" d="M12 5C4 3 1 9 2 14c1 5 5 8 10 8s9-3 10-8C23 9 20 3 12 5Z" />
              <path fill="#70c356" d="M12 5q1-4 4-4l-2 4 6-1-4 3 3 3-7-2-4 3 1-4-6-2 7-1-2-3z" />
              <path
                fill="none"
                stroke="white"
                strokeLinecap="round"
                strokeWidth="1.6"
                d="M5 14q0-2 1.5-3.5"
              />
            </svg>
            Rotten Tomatoes
          </dt>
          <dd>{scores.rottenTomatoes.value}%</dd>
        </div>
      )}
    </dl>
  )
}
