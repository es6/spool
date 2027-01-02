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
