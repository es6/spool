import { getBackdropSrcSet } from '../src/catalog/artwork'
import { expect, test, type Page } from '@playwright/test'
import { selection } from '../src/catalog/featured'

const movie = {
  titleType: 'movie',
  tmdbId: 7,
  title: 'North',
  overview: 'A winter journey.',
  posterPath: null,
  logoPath: null,
  backdrop: null,
}
const series = { ...movie, titleType: 'series', title: 'South' }
const catalog = '**/api/catalog/featured'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/catalog/*/*/ratings', (route) => route.fulfill({ status: 503 }))
})

test('artwork accepts only TMDB file paths', () => {
  const unsafe = { ...movie, logoPath: '//other.example/image.png' }
  expect(selection.safeParse({ titles: [unsafe], partial: false }).success).toBe(false)
})

const openSelection = async (page: Page, partial = false) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [movie, series], partial } }),
  )
  await page.goto('/')
}

test('partial results fit narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await openSelection(page, true)
  await expect(page.getByRole('status')).toContainText('unavailable')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
})

test('an empty filter still explains a partial catalog', async ({ page }) => {
  await page.route(catalog, (route) => route.fulfill({ json: { titles: [movie], partial: true } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Series' }).click()
  await expect(page.getByRole('status')).toContainText('Some titles are unavailable.')
  await expect(page.getByRole('button', { name: 'More info' })).toHaveCount(0)
})

test('keyboard focus survives the last arrow and returns from details', async ({ page }) => {
  await openSelection(page)
  await expect(page.getByLabel('Previous title')).toHaveCount(0)
  await page.getByLabel('Next title').press('Enter')
  await expect(page.getByLabel('Show South')).toBeFocused()
  await expect(page.getByLabel('Next title')).toHaveCount(0)
  const info = page.getByRole('button', { name: 'More info' })
  await info.press('Enter')
  await expect(page.getByRole('dialog', { name: 'South' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(info).toBeFocused()
})

test('filtering distinguishes a movie and a series with the same ID', async ({ page }) => {
  await openSelection(page)
  await page.getByRole('button', { name: 'Series' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('South')
  await page.getByRole('button', { name: 'Movies' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('North')
  await expect(page.getByLabel('Resume rotation')).toHaveCount(0)
})

test('catalog failures keep server diagnostics out of the viewer alert', async ({ page }) => {
  await page.route(catalog, (route) =>
    route.fulfill({ status: 503, json: { code: 'catalog_client_initialization_failed' } }),
  )
  await page.goto('/')
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('needs attention from your host')
  await expect(alert).not.toContainText(/server|configuration|client|token|TMDB/i)
  await expect(alert.getByRole('button', { name: 'Retry' })).toBeVisible()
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
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('alert')).not.toContainText(/token|TMDB/i)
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

const openRotatingShowcase = async (page: Page) => {
  await page.clock.install()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [movie, series], partial: false } }),
  )
  await page.goto('/')
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('North')
  return heading
}

test('rotation stops while the viewer reads details', async ({ page }) => {
  const heading = await openRotatingShowcase(page)
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('South')
  await page.getByRole('button', { name: 'More info' }).click()
  await page.clock.fastForward(8100)
  await page.keyboard.press('Escape')
  await expect(heading).toHaveText('South')
})

test('a hidden tab gets a fresh rotation interval when it becomes visible', async ({ page }) => {
  const heading = await openRotatingShowcase(page)
  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)

  await page.clock.fastForward(6000)
  await setHidden(true)
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('North')
  await setHidden(false)
  await page.clock.fastForward(3000)
  await expect(heading).toHaveText('North')
  await page.clock.fastForward(5100)
  await expect(heading).toHaveText('South')
})

test('motion preference changes preserve a deliberate pause', async ({ page }) => {
  const heading = await openRotatingShowcase(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByLabel('Resume rotation')).toBeVisible()
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('North')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByLabel('Pause rotation').click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('North')
  await expect(page.getByLabel('Resume rotation')).toBeVisible()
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

test('a small backdrop only offers the original, without upscaling', () => {
  expect(getBackdropSrcSet({ path: '/scene.jpg', width: 600 })).toBe(
    'https://image.tmdb.org/t/p/original/scene.jpg 600w',
  )
})

test('a backdrop matching a preset width offers that width only once', () => {
  expect(getBackdropSrcSet({ path: '/scene.jpg', width: 1280 })).toBe(
    'https://image.tmdb.org/t/p/w780/scene.jpg 780w, https://image.tmdb.org/t/p/original/scene.jpg 1280w',
  )
})

test('keyboard focus holds the selected title until it leaves the showcase', async ({ page }) => {
  const heading = await openRotatingShowcase(page)
  const sample = page.getByRole('link', { name: 'Play sample' })
  await sample.focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'More info' })).toBeFocused()
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('North')
  await page.keyboard.press('Shift+Tab')
  await expect(sample).toBeFocused()
  await page.clock.fastForward(8100)
  await expect(heading).toHaveText('South')
})
test('malformed titles show a recoverable error', async ({ page }) => {
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [{ ...movie, titleType: 'person' }], partial: false } }),
  )
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Please try again')
})
