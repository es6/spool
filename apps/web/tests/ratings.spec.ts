import { expect, test } from '@playwright/test'
import { parseRatings } from '../src/catalog/titleRatings'
const movie = {
  kind: 'movie',
  tmdbId: 7,
  title: 'North',
  overview: 'A winter journey.',
  posterPath: null,
  logoPath: null,
  backdrop: null,
}
const series = {
  ...movie,
  kind: 'series',
  title: 'South',
  overview: 'A summer voyage.',
}
const catalog = '**/api/catalog/featured'
const movieRatings = {
  kind: 'movie',
  tmdbId: 7,
  letterboxd: { value: 4.4, votes: 135 },
  imdb: { value: 8.4, votes: 42 },
  rottenTomatoes: { value: 92, votes: 25 },
}

test('scores for another kind or ID are discarded even when the ratings are valid', () => {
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
    await page.setViewportSize({ width: 320, height: 720 })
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
    await expect(ratings).toContainText(/Letterboxd\s*4\.4\s*\/\s*5/)
    await expect(ratings).toContainText(/IMDb\s*8\.4\s*\/\s*10/)
    await expect(ratings).toContainText(/Rotten Tomatoes\s*92%/)
    expect(requests).toEqual(['/api/catalog/movie/7/ratings'])
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused()
    expect(await ratings.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(info).toBeFocused()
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
    await expect(ratings).not.toContainText(/Letterboxd|IMDb/)
  })

  test('leaving a movie cancels the lookup before viewing a series with the same ID', async ({
    page,
  }) => {
    await page.route(movieScores, () => {})
    await page.route(seriesScores, (route) =>
      route.fulfill({ json: { ...movieRatings, kind: 'series', letterboxd: null } }),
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
    await expect(ratings).toContainText('IMDb')
    await expect(ratings).not.toContainText('Letterboxd')
  })
})
