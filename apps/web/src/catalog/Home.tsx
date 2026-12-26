import { useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { artwork, useFeatured, type Title } from './featured'
import styles from './Home.module.css'

const filters = { Home: null, Movies: 'movie', Series: 'series' } as const
type Filter = keyof typeof filters

const Poster = ({ title }: { title: Title }) => {
  const [path, setPath] = useState(title.posterPath)
  if (path) {
    return <img alt={title.title} src={artwork(path, 'w342')} onError={() => setPath(null)} />
  }
  return title.title
}

const showDetails = (dialog: HTMLDialogElement | null) => dialog?.showModal()

export const Home = () => {
  const { state, retry } = useFeatured()
  const [filter, setFilter] = useState<Filter>('Home')
  const [details, setDetails] = useState<Title | null>(null)
  const main = useRef<HTMLElement>(null)
  const kind = filters[filter]
  const titles =
    state.status === 'ready'
      ? state.data.titles.filter((title) => !kind || title.kind === kind)
      : []
  return (
    <main className={styles.home} ref={main} tabIndex={-1}>
      <header className={styles.header}>
        <picture>
          <source media="(max-width: 700px)" srcSet="/brand/hub.svg" />
          <img src="/brand/print.svg" alt="Spool" />
        </picture>
        <nav aria-label="Catalog">
          {(Object.keys(filters) as Filter[]).map((name) => (
            <Button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>
              {name}
            </Button>
          ))}
        </nav>
        <a href="/umbra">Play sample</a>
      </header>
      {state.status === 'loading' && <p role="status">Loading featured titles…</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p>{state.message}</p>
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
          <h1>{filter === 'Home' ? 'Featured titles' : filter}</h1>
          <div className={styles.shelf}>
            {titles.map((title) => (
              <Button key={title.kind + title.tmdbId} onClick={() => setDetails(title)}>
                <Poster title={title} />
              </Button>
            ))}
          </div>
        </>
      )}
      {state.status === 'ready' && state.data.partial && (
        <p role="status">Some titles are unavailable.</p>
      )}
      {details && (
        <dialog aria-labelledby="details-title" ref={showDetails} onClose={() => setDetails(null)}>
          <h2 id="details-title">{details.title}</h2>
          <p>{details.overview ?? 'No synopsis available.'}</p>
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
