import { expect, test, type Locator, type Page } from '@playwright/test'
import { actDuringRecovery, playUntilBuffering } from './bufferingFixture'

// Arm before recovery so a slow test runner can't miss the cue, even if Resume replaces the video.
const observeCueAt = async (page: Page, seconds: number) => {
  const observation = await page.evaluateHandle((seconds) => {
    const sample = (player: HTMLVideoElement) => {
      const track = player.querySelector('track')
      const cue = track?.track.activeCues?.[0] as VTTCue | undefined
      return {
        seconds: player.currentTime,
        loaded: track?.readyState === HTMLTrackElement.LOADED,
        mode: track?.track.mode,
        language: track?.track.language,
        text: cue?.text,
        rendered: document.querySelector('[data-lines]')?.textContent,
        synchronized:
          !!cue && cue.startTime <= player.currentTime && player.currentTime < cue.endTime,
      }
    }
    let result: ReturnType<typeof sample> | undefined
    const capture = ({ target }: Event) => {
      if (
        !(target instanceof HTMLVideoElement) ||
        target.seeking ||
        target.paused ||
        target.currentTime < seconds
      ) {
        return
      }
      result = sample(target)
      document.removeEventListener('timeupdate', capture, true)
    }
    document.addEventListener('timeupdate', capture, true)
    return () => result
  }, seconds)

  return async (text: string) => {
    const read = () => observation.evaluate((getResult) => getResult())
    await expect.poll(read).toBeDefined()
    const cue = await read()
    expect(cue, `English cue at ${cue?.seconds}s`).toMatchObject({
      loaded: true,
      mode: 'hidden',
      language: 'en',
      text,
      rendered: text,
      synchronized: true,
    })
  }
}

const expectPlaybackPast = async (video: Locator, seconds: number) => {
  const position = () => video.evaluate((player: HTMLVideoElement) => player.currentTime)
  await expect.poll(position).toBeGreaterThan(seconds)
}

test('delivery resumes on the same source with the next English cue', async ({ page }) => {
  const { video, stoppedAtSeconds, resumeDelivery } = await playUntilBuffering(page)
  await expect(page.getByRole('status')).toContainText('Loading video')
  const originalVideo = await video.elementHandle()
  const source = await video.evaluate((player: HTMLVideoElement) => player.currentSrc)
  expect(source).toMatch(/\/backup\.mp4$/)
  expect(stoppedAtSeconds).toBeLessThan(6.5)

  const expectCue = await observeCueAt(page, 7.5)
  resumeDelivery()
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
  await expect(page.getByRole('status')).toHaveCount(0)
  const sameVideo = await video.evaluate((current, original) => current === original, originalVideo)
  expect(sameVideo).toBe(true)
  await expect(video).toHaveJSProperty('currentSrc', source)
  await expectCue('Sunlight narrows to a crescent.')
})

test('failed delivery stops playback and preserves the resume point', async ({ page }) => {
  const { video, stoppedAtSeconds, failDelivery, restoreDelivery, mediaLoads } =
    await playUntilBuffering(page)
  const source = await video.evaluate((player: HTMLVideoElement) => player.currentSrc)
  const dialog = await openDetails(page)
  const completedWaits = await expectActiveWait(dialog)
  const startup = dialog.getByText(/\d+ ms to first frame/)
  const firstFrame = await startup.innerText()

  await failDelivery()
  const delivery = dialog.getByText('Backup selected (playback interrupted)')
  await expect(delivery).toHaveAttribute('aria-live', 'polite')
  expect(mediaLoads()).toBe(2)
  await expect(startup).toHaveText(firstFrame)
  await expect(completedWaits).toBeVisible()
  await page.keyboard.press('Escape')

  await expect(page.getByRole('alert')).toContainText('Playback interrupted')
  await page.getByRole('button', { name: 'Back to title' }).press('Enter')
  const resume = page.getByRole('button', { name: /^Resume/ })
  await expect(resume).toBeFocused()
  await restoreDelivery()
  const expectCue = await observeCueAt(page, 7.5)
  await resume.press('Enter')
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
  await expect(video).toHaveJSProperty('currentSrc', source)
  const resumedAt = await video.evaluate((player: HTMLVideoElement) => player.played.start(0))
  expect(Math.abs(resumedAt - stoppedAtSeconds)).toBeLessThan(1)
  await expectCue('Sunlight narrows to a crescent.')
})

