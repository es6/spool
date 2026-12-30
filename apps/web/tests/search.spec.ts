import { expect, test, type Page } from '@playwright/test'

const endpoint = '**/api/catalog/search'
const movie = {
  titleType: 'movie',
  tmdbId: 7,
  title: 'North',
  year: 1984,
  overview: 'A winter journey.',
  posterPath: null,
}
const series = { ...movie, titleType: 'series', year: 2024, overview: 'The expedition returns.' }
const featured = { ...movie, logoPath: null, backdrop: null }

test.beforeEach(async ({ page }) => {
  await page.route('**/api/catalog/featured', (route) =>
    route.fulfill({ json: { titles: [featured], partial: false } }),
  )
  await page.route('**/ratings', (route) => route.fulfill({ status: 503 }))
  await page.route('**/external-ids', (route) => route.fulfill({ status: 503 }))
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
  await input.fill(' North\t\u0002Sea ')
  await page.clock.fastForward(1000)
  await expect(page.getByRole('button', { name: /North.*Movie.*1984/i })).toBeVisible()
  expect(phrases).toEqual(['North Sea'])
})

test('the limit counts Unicode characters after trimming', async ({ page }) => {
  await page.clock.install()
  const query = '🌙'.repeat(100)
  const phrases: string[] = []
  await page.route(endpoint, (route) => {
    phrases.push(route.request().postDataJSON().query)
    return route.fulfill({ json: { titles: [] } })
  })
  const input = await openSearch(page)
  await input.fill(query + 'x')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('status')).toContainText('100 characters')
  await page.clock.fastForward(1000)
  expect(phrases).toEqual([])
  await input.fill(' ' + query + ' ')
  await expect(page.getByRole('status')).toContainText('No matches')
  expect(phrases).toEqual([query])
})

test('a second search replaces completed results', async ({ page }) => {
  await page.route(endpoint, (route) => {
    const title = route.request().postDataJSON().query
    return route.fulfill({ json: { titles: [{ ...movie, title }] } })
  })
  const input = await openSearch(page)
  await input.fill('East')
  const east = page.getByRole('button', { name: /East Movie/ })
  await expect(east).toBeVisible()
  await input.fill('West')
  await expect(page.getByRole('button', { name: /West Movie/ })).toBeVisible()
  await expect(east).toHaveCount(0)
})

test('Search suspends rotation and Cancel restores the selected movie', async ({ page }) => {
  await page.clock.install()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const second = { ...featured, tmdbId: 8, title: 'South' }
  await page.route('**/api/catalog/featured', (route) =>
    route.fulfill({ json: { titles: [featured, second], partial: false } }),
  )
  await page.goto('/')
  const movies = page.getByRole('button', { name: 'Movies' })
  await movies.click()
  await page.getByRole('button', { name: 'Next title' }).click()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('button', { name: /North Movie/ })).toBeVisible()
  await page.clock.fastForward(8100)
  await page.getByRole('button', { name: 'Cancel search' }).click()
  await expect(movies).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('South')
  await page.clock.fastForward(8100)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('North')
})

const searchNorth = async (page: Page) => {
  await page.route(endpoint, (route) => route.fulfill({ json: { titles: [movie, series] } }))
  const input = await openSearch(page)
  await input.fill('North')
  await expect(page.getByRole('status')).toHaveText('2 results')
  await expect(input).toBeFocused()
  return input
}

test('movie and series results fit narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const longTitle = { ...movie, title: 'North'.repeat(15), posterPath: '/north.jpg' }
  await page.route('**/north.jpg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"/>',
    }),
  )
  await page.route(endpoint, (route) => route.fulfill({ json: { titles: [longTitle, series] } }))
  const input = await openSearch(page)
  await input.fill('North')
  const result = page.getByRole('button', { name: /North Movie/ })
  await expect(result.locator('img')).toHaveJSProperty('naturalWidth', 342)
  expect(await result.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
})

test('holding Escape closes only details and a second press returns to the header', async ({
  page,
}) => {
  const input = await searchNorth(page)
  const show = page.getByRole('button', { name: /North.*Series.*2024/i })
  await show.press('Enter')
  await expect(page.getByRole('dialog')).toContainText(series.overview)
  await page.keyboard.down('Escape')
  await expect(show).toBeFocused()
  await page.keyboard.down('Escape')
  await page.keyboard.up('Escape')
  await expect(input).toHaveValue('North')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused()
  await expect(input).toHaveCount(0)
})

test('two quick Escape presses close details and search in order', async ({ page }) => {
  const input = await searchNorth(page)
  await page.getByRole('button', { name: /North.*Movie.*1984/i }).press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused()
  await expect(input).toHaveCount(0)
})

