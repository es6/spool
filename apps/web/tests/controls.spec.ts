import { scrubTransition } from '../src/player/scrub'
import { test, expect, type Page } from '@playwright/test'
import { serveTone } from './audibleFixture'
import { clock } from '../src/player/clock'

const start = async (page: Page) => {
  await page.goto('/umbra')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const video = page.locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0)
  return video
}

test('clock rolls over minutes and hours without rounding up', () => {
  expect([0, 59.99, 60, 3599, 3600].map(clock)).toEqual([
    '0:00',
    '0:59',
    '1:00',
    '59:59',
    '1:00:00',
  ])
})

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

test('caption choice survives Back and the menu restores focus', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 8
  })
  const cc = page.getByRole('button', { name: 'English captions' })
  await cc.click()
  await expect(page.getByRole('button', { name: 'One line' })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(cc).toBeFocused()
  await expect(page.getByText('Sunlight narrows to a crescent.')).toBeVisible()
  await cc.click()
  await page.getByRole('button', { name: 'Off', exact: true }).click()
  await expect(page.getByText('Sunlight narrows to a crescent.')).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to Umbra' }).click()
  await page.getByRole('button', { name: /^Resume/ }).click()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0]?.mode))
    .toBe('disabled')
})

test('speed changes the live element without replacing it', async ({ page }) => {
  const video = await start(page)
  const original = await video.elementHandle()
  await page.getByRole('button', { name: 'Playback speed' }).click()
  await page.getByRole('button', { name: '1.5×' }).click()
  await expect(video).toHaveJSProperty('playbackRate', 1.5)
  expect(await video.evaluate((v, first) => v === first, original)).toBe(true)
})

test('a cancelled scrub ignores repeated cancellation and movement until release', () => {
  const drag = scrubTransition({ phase: 'idle' }, { type: 'start', seconds: 4 })
  const cancelled = scrubTransition(drag, { type: 'cancel' })
  expect(cancelled.phase).toBe('cancelled')
  expect(scrubTransition(cancelled, { type: 'cancel' })).toEqual(cancelled)
  expect(scrubTransition(cancelled, { type: 'move', seconds: 10 })).toEqual(cancelled)
  expect(scrubTransition(cancelled, { type: 'release' })).toEqual({ phase: 'idle' })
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

test.describe('narrow touch controls', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: 'reduce' })
  test('a held touch drag stays visible and commits once during playback', async ({ page }) => {
    await page.clock.install()
    const video = await start(page)
    const slider = page.getByRole('slider', { name: 'Playback position' })
    const box = await slider.boundingBox()
    if (!box) {
      throw new Error('Missing timeline')
    }
    const touch = await page.context().newCDPSession(page)
    const point = (fraction: number) => ({
      x: box.x + fraction * box.width,
      y: box.y + box.height / 2,
    })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0.2)] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(0.6)] })
    await expect(slider).toHaveAttribute('aria-valuetext', '0:14')
    await video.evaluate(
      (v) =>
        new Promise<void>((resolve) =>
          v.addEventListener('timeupdate', () => resolve(), { once: true }),
        ),
    )
    await page.clock.fastForward(3300)
    await expect(slider).toHaveCSS('pointer-events', 'auto')
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.getByText('Light returns on the opposite edge.')).toBeVisible()
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(14.4)
  })

  test('touch wakes without pausing and speed choices fit the viewport', async ({ page }) => {
    const video = await start(page)
    const speed = page.getByRole('button', { name: 'Playback speed' })
    await expect(speed).toHaveCSS('pointer-events', 'none')
    const pause = await page.getByRole('button', { name: 'Pause' }).boundingBox()
    if (!pause) {
      throw new Error('Missing transport')
    }
    await page.touchscreen.tap(pause.x + pause.width / 2, pause.y + pause.height / 2)
    await expect(speed).toHaveCSS('pointer-events', 'auto')
    await expect(video).toHaveJSProperty('paused', false)
    await speed.tap()
    const options = page.getByRole('group', { name: 'Speed' })
    await expect(options).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(speed).toBeFocused()
  })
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