test('a failed seek keeps the requested position for Resume', async ({ page }) => {
  const { video, failDelivery, restoreDelivery } = await playUntilBuffering(page)
  await video.evaluate((player: HTMLVideoElement) => {
    player.currentTime = 13
  })
  await failDelivery()
  await page.getByRole('button', { name: 'Back to title' }).click()
  const resume = page.getByRole('button', { name: 'Resume 0:13' })
  await expect(resume).toBeFocused()

  await restoreDelivery()
  const expectCue = await observeCueAt(page, 14)
  await resume.click()
  await expectPlaybackPast(video, 13.5)
  await expectCue('Light returns on the opposite edge.')
})

test('a fatal interruption is visible even without startup timing', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(HTMLVideoElement.prototype, 'requestVideoFrameCallback')
  })
  const { failDelivery, mediaLoads } = await playUntilBuffering(page)
  await failDelivery()
  await expect(page.getByRole('alert')).toContainText('Playback interrupted')
  const dialog = await openDetails(page)
  await expect(dialog).toContainText('Measurement unavailable')
  expect(mediaLoads()).toBe(2)
  await expect(dialog).toContainText('Backup selected (playback interrupted)')
})

const openDetails = async (page: Page) => {
  await page.getByRole('button', { name: 'Playback details' }).click()
  return page.getByRole('dialog')
}

const expectActiveWait = async (dialog: Locator) => {
  // Chrome may have already completed a short wait before the forced stall.
  const waiting = dialog.getByText(/^[1-9]\d* waits? · active$/)
  await expect(waiting).toBeVisible()
  await expect(waiting).toHaveAttribute('aria-live', 'polite')
  const count = parseInt(await waiting.innerText())
  return dialog.getByText(count === 1 ? '1 wait' : `${count} waits`, { exact: true })
}

const waitDurations = async (dialog: Locator) => {
  const durations = dialog.getByText(/^\d+ ms$/)
  await expect(durations).toHaveCount(2)
  return {
    total: parseInt(await durations.first().innerText()),
    longest: parseInt(await durations.last().innerText()),
  }
}

test('a completed wait updates the durations and preserves startup time', async ({ page }) => {
  const { video, stoppedAtSeconds, resumeDelivery } = await playUntilBuffering(page)
  const dialog = await openDetails(page)
  const completedWaits = await expectActiveWait(dialog)
  const startup = dialog.getByText(/\d+ ms to first frame/)
  const firstFrame = await startup.innerText()
  const before = await waitDurations(dialog)

  resumeDelivery()
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
  await expect(completedWaits).toBeVisible()
  await expect(startup).toHaveText(firstFrame)

  const after = await waitDurations(dialog)
  const elapsed = after.total - before.total
  expect(elapsed).toBeGreaterThan(0)
  // The UI rounds each duration independently.
  const expectedLongest = Math.max(before.longest, elapsed)
  expect(Math.abs(after.longest - expectedLongest)).toBeLessThanOrEqual(1)
})

test('a seek during playback does not count as buffering', async ({ page }) => {
  await page.goto('/umbra')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const dialog = await openDetails(page)
  const waits = dialog.getByText(/^\d+ waits?$/)
  const beforeSeek = await waits.innerText()

  const video = page.locator('video')
  await video.evaluate((player: HTMLVideoElement) => {
    player.currentTime = 16
  })
  await expectPlaybackPast(video, 16.2)
  await expect(waits).toHaveText(beforeSeek)
})

