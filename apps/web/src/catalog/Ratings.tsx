import { useTitleRatings } from './titleRatings'
import type { Title } from './title'
import styles from './Ratings.module.css'

interface RatingsProps {
  title: Title
}

export const Ratings = ({ title }: RatingsProps) => {
  const scores = useTitleRatings(title)
  if (!scores?.imdb && !scores?.letterboxd && !scores?.rottenTomatoes) {
    return null
  }
  return (
    <dl className={styles.ratings} aria-label="Ratings">
      {scores.letterboxd && (
        <div>
          <dt>Letterboxd</dt>
          <dd>{scores.letterboxd.value.toFixed(1)} / 5</dd>
        </div>
      )}
      {scores.imdb && (
        <div>
          <dt>IMDb</dt>
          <dd>{scores.imdb.value.toFixed(1)} / 10</dd>
        </div>
      )}
      {scores.rottenTomatoes && (
        <div>
          <dt>Rotten Tomatoes</dt>
          <dd>{scores.rottenTomatoes.value}%</dd>
        </div>
      )}
    </dl>
  )
}
