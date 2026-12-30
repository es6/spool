import { expect, test } from '@playwright/test'
import { titleSchema } from '../src/catalog/title'
import { parseRatings } from '../src/catalog/titleRatings'
const movie = {
  titleType: 'movie',
  tmdbId: 7,
  title: 'North',
  overview: 'A winter journey.',
  posterPath: null,
  logoPath: null,
  backdrop: null,
}
const series = {
  ...movie,
  titleType: 'series',
  imdbId: 'tt0123456',
  title: 'South',
  overview: 'A summer voyage.',
}
const catalog = '**/api/catalog/featured'
const movieRatings = {
  titleType: 'movie',
  tmdbId: 7,
  letterboxd: { value: 4.4, votes: 135 },
  imdb: { value: 8.4, votes: 42 },
  rottenTomatoes: { value: 60, votes: 25 },
}

test('IMDb title IDs require tt and at least seven ASCII digits', () => {
  for (const imdbId of ['tt0073195', 'tt15239678', 'tt123456789']) {
    expect(titleSchema.parse({ ...movie, imdbId }).imdbId).toBe(imdbId)
  }
  for (const imdbId of ['nm0073195', 'tt123456', 'tt123456/', 'tt0073195?foo']) {
    expect(titleSchema.parse({ ...movie, imdbId }).imdbId).toBeNull()
  }
})

test('scores for another title type or ID are discarded even when the ratings are valid', () => {
  expect(parseRatings(movieRatings, 'series', 7)).toBeNull()
  expect(parseRatings(movieRatings, 'movie', 8)).toBeNull()
})

