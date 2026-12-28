import styles from './CatalogCredits.module.css'

export const CatalogCredits = () => (
  <footer className={styles.credits} aria-label="Credits">
    <a href="https://www.themoviedb.org/">
      <img src="/brand/tmdb.svg" width="72" alt="TMDB" />
    </a>
    This product uses the TMDB API but is not endorsed or certified by TMDB.
  </footer>
)
