import { expect, test } from '@playwright/test'
import { selection, type Title } from '../src/catalog/featured'

const movie: Title = {
  kind: 'movie',
  tmdbId: 7,
  title: 'North',
  overview: 'A winter journey.',
  posterPath: null,
  logoPath: null,
  backdrop: null,
}
const series: Title = { ...movie, kind: 'series', title: 'South' }
const catalog = '**/api/catalog/featured'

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
  await info.press('Enter')
  await expect(page.getByRole('dialog', { name: 'South' })).toBeVisible()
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