test.describe('title ratings', () => {
  const movieScores = '**/api/catalog/movie/7/ratings'
  const seriesScores = '**/api/catalog/series/7/ratings'

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route(catalog, (route) =>
      route.fulfill({ json: { titles: [movie, series], partial: false } }),
    )
  })

  test('only opening details requests scores and each source keeps its scale', async ({ page }) => {
    const requests: string[] = []
    await page.route('**/ratings', (route) => {
      requests.push(new URL(route.request().url()).pathname)
      return route.fulfill({ json: movieRatings })
    })
    await page.goto('/')
    const info = page.getByRole('button', { name: 'More info' })
    await expect(info).toBeVisible()
    expect(requests).toEqual([])
    await info.press('Enter')
    const ratings = page.getByLabel('Ratings', { exact: true })
    await expect(ratings.getByRole('link', { name: /Letterboxd.*4\.4 \/ 5/ })).toHaveAttribute(
      'href',
      'https://letterboxd.com/tmdb/7',
    )
    await expect(ratings.getByRole('listitem')).toHaveText(['4.4 / 5', '8.4 / 10', '60%'])
    await expect(ratings.getByAltText('IMDb')).toBeVisible()
    await expect(ratings.getByRole('link', { name: /IMDb/ })).toHaveCount(0)
    await expect(ratings.getByAltText('Rotten Tomatoes, Fresh')).toBeVisible()
    await expect(ratings.getByRole('link', { name: /Rotten Tomatoes/ })).toHaveCount(0)
    expect(requests).toEqual(['/api/catalog/movie/7/ratings'])
  })

  test('scores fit a narrow dialog without displacing keyboard focus', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    await page.route(movieScores, (route) => route.fulfill({ json: movieRatings }))
    await page.goto('/')
    await page.getByRole('button', { name: 'More info' }).press('Enter')
    const ratings = page.getByLabel('Ratings', { exact: true })
    await expect(ratings).toBeVisible()
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused()
    expect(await ratings.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  })

  test('IMDb and the 59% Rotten splat link to the matching film', async ({ page }) => {
    const dune = { ...movie, title: 'Dune: Part Two', tmdbId: 693134, imdbId: 'tt15239678' }
    await page.route(catalog, (route) =>
      route.fulfill({ json: { titles: [dune], partial: false } }),
    )
    await page.route('https://image.tmdb.org/**', (route) => route.abort())
    await page.route('**/api/catalog/movie/693134/ratings', (route) =>
      route.fulfill({
        json: {
          ...movieRatings,
          tmdbId: dune.tmdbId,
          rottenTomatoes: { value: 59, votes: 100 },
        },
      }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'More info' }).click()
    const rating = page.getByRole('link', { name: /Rotten Tomatoes, Rotten.*59%/ })
    await expect(rating).toHaveAttribute('href', 'https://www.rottentomatoes.com/m/dune_part_two')
    await expect(page.getByRole('link', { name: /IMDb.*8\.4 \/ 10/ })).toHaveAttribute(
      'href',
      'https://www.imdb.com/title/tt15239678/',
    )
  })

  test('a malformed IMDb ID leaves the score visible without a link', async ({ page }) => {
    const invalid = { ...movie, imdbId: 'tt1234567/other' }
    await page.route(catalog, (route) =>
      route.fulfill({ json: { titles: [invalid], partial: false } }),
    )
    await page.route(movieScores, (route) => route.fulfill({ json: movieRatings }))
    await page.goto('/')
    await page.getByRole('button', { name: 'North', exact: true }).click()
    const ratings = page.getByLabel('Ratings', { exact: true })
    await expect(ratings).toContainText('8.4 / 10')
    await expect(ratings.getByRole('link', { name: /IMDb/ })).toHaveCount(0)
  })

  test('unavailable ratings leave the synopsis and close control usable', async ({ page }) => {
    await page.route(seriesScores, (route) => route.fulfill({ status: 503 }))
    await page.goto('/')
    const unavailable = page.waitForResponse(seriesScores)
    await page.getByRole('button', { name: 'South', exact: true }).click()
    await unavailable
    await expect(page.getByRole('dialog')).toContainText(series.overview)
    await expect(page.getByLabel('Ratings', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused()
  })
  test('a series links to IMDb and leaves Letterboxd as plain text', async ({ page }) => {
    await page.route(seriesScores, (route) =>
      route.fulfill({ json: { ...movieRatings, titleType: 'series' } }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'South', exact: true }).click()
    const ratings = page.getByLabel('Ratings', { exact: true })
    await expect(ratings.getByAltText('Letterboxd')).toBeVisible()
    await expect(ratings).toContainText('4.4 / 5')
    await expect(ratings.getByRole('link', { name: /Letterboxd/ })).toHaveCount(0)
    await expect(ratings.getByRole('link', { name: /IMDb/ })).toHaveAttribute(
      'href',
      'https://www.imdb.com/title/tt0123456/',
    )
  })
  test('an invalid Letterboxd score leaves a real zero percent visible', async ({ page }) => {
    await page.route(movieScores, (route) =>
      route.fulfill({
        json: {
          ...movieRatings,
          letterboxd: { value: 8.8, votes: 135 },
          imdb: null,
          rottenTomatoes: { value: 0, votes: 10 },
        },
      }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'North', exact: true }).click()
    const ratings = page.getByLabel('Ratings', { exact: true })
    await expect(ratings).toContainText('0%')
    await expect(ratings.getByRole('listitem')).toHaveCount(1)
    await expect(ratings.getByAltText('Rotten Tomatoes, Rotten')).toBeVisible()
  })

  test('leaving a movie cancels the lookup before viewing a series with the same ID', async ({
    page,
  }) => {
    await page.route(movieScores, () => {})
    await page.route(seriesScores, (route) =>
      route.fulfill({ json: { ...movieRatings, titleType: 'series', letterboxd: null } }),
    )
    await page.goto('/')
    const loading = page.waitForRequest(movieScores)
    await page.getByRole('button', { name: 'North', exact: true }).click()
    const request = await loading
    await expect(page.getByRole('dialog')).toContainText(movie.overview)
    const cancelled = page.waitForEvent('requestfailed', {
      predicate: (failed) => failed === request,
      timeout: 4000,
    })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'South', exact: true }).click()
    await cancelled
    const ratings = page.getByLabel('Ratings', { exact: true })
    await expect(ratings.getByAltText('IMDb')).toBeVisible()
    await expect(ratings.getByAltText('Letterboxd')).toHaveCount(0)
  })
})
