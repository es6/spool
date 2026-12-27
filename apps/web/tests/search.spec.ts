import { expect, test, type Page } from '@playwright/test'

const endpoint = '**/api/catalog/search'
const movie = {
  kind: 'movie',
  tmdbId: 7,
  title: 'North',
  year: 1984,
  overview: 'A winter journey.',
  posterPath: null,
}
const series = { ...movie, kind: 'series', year: 2024, overview: 'The expedition returns.' }
const featured = { ...movie, logoPath: null, backdrop: null }

test.beforeEach(async ({ page }) => {
  await page.route('**/api/catalog/featured', (route) =>
    route.fulfill({ json: { titles: [featured], partial: false } }),
  )
  await page.route('**/ratings', (route) => route.fulfill({ status: 503 }))
})

const openSearch = async (page: Page) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Search', exact: true }).press('Enter')
  const input = page.getByRole('searchbox')
  await expect(input).toBeFocused()
  return input
}

test('a rapid edit sends only the final trimmed phrase', async ({ page }) => {
  const phrases: string[] = []
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.route(endpoint, (route) => {
    phrases.push(route.request().postDataJSON().query)
    return route.fulfill({ json: { titles: [movie] } })
  })
  const input = await openSearch(page)
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'))
  await input.fill('   ')
  await page.clock.fastForward(1000)
  await input.fill('Nor')
  await input.fill(' North\tSea ')
  await page.clock.fastForward(1000)
  await expect(page.getByRole('button', { name: /North.*Movie.*1984/i })).toBeVisible()
  expect(phrases).toEqual(['North Sea'])
})

test('a second search replaces completed results and Cancel restores the selected movie', async ({
  page,
}) => {
  const second = { ...featured, tmdbId: 8, title: 'South' }
  await page.route('**/api/catalog/featured', (route) =>
    route.fulfill({ json: { titles: [featured, second], partial: false } }),
  )
  await page.route(endpoint, (route) => {
    const title = route.request().postDataJSON().query
    return route.fulfill({ json: { titles: [{ ...movie, title }] } })
  })
  await page.goto('/')
  const movies = page.getByRole('button', { name: 'Movies' })
  await movies.click()
  await page.getByRole('button', { name: 'Next title' }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('button', { name: /North Movie/ })).toBeVisible()
  const input = page.getByRole('searchbox')
  await input.fill('East')
  const east = page.getByRole('button', { name: /East Movie/ })
  await expect(east).toBeVisible()
  await input.fill('West')
  await expect(page.getByRole('button', { name: /West Movie/ })).toBeVisible()
  await expect(east).toHaveCount(0)
  await page.getByRole('button', { name: 'Cancel search' }).click()
  await expect(movies).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('South')
})

test('Escape returns to the right result and then to the header on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.route(endpoint, (route) => route.fulfill({ json: { titles: [movie, series] } }))
  const ratings: string[] = []
  await page.route('**/ratings', (route) => {
    ratings.push(new URL(route.request().url()).pathname)
    return route.fulfill({ status: 503 })
  })
  const input = await openSearch(page)
  await input.fill('North')
  const show = page.getByRole('button', { name: /North.*Series.*2024/i })
  await show.press('Enter')
  await expect(page.getByRole('dialog')).toContainText(series.overview)
  await page.keyboard.press('Escape')
  await expect(show).toBeFocused()
  await expect(input).toHaveValue('North')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
  const lookup = page.waitForResponse('**/api/catalog/movie/7/ratings')
  await page.getByRole('button', { name: /North.*Movie.*1984/i }).press('Enter')
  await lookup
  expect(ratings).toEqual(['/api/catalog/movie/7/ratings'])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused()
  await expect(input).toHaveCount(0)
})

test('a new phrase cancels an unfinished search and clearing hides its results', async ({
  page,
}) => {
  await page.route(endpoint, (route) => {
    if (route.request().postDataJSON().query === 'North') {
      return route.fulfill({ json: { titles: [movie] } })
    }
  })
  const input = await openSearch(page)
  const pending = page.waitForRequest(endpoint)
  await input.fill('South')
  const first = await pending
  const cancelled = page.waitForEvent('requestfailed', {
    predicate: (request) => request === first,
    timeout: 4000,
  })
  await input.fill(' North ')
  await cancelled
  const result = page.getByRole('button', { name: /North.*Movie.*1984/i })
  await expect(result).toBeVisible()
  await input.clear()
  await expect(result).toHaveCount(0)
})

test('search can recover even when the featured catalog is down', async ({ page }) => {
  await page.route('**/api/catalog/featured', (route) => route.fulfill({ status: 503 }))
  await page.route(endpoint, (route) => route.fulfill({ json: { titles: [] } }))
  await page.route(endpoint, (route) => route.fulfill({ status: 503 }), { times: 1 })
  const input = await openSearch(page)
  await input.fill('Nowhere')
  await page.getByRole('button', { name: 'Retry' }).press('Enter')
  await expect(input).toBeFocused()
  await expect(page.getByRole('status')).toContainText(/no .*found|no results|no matches/i)
  await expect(input).toHaveValue('Nowhere')
})