test('a slow seek shows feedback without adding a wait', async ({ page }) => {
  const { video, resumeDelivery } = await playUntilBuffering(page)
  const dialog = await openDetails(page)
  const completed = await expectActiveWait(dialog)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByRole('status')).toHaveCount(0)
  await page.getByRole('button', { name: 'Forward 10 seconds' }).click()
  await expect(video).toHaveJSProperty('seeking', true)
  await expect(page.getByRole('status')).toHaveText('Loading video…')
  resumeDelivery()
  await expect(video).toHaveJSProperty('seeking', false)
  await expect(page.getByRole('status')).toHaveCount(0)
  await openDetails(page)
  await expect(completed).toBeVisible()
})

test('pausing during buffering closes the wait before more bytes arrive', async ({ page }) => {
  const { video, stoppedAtSeconds, resumeDelivery } = await playUntilBuffering(page)
  const dialog = await openDetails(page)
  const completedWaits = await expectActiveWait(dialog)

  await video.evaluate((player: HTMLVideoElement) => player.pause())
  await expect(completedWaits).toBeVisible()
  const beforeResume = await waitDurations(dialog)

  resumeDelivery()
  await video.evaluate((player: HTMLVideoElement) => player.play())
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
  expect(await waitDurations(dialog)).toEqual(beforeResume)
  await expect(completedWaits).toBeVisible()
})

test('reconnects on the selected source at the interruption', async ({ page }) => {
  const { video, stoppedAtSeconds, failDelivery, mediaLoads } = await playUntilBuffering(page)
  const source = await video.evaluate((player: HTMLVideoElement) => player.currentSrc)
  const original = await video.elementHandle()
  await video.focus()
  const expectCue = await observeCueAt(page, 7.5)
  await failDelivery('healthy retry')
  await expect(video).toBeFocused()
  expect(await video.evaluate((node, old) => node === old, original)).toBe(true)
  await expect.poll(mediaLoads).toBe(2)
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(video).toHaveJSProperty('playbackRate', 2)
  await expect(video).toHaveJSProperty('currentSrc', source)
  const resumedAt = await video.evaluate((player: HTMLVideoElement) => player.played.start(0))
  expect(Math.abs(resumedAt - stoppedAtSeconds)).toBeLessThan(0.2)
  await expectCue('Sunlight narrows to a crescent.')
})

test('reconnects at the last requested seek position', async ({ page }) => {
  const { video, failDelivery } = await playUntilBuffering(page)
  await video.evaluate((player: HTMLVideoElement) => {
    player.currentTime = 11
    player.currentTime = 13
  })
  const expectCue = await observeCueAt(page, 14)
  await failDelivery('healthy retry')
  await expectPlaybackPast(video, 13.5)
  await expectCue('Light returns on the opposite edge.')
  expect(await video.evaluate((player: HTMLVideoElement) => player.played.start(0))).toBeCloseTo(
    13,
    1,
  )
})

test('a paused network failure does not restart the movie', async ({ page }) => {
  const { video, failDelivery, mediaLoads } = await playUntilBuffering(page)
  await video.evaluate((player: HTMLVideoElement) => player.pause())
  await failDelivery()
  await expect(page.getByRole('alert')).toContainText('Playback interrupted')
  expect(mediaLoads()).toBe(1)
})

test('a hung retry interrupts after five seconds', async ({ page }) => {
  const { failDelivery, releaseRetry, mediaLoads } = await playUntilBuffering(page)
  const before = performance.now()
  await failDelivery('held retry')
  await expect(page.getByRole('status')).toHaveText('Reconnecting…')
  await expect(page.getByRole('alert')).toContainText('Playback interrupted', { timeout: 6000 })
  expect(performance.now() - before).toBeGreaterThanOrEqual(4900)
  expect(mediaLoads()).toBe(2)
  releaseRetry()
})

