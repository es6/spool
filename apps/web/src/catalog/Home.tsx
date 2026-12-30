import { useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { useFeatured } from './featured'
import { titleKey, type Title, type TitleType } from './title'
import { FeaturedCatalog } from './FeaturedCatalog'
import { CatalogSearch } from './CatalogSearch'
import { Search } from 'lucide-react'
import { TitleDetails } from './TitleDetails'
import { useTitleDetails } from './useTitleDetails'
import styles from './Home.module.css'

export interface Filter {
  id: TitleType | 'home'
  label: string
}
const home: Filter = { id: 'home', label: 'Home' }
const filters: Filter[] = [
  home,
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'Series' },
]

export const Home = () => {
  const { state, retry } = useFeatured()
  const [filter, setFilter] = useState(home)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchButton = useRef<HTMLButtonElement>(null)
  const main = useRef<HTMLElement>(null)
  const featured = state.status === 'ready' ? state.data.titles : []
  const { details, selectTitle, openSearchResult } = useTitleDetails(featured)
  const cancelSearch = () => {
    setSearchOpen(false)
    searchButton.current?.focus()
  }
  const canRequestRatings = (title: Title) => {
    if (state.status === 'loading') {
      return false
    }
    // Only the server can confirm eligibility when the featured list is incomplete.
    if (state.status === 'error' || state.data.partial) {
      return true
    }
    return featured.some((item) => titleKey(item) === titleKey(title))
  }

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
              aria-pressed={!searchOpen && filter.id === option.id}
              onClick={() => {
                setSearchOpen(false)
                setFilter(option)
              }}
            >
              {option.label}
            </Button>
          ))}
        </nav>

        <div className={styles.actions}>
          <Button
            className={styles.searchButton}
            ref={searchButton}
            aria-label={searchOpen ? 'Cancel search' : 'Search'}
            onClick={() => setSearchOpen(!searchOpen)}
          >
            {searchOpen ? 'Cancel' : <Search size={21} aria-hidden />}
          </Button>
          <a href="/umbra">Play sample</a>
        </div>
      </header>
      {searchOpen && (
        <CatalogSearch featured={featured} onDetails={openSearchResult} onCancel={cancelSearch} />
      )}
      <div hidden={searchOpen}>
        <FeaturedCatalog
          state={state}
          filter={filter}
          suspended={searchOpen || !!details}
          onDetails={selectTitle}
          onRetry={() => {
            main.current?.focus()
            retry()
          }}
        />
      </div>
      {details && (
        <TitleDetails
          title={details}
          showRatings={canRequestRatings(details)}
          onClose={() => selectTitle(null)}
        />
      )}
    </main>
  )
}