test('Escape cancels a held drag and shortcuts still work on the slider', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  const before = await video.evaluate((v: HTMLVideoElement) => v.currentTime)
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.hover()
  await page.mouse.down()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.mouse.move(880, 600)
  await page.mouse.up()
  await expect(video).toHaveJSProperty('currentTime', before)
  await slider.press('ArrowUp')
  await expect(video).toHaveJSProperty('currentTime', before + 10)
  await slider.press('m')
  await expect(video).toHaveJSProperty('muted', false)
  await slider.press('Space')
  await expect(video).toHaveJSProperty('paused', false)
})
test('volume shortcuts start from silence when muted', async ({ page }) => {
  const video = await start(page)
  await page.keyboard.press('ArrowDown')
  await expect(video).toHaveJSProperty('muted', true)
  await page.keyboard.press('ArrowUp')
  await expect(video).toHaveJSProperty('volume', 0.05)
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown']) {
    await page.keyboard.press(key)
  }
  await expect(video).toHaveJSProperty('muted', true)
  await page.keyboard.press('m')
  await expect(video).toHaveJSProperty('volume', 0.05)
})
test('native controls and Back remain available without the custom cue API', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'VTTCue', { value: undefined }))
  const video = await start(page)
  await expect(video).toHaveJSProperty('controls', true)
  await page.getByRole('button', { name: 'Umbra' }).click()
  await expect(video).toHaveCount(0)
})

test('holding a drag outside the timeline keeps controls awake until release', async ({ page }) => {
  await page.clock.install()
  const video = await start(page)
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.hover()
  await page.mouse.down()
  await page.mouse.move(640, 360)
  await page.clock.fastForward(3000)
  await expect(slider).toHaveCSS('pointer-events', 'auto')
  await page.mouse.up()
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(11)
  await page.clock.fastForward(3000)
  await expect(slider).toHaveCSS('pointer-events', 'none')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Back to Umbra' })).toBeFocused()
  await page.clock.fastForward(3000)
  await expect(slider).toHaveCSS('pointer-events', 'auto')
})

test('a pointer seek followed by a shortcut leaves the controls free to hide', async ({ page }) => {
  await page.clock.install()
  const video = await start(page)
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.click()
  await page.keyboard.press('m')
  await expect(video).toHaveJSProperty('muted', false)
  await expect(video).toHaveJSProperty('seeking', false)
  await page.mouse.move(640, 360)
  await page.clock.fastForward(3000)
  await expect(slider).toHaveCSS('pointer-events', 'none')
})

test('dismissing a menu on the video does not pause playback', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('button', { name: 'Playback speed' }).click()
  await video.click()
  await expect(page.getByRole('group', { name: 'Speed' })).toHaveCount(0)
  await expect(video).toHaveJSProperty('paused', false)
})

test('unmute restores the level from before a continuous drag to silence', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('button', { name: 'Unmute' }).click()
  const slider = page.getByRole('slider', { name: 'Volume' })
  await expect(slider).toHaveValue('100')
  const box = await slider.boundingBox()
  if (!box) {
    throw new Error('Missing volume')
  }
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x, box.y + box.height / 2, { steps: 12 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Unmute' }).click()
  await expect(video).toHaveJSProperty('volume', 1)
})

test('unmute restores the previous level after moving the slider to zero', async ({ page }) => {
  const video = await start(page)
  await video.evaluate((v: HTMLVideoElement) => {
    v.volume = 0.3
  })
  await page.getByRole('button', { name: 'Unmute' }).click()
  const slider = page.getByRole('slider', { name: 'Volume' })
  await expect(slider).toHaveValue('30')
  await slider.press('Home')
  await expect(video).toHaveJSProperty('muted', true)
  await page.getByRole('button', { name: 'Unmute' }).click()
  await expect(video).toHaveJSProperty('volume', 0.3)
  await expect(video).toHaveJSProperty('muted', false)
})