test('an immediate selection survives the previous dialog closing', async ({ page }) => {
  await searchNorth(page)
  const film = page.getByRole('button', { name: /North Movie/ })
  const show = page.getByRole('button', { name: /North Series/ })
  const dialog = page.getByRole('dialog')
  await film.click()
  await expect(dialog).toContainText(movie.overview)
  for (const [result, overview] of [
    [film, movie.overview],
    [show, series.overview],
  ] as const) {
    await result.evaluate(async (button: HTMLButtonElement) => {
      const previous = document.querySelector<HTMLDialogElement>('dialog[open]')!
      const closed = new Promise((resolve) =>
        previous.addEventListener('close', resolve, { once: true }),
      )
      previous.requestClose()
      // Flush the dismissal, then select again before the browser delivers the queued close event.
      await Promise.resolve()
      button.focus()
      button.click()
      await closed
    })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(overview)
  }
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(show).toBeFocused()
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('ratings eligibility uses both title type and ID', async ({ page }) => {
  const ratings: string[] = []
  await page.route('**/ratings', (route) => {
    ratings.push(new URL(route.request().url()).pathname)
    return route.fulfill({ status: 503 })
  })
  await searchNorth(page)
  await page.getByRole('button', { name: /North.*Series.*2024/i }).press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
  const lookup = page.waitForResponse('**/api/catalog/movie/7/ratings')
  await page.getByRole('button', { name: /North.*Movie.*1984/i }).press('Enter')
  await lookup
  expect(ratings).toEqual(['/api/catalog/movie/7/ratings'])
})

test('only opening a result looks up IDs and closing cancels the lookup', async ({ page }) => {
  const known = { ...featured, imdbId: 'tt0123456' }
  await page.route('**/api/catalog/featured', (route) =>
    route.fulfill({ json: { titles: [known], partial: false } }),
  )
  const requests: string[] = []
  await page.route('**/external-ids', (route) => {
    requests.push(new URL(route.request().url()).pathname)
  })
  await searchNorth(page)
  expect(requests).toEqual([])
  const pending = page.waitForRequest('**/external-ids')
  await page.getByRole('button', { name: /North.*Series.*2024/i }).click()
  const request = await pending
  await expect(page.getByRole('dialog')).toContainText(series.overview)
  const cancelled = page.waitForEvent('requestfailed', {
    predicate: (failed) => failed === request,
    timeout: 4000,
  })
  await page.keyboard.press('Escape')
  await cancelled
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.route('**/ratings', (route) =>
    route.fulfill({ json: { titleType: 'movie', tmdbId: 7, imdb: { value: 8, votes: 42 } } }),
  )
  await page.getByRole('button', { name: /North.*Movie.*1984/i }).click()
  await expect(page.getByRole('link', { name: /IMDb/ })).toHaveAttribute(
    'href',
    'https://www.imdb.com/title/tt0123456/',
  )
  expect(requests).toEqual(['/api/catalog/series/7/external-ids'])
})

test('a late IMDb ID links the existing score without requesting it again', async ({ page }) => {
  let lookups = 0
  await page.route('**/ratings', (route) => {
    lookups++
    return route.fulfill({ json: { titleType: 'movie', tmdbId: 7, imdb: { value: 8, votes: 42 } } })
  })
  await page.route('**/api/catalog/movie/7/external-ids', async (route) => {
    await page.getByText('8.0 / 10').waitFor()
    await route.fulfill({ json: { titleType: 'movie', tmdbId: 7, imdbId: 'tt0123456' } })
  })
  await searchNorth(page)
  await page.getByRole('button', { name: /North.*Movie.*1984/i }).click()
  await expect(page.getByRole('link', { name: /IMDb/ })).toHaveAttribute(
    'href',
    'https://www.imdb.com/title/tt0123456/',
  )
  expect(lookups).toBe(1)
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
  await expect(page.getByRole('status')).toContainText(
    'No matches found. Try a different title or check the spelling.',
  )
  await expect(input).toHaveValue('Nowhere')
})

test('setup failures tell viewers when the host needs to act', async ({ page }) => {
  await page.route(endpoint, (route) =>
    route.fulfill({ status: 503, json: { code: 'catalog_token_rejected' } }),
  )
  const input = await openSearch(page)
  await input.fill('North')
  await expect(page.getByRole('alert')).toHaveText('The catalog needs attention from your host.')
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0)
})

test('the server decides ratings eligibility during a featured outage', async ({ page }) => {
  await page.route('**/api/catalog/featured', (route) => route.fulfill({ status: 503 }))
  await page.route(endpoint, (route) =>
    route.fulfill({ json: { titles: [{ ...movie, tmdbId: 123 }] } }),
  )
  const input = await openSearch(page)
  await input.fill('North')
  const request = page.waitForRequest('**/api/catalog/movie/123/ratings')
  await page.getByRole('button', { name: /North Movie/ }).click()
  await request
})
