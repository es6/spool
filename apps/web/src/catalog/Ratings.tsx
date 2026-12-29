import letterboxd from './logos/letterboxd.svg'
import imdb from './logos/imdb.svg'
import fresh from './logos/fresh.svg'
import rotten from './logos/rotten.svg'
import { getRatingLinks } from './ratingLinks'
import { useTitleRatings } from './titleRatings'
import type { Title } from './title'
import styles from './Ratings.module.css'

interface RatingProps {
  logo: string
  label: string
  width: number
  score: string
  href?: string | undefined
}
const Rating = ({ logo, label, width, score, href }: RatingProps) => {
  const content = (
    <>
      <img src={logo} alt={label} width={width} />
      {score}
    </>
  )
  return (
    <li>
      {href ? (
        <a className={styles.rating} href={href} target="_blank" rel="noreferrer">
          {content}
        </a>
      ) : (
        <span className={styles.rating}>{content}</span>
      )}
    </li>
  )
}

interface RatingsProps {
  title: Title
}

export const Ratings = ({ title }: RatingsProps) => {
  const scores = useTitleRatings(title)
  if (!scores?.letterboxd && !scores?.imdb && !scores?.rottenTomatoes) {
    return null
  }
  const links = getRatingLinks(title, scores.imdbId)
  const percent = scores.rottenTomatoes?.value
  const isFresh = percent !== undefined && percent >= 60
  return (
    <ul className={styles.ratings} aria-label="Ratings">
      {scores.letterboxd && (
        <Rating
          logo={letterboxd}
          label="Letterboxd"
          width={120}
          score={`${scores.letterboxd.value.toFixed(1)} / 5`}
          href={links.letterboxd}
        />
      )}
      {scores.imdb && (
        <Rating
          logo={imdb}
          label="IMDb"
          width={56}
          score={`${scores.imdb.value.toFixed(1)} / 10`}
          href={links.imdb}
        />
      )}
      {percent !== undefined && (
        <Rating
          logo={isFresh ? fresh : rotten}
          label={isFresh ? 'Rotten Tomatoes, Fresh' : 'Rotten Tomatoes, Rotten'}
          width={22}
          score={`${percent}%`}
          href={links.rottenTomatoes}
        />
      )}
    </ul>
  )
}
