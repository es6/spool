import { expect, test as base } from '@playwright/test'
import { selection, type Title } from '../src/catalog/featured'
import { parseRatings } from '../src/catalog/titleRatings'

const movie = {
  kind: 'movie',
  tmdbId: 7,
  title: 'North',
  overview: 'A winter journey.',
  posterPath: null,
  logoPath: null,
  backdrop: null,
} satisfies Title
const series = {
  ...movie,
  kind: 'series',
  title: 'South',
  overview: 'A summer voyage.',
} satisfies Title
const catalog = '**/api/catalog/featured'
const ratingsRequest = '**/api/catalog/*/*/ratings'
const test = base.extend({
  page: async ({ page }, use) => {
    await page.route(ratingsRequest, (route) => route.fulfill({ status: 503 }))
    await use(page)
  },
})

test('artwork accepts only TMDB file paths', () => {
  const unsafe = { ...movie, logoPath: '//other.example/image.png' }
  expect(selection.safeParse({ titles: [unsafe], partial: false }).success).toBe(false)
})

test('a shared numeric ID keeps movie and series distinct on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [movie, series], partial: true } }),
  )
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('unavailable')
  await expect(page.getByLabel('Previous title')).toHaveCount(0)
  await page.getByLabel('Next title').press('Enter')
  await expect(page.getByLabel('Show South')).toBeFocused()
  await expect(page.getByLabel('Next title')).toHaveCount(0)
  const info = page.getByRole('button', { name: 'More info' })
  const unavailable = page.waitForResponse(ratingsRequest)
  await info.press('Enter')
  expect((await unavailable).status()).toBe(503)
  await expect(page.getByRole('dialog', { name: 'South' })).toBeVisible()
  await expect(page.getByRole('dialog')).toContainText(series.overview)
  await expect(page.getByLabel('Ratings', { exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(info).toBeFocused()
  await page.getByRole('button', { name: 'Movies' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('North')
  await expect(page.getByLabel('Resume rotation')).toHaveCount(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
})

test('client setup failures direct the viewer to server configuration', async ({ page }) => {
  await page.route(catalog, (route) =>
    route.fulfill({ status: 503, json: { code: 'catalog_client_initialization_failed' } }),
  )
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Check the server configuration')
})

test('keyboard retry restores focus and starts rotation', async ({ page }) => {
  await page.clock.install()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [movie, series], partial: false } }),
  )
  await page.route(
    catalog,
    (route) => route.fulfill({ status: 503, json: { code: 'catalog_unconfigured' } }),
    { times: 1 },
  )
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Set the TMDB read token')
  await page.getByRole('button', { name: 'Retry' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'North' })).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
  await page.clock.fastForward(8100)
  await expect(page.getByRole('heading', { name: 'South' })).toBeVisible()
})

test('missing curated images fall back to API artwork and then text', async ({ page }) => {
  const feature = {
    ...movie,
    tmdbId: 157336,
    logoPath: '/logo.png',
    overview: ' ',
    backdrop: { path: '/backup.jpg', width: 1920 },
  }
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [feature], partial: false } }),
  )
  const requested = new Set<string>()
  await page.route('https://image.tmdb.org/**', (route) => {
    requested.add(route.request().url().split('/').pop()!)
    return route.abort()
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('North')
  await expect(page.getByRole('region', { name: 'Featured' }).locator('img')).toHaveCount(0)
  expect(requested).toContain('backup.jpg')
  expect(requested).toContain('logo.png')
  await page.getByRole('button', { name: 'North', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('No synopsis available')
})

test('the player remains reachable during an outage', async ({ page }) => {
  await page.route(catalog, (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
  await page.getByRole('link', { name: 'Play sample' }).click()
  await expect(page.getByRole('heading', { name: 'Umbra' })).toBeVisible()
  await page.getByRole('link', { name: 'Spool home' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
})

test('rotation stops while the viewer reads details', async ({ page }) => {
  await page.clock.install()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [movie, series], partial: false } }),
  )
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('North')
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('South')
  await page.getByRole('button', { name: 'More info' }).click()
  await page.clock.fastForward(8100)
  await page.keyboard.press('Escape')
  await expect(heading).toHaveText('South')
})

test('pausing the showcase survives a filter change', async ({ page }) => {
  await page.clock.install()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const titles = [movie, series, { ...series, tmdbId: 9, title: 'West' }]
  await page.route(catalog, (route) => route.fulfill({ json: { titles, partial: false } }))
  await page.goto('/')
  await page.getByLabel('Pause rotation').click()
  await page.getByRole('button', { name: 'Series' }).click()
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('South')
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('South')
  await page.getByLabel('Resume rotation').press('Enter')
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('West')
})

const movieRatings = {
  kind: 'movie',
  tmdbId: 7,
  letterboxd: { value: 4.4, votes: 135 },
  imdb: { value: 8.4, votes: 42 },
  rottenTomatoes: { value: 60, votes: 25 },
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
    await expect(ratings.getByRole('link', { name: /Letterboxd.*4\.4 \/ 5/ })).toHaveAttribute(
      'href',
      'https://letterboxd.com/tmdb/7',
    )
    await expect(ratings.getByRole('listitem')).toHaveText(['4.4 / 5', '8.4 / 10', '60%'])
    await expect(ratings.getByAltText('IMDb')).toBeVisible()
    await expect(ratings.getByAltText('Rotten Tomatoes, Fresh')).toBeVisible()
    expect(requests).toEqual(['/api/catalog/movie/7/ratings'])
    expect(await ratings.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(info).toBeFocused()
  })

  test('a score just below Fresh links the splat to the matching film', async ({ page }) => {
    const dune = { ...movie, title: 'Dune: Part Two', tmdbId: 693134 }
    await page.route(catalog, (route) =>
      route.fulfill({ json: { titles: [dune], partial: false } }),
    )
    await page.route('https://image.tmdb.org/**', (route) => route.abort())
    await page.route(ratingsRequest, (route) =>
      route.fulfill({
        json: { ...movieRatings, tmdbId: dune.tmdbId, rottenTomatoes: { value: 59, votes: 100 } },
      }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'More info' }).click()
    const rating = page.getByRole('link', { name: /Rotten Tomatoes, Rotten.*59%/ })
    await expect(rating).toHaveAttribute('href', 'https://www.rottentomatoes.com/m/dune_part_two')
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
    await expect(ratings.getByAltText('IMDb')).toBeVisible()
    await expect(ratings.getByAltText('Letterboxd')).toHaveCount(0)
  })
})
