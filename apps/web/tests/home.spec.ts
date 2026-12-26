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
  await page.route(catalog, (route) =>
    route.fulfill({ json: { titles: [movie, series], partial: true } }),
  )
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('unavailable')
  const info = page.getByRole('button', { name: 'South' })
  await info.press('Enter')
  await expect(page.getByRole('dialog', { name: 'South' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(info).toBeFocused()
  await page.getByRole('button', { name: 'Movies' }).click()
  await expect(page.getByRole('button', { name: 'North' })).toBeVisible()
  await expect(info).toHaveCount(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320)
})

test('keyboard retry restores focus', async ({ page }) => {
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
  await expect(page.getByRole('button', { name: 'North' })).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
})

test('the player remains reachable during an outage', async ({ page }) => {
  await page.route(catalog, (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
  await page.getByRole('link', { name: 'Play sample' }).click()
  await expect(page.getByRole('heading', { name: 'Umbra' })).toBeVisible()
  await page.getByRole('link', { name: 'Spool home' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
})
