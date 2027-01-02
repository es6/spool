import { test, expect, type Page } from '@playwright/test'
import { serveTone } from './audibleFixture'

const start = async (page: Page) => {
  await page.goto('/umbra')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const video = page.locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0)
  return video
}

test('transport controls keep the same video and display the cue at the committed seek', async ({
  page,
}) => {
  const video = await start(page)
  const original = await video.elementHandle()
  await page.getByRole('button', { name: 'Pause' }).click()
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 0
  })
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click()
  await expect(page.getByText('Sunlight narrows to a crescent.')).toBeVisible()
  await page.getByRole('button', { name: 'Back 10 seconds' }).click()
  await expect(video).toHaveJSProperty('currentTime', 0)
  expect(await video.evaluate((v, first) => v === first, original)).toBe(true)
})

test('captions stay on the picture when the player is letterboxed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await start(page)
  const cue = page.locator('[data-lines]')
  await expect(cue).toHaveCSS('font-size', '32px')
  await expect(cue).toHaveCSS('font-weight', '700')
  await expect(cue).toHaveCSS('text-shadow', 'rgb(0, 0, 0) 0px 0px 7px')
  await expect(cue).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

  await page.setViewportSize({ width: 320, height: 568 })
  await expect(cue).toHaveCSS('font-size', '14px')
  // The 180px picture ends at y=374. Keep the last line 18px above it.
  await expect(cue).toHaveCSS('bottom', '212px')
})

test('drag previews without moving the bookmark until release', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  const before = await video.evaluate((v: HTMLVideoElement) => v.currentTime)
  const slider = page.getByRole('slider', { name: 'Playback position' })
  const box = await slider.boundingBox()
  if (!box) {
    throw new Error('Timeline missing')
  }
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2)
  await expect(slider).toHaveAttribute('aria-valuetext', '0:14')
  await expect(video).toHaveJSProperty('currentTime', before)
  await page.mouse.up()
  await expect(page.getByText('Light returns on the opposite edge.')).toBeVisible()
  await page.getByRole('button', { name: 'Show total duration' }).click()
  await expect(page.getByRole('button', { name: 'Show remaining time' })).toHaveText('0:24')
  await page.getByRole('button', { name: 'Back to Umbra' }).click()
  const resume = page.getByRole('button', { name: /^Resume/ })
  await expect(resume).toBeFocused()
  await resume.click()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(14)
})

test('fullscreen contains the controls and exits to the playing element', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('button', { name: 'Enter fullscreen' }).click()
  await page.keyboard.press('Space')
  await expect(video).toHaveJSProperty('paused', true)
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  await expect(video).toHaveJSProperty('paused', false)
})

test('an audible test source responds to unmute, slider and mute', async ({ page }) => {
  await serveTone(page)
  const video = await start(page)
  await page.getByRole('button', { name: 'Unmute' }).click()
  await expect(video).toHaveJSProperty('muted', false)
  await expect
    .poll(() =>
      video.evaluate(
        (v) =>
          (v as HTMLVideoElement & { webkitAudioDecodedByteCount: number })
            .webkitAudioDecodedByteCount,
      ),
    )
    .toBeGreaterThan(0)
  const slider = page.getByRole('slider', { name: 'Volume' })
  await expect(slider).toHaveValue('100')
  await slider.press('ArrowLeft')
  await expect(video).toHaveJSProperty('volume', 0.99)
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await expect(video).toHaveJSProperty('muted', true)
})

test('native controls and Back remain available without the custom cue API', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'VTTCue', { value: undefined }))
  const video = await start(page)
  await expect(video).toHaveJSProperty('controls', true)
  await page.getByRole('button', { name: 'Umbra' }).click()
  await expect(video).toHaveCount(0)
})

test('slow media shows feedback until playback starts', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/fixture/backup.mp4', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/umbra')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('video')).toBeAttached()
  await expect(page.getByRole('status')).toContainText('Loading video')
  release()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveCount(0)
})

test('caption failure leaves shortcuts working and speed options clear at phone width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route('**/umbra.en.vtt', (route) => route.fulfill({ status: 404 }))
  await page.goto('/umbra')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.getByRole('button', { name: 'English captions' }).click()
  await page.getByRole('button', { name: 'One line' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('English captions could not load')
  await expect(page.getByRole('button', { name: 'English captions unavailable' })).toBeDisabled()
  await page.keyboard.press('m')
  await expect(page.locator('video')).toHaveJSProperty('muted', false)
  await page.getByRole('button', { name: 'Playback speed' }).click()
  const menu = await page.getByRole('group', { name: 'Speed' }).boundingBox()
  const message = await alert.boundingBox()
  if (!menu || !message) {
    throw new Error('Missing speed menu or caption error')
  }
  expect(message.y).toBeGreaterThan(menu.y + menu.height)
})

test('a slow lookup shows feedback only after the fast-start window and Back cancels it', async ({
  page,
}) => {
  await page.clock.install()
  await page.route('**/api/playback/umbra', () => {})
  await page.goto('/umbra')
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)))
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('status')).toHaveCount(0)
  await page.clock.fastForward(350)
  await expect(page.getByRole('status')).toContainText('Loading video')
  await page.getByRole('button', { name: 'Back to Umbra' }).click()
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused()
  await expect(page.getByRole('status')).toHaveCount(0)
})