test('Back cancels a pending retry and keeps the bookmark', async ({ page }) => {
  const { failDelivery, releaseRetry, mediaLoads, video, stoppedAtSeconds } =
    await playUntilBuffering(page)
  await failDelivery('held retry')
  await expect.poll(mediaLoads).toBe(2)
  await expect(page.getByRole('status')).toHaveText('Reconnecting…')
  const abandoned = await video.evaluateHandle((player: HTMLVideoElement) => player)
  await page.getByRole('button', { name: 'Umbra' }).press('Enter')
  const resume = page.getByRole('button', { name: /^Resume/ })
  await expect(resume).toBeFocused()
  releaseRetry()
  const unloaded = () =>
    abandoned.evaluate((v) => v.networkState === v.NETWORK_EMPTY && !v.buffered.length)
  await expect.poll(unloaded).toBe(true)
  expect(mediaLoads()).toBe(2)
  await resume.press('Enter')
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
})

test('a new seek replaces the recovery target', async ({ page }) => {
  const { video, failDelivery } = await playUntilBuffering(page)
  await actDuringRecovery(page, 'seek')
  await failDelivery('healthy retry')
  await expect
    .poll(() =>
      video.evaluate((player: HTMLVideoElement) => player.played.length && player.played.start(0)),
    )
    .toBeCloseTo(2, 1)
  await expectPlaybackPast(video, 2.5)
  await expect(page.getByRole('status')).toHaveCount(0)
})
test('pause during recovery leaves the video paused', async ({ page }) => {
  const { video, failDelivery } = await playUntilBuffering(page)
  await actDuringRecovery(page, 'pause')
  await failDelivery('healthy retry')
  await expect(video).toHaveJSProperty('currentTime', 13)
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(video).toHaveJSProperty('paused', true)
})
for (const target of [23.99, 24]) {
  test('ending during recovery clears Resume at ' + target, async ({ page }) => {
    const { video, failDelivery } = await playUntilBuffering(page)
    await video.evaluate((player: HTMLVideoElement, seconds) => {
      player.currentTime = seconds
    }, target)
    await failDelivery('healthy retry')
    await expect(video).toHaveJSProperty('ended', true)
    await expect(page.getByRole('status')).toHaveCount(0)
    await page.getByRole('button', { name: 'Umbra' }).click()
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused()
  })
}

test('the third network failure stops without another lookup or fallback', async ({ page }) => {
  const { failDelivery, mediaLoads, waitForStall, selections } = await playUntilBuffering(page)
  const initialRequests = selections()
  for (const count of [2, 3]) {
    await failDelivery('partial retry')
    await expect.poll(mediaLoads).toBe(count)
    await expect(page.getByRole('status')).toHaveCount(0)
    await waitForStall()
  }
  await failDelivery()
  await expect(page.getByRole('alert')).toContainText('Playback interrupted')
  expect(mediaLoads()).toBe(3)
  expect(selections()).toBe(initialRequests)
})

test('Pause while reconnecting restores the position without auto-resuming', async ({ page }) => {
  const { video, stoppedAtSeconds, failDelivery, releaseRetry } = await playUntilBuffering(page)
  const timeline = page.getByRole('slider', { name: 'Playback position' })
  await timeline.focus()
  await failDelivery('held retry')
  await expect(page.getByRole('status')).toHaveText('Reconnecting…')
  await expect(video).toBeFocused()
  expect(Number(await timeline.inputValue())).toBeCloseTo(stoppedAtSeconds, 1)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect(video).toHaveJSProperty('playbackRate', 2)
  await page.getByRole('button', { name: 'Playback speed' }).click()
  await page.getByRole('button', { name: '1.25\u00d7' }).click()
  await expect(page.getByRole('button', { name: 'Forward 10 seconds' })).toBeDisabled()
  releaseRetry()
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(video).toHaveJSProperty('playbackRate', 1.25)
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(stoppedAtSeconds, 1)
  await expect(video).toHaveJSProperty('paused', true)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expectPlaybackPast(video, stoppedAtSeconds + 0.5)
})
