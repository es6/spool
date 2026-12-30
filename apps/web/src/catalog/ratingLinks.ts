import { titleKey, type Title } from './title'
const rottenTomatoesPaths: Partial<Record<string, string>> = {
  'movie:693134': 'm/dune_part_two',
  'movie:157336': 'm/interstellar_2014',
  'movie:1184918': 'm/the_wild_robot',
  'series:95396': 'tv/severance',
  'series:126308': 'tv/shogun_2024',
  'series:94605': 'tv/arcane_league_of_legends',
}
export const getRatingLinks = (title: Title, imdbId: string | null) => {
  const path = rottenTomatoesPaths[titleKey(title)]
  return {
    letterboxd:
      title.titleType === 'movie' ? `https://letterboxd.com/tmdb/${title.tmdbId}` : undefined,
    imdb: imdbId ? `https://www.imdb.com/title/${imdbId}/` : undefined,
    rottenTomatoes: path ? `https://www.rottentomatoes.com/${path}` : undefined,
  }
}
