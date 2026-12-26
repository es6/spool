import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './ui/global.css'
import { App } from './App'
import { Home } from './catalog/Home'

const sample = location.pathname === '/umbra'
document.title = sample ? 'Umbra · Spool' : 'Spool'
createRoot(document.getElementById('root')!).render(
  sample ? (
    <App />
  ) : (
    <>
      <Home />
      <footer aria-label="Credits">
        <a href="https://www.themoviedb.org/">
          <img src="/brand/tmdb.svg" width="72" alt="TMDB" />
        </a>
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </footer>
    </>
  ),
)
