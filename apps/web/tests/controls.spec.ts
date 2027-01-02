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
    // A second contact can release its implicit capture before the drag ends.
    const secondary = { pointerType: 'touch', pointerId: 99, isPrimary: false }
    await slider.dispatchEvent('pointerdown', secondary)
    await slider.dispatchEvent('pointerup', secondary)
    await slider.dispatchEvent('lostpointercapture', secondary)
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

test('unmuting genuine zero volume starts quietly regardless of the mute flag', async ({
  page,
}) => {
  const video = await start(page)
  for (const muted of [true, false]) {
    await video.evaluate((v: HTMLVideoElement, muted) => {
      v.volume = 0
      v.muted = muted
    }, muted)
    await page.keyboard.press('m')
    await expect(video).toHaveJSProperty('muted', false)
    await expect(video).toHaveJSProperty('volume', 0.1)
  }
})

test('a blocked play request explains how to retry and clears on playback', async ({ page }) => {
  await page.clock.install()
  const video = await start(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  await video.evaluate((video: HTMLVideoElement) => {
    let attempts = 0
    const play = video.play
    video.play = () => {
      if (++attempts === 2) {
        video.play = play
      }
      return Promise.reject(new DOMException('', 'NotAllowedError'))
    }
  })
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await play.click()
  await expect(page.getByRole('alert')).toHaveText('Playback was blocked. Press Play to try again.')
  await page.clock.fastForward(3000)
  await play.click()
  await page.clock.fastForward(1500)
  await expect(page.getByRole('alert')).toBeVisible()
  await play.click()
  await expect(video).toHaveJSProperty('paused', false)
  await expect(page.getByRole('alert')).toHaveCount(0, { timeout: 1000 })
})

test('landscape scrubbing leaves the active cue readable', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  const video = await start(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 8
  })
  const cue = page.getByText('Sunlight narrows to a crescent.')
  await expect(cue).toBeVisible()
  const slider = page.getByRole('slider', { name: 'Playback position' })
  await slider.hover()
  const preview = page.locator('span[aria-hidden="true"]').filter({ hasText: /^0:\d\d$/ })
  await expect(preview).toBeVisible()
  const captionBox = await cue.boundingBox()
  const previewBox = await preview.boundingBox()
  if (!captionBox || !previewBox) {
    throw new Error('Missing caption or preview')
  }
  expect(captionBox.y + captionBox.height).toBeLessThan(previewBox.y)
})

test('wide time previews stay inside both ends of the timeline', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await start(page)
  await page.getByRole('button', { name: 'Pause' }).click()
  const slider = page.getByRole('slider', { name: 'Playback position' })
  const rail = await slider.boundingBox()
  if (!rail) {
    throw new Error('Missing timeline')
  }
  for (const [x, label] of [
    [1, '0:00'],
    [rail.width - 1, '0:23'],
  ] as const) {
    await slider.hover({ position: { x, y: rail.height / 2 } })
    const preview = page.locator('span[aria-hidden="true"]').filter({ hasText: /^0:\d\d$/ })
    await expect(preview).toHaveText(label)
    const box = await preview.boundingBox()
    if (!box) {
      throw new Error('Missing preview')
    }
    expect(box.x).toBeGreaterThanOrEqual(rail.x - 0.5)
    expect(box.x + box.width).toBeLessThanOrEqual(rail.x + rail.width + 0.5)
  }
})

test('fullscreen denial leaves inline playback available', async ({ page }) => {
  const video = await start(page)
  await page.getByRole('main').evaluate((stage) => {
    stage.requestFullscreen = () => Promise.reject(new TypeError())
  })
  await page.keyboard.press('f')
  await expect(page.getByRole('alert')).toHaveText('Fullscreen could not be changed.')
  await expect(video).toHaveJSProperty('paused', false)
  await expect(page.getByRole('button', { name: 'Enter fullscreen' })).toBeVisible()
})

test('idle hiding resumes after dismissing a menu or dialog and leaving its trigger', async ({
  page,
}) => {
  await page.clock.install()
  const video = await start(page)
  const slider = page.getByRole('slider', { name: 'Playback position' })
  for (const name of ['Playback speed', 'Playback details']) {
    await page.getByRole('button', { name }).click()
    await page.clock.fastForward(3000)
    await expect(slider).toHaveCSS('pointer-events', 'auto')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name })).toBeFocused()
    await page.mouse.move(640, 360)
    await video.focus()
    await page.clock.fastForward(3000)
    await expect(slider).toHaveCSS('pointer-events', 'none')
    await page.mouse.move(650, 360)
  }
})
