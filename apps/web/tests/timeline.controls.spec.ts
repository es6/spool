import { test, expect } from '@playwright/test'
import { formatPlaybackTime, formatRemainingTime } from '../src/player/clock'
import { seekTo, togglePlayback } from '../src/player/mediaCommands'
import { getPreviewSeconds, scrubTransition } from '../src/player/scrub'

test('elapsed time counts complete seconds across minute, hour and day boundaries', () => {
  const cases = [
    [0, '0:00'],
    [0.999, '0:00'],
    [5, '0:05'],
    [59.999, '0:59'],
    [60, '1:00'],
    [3599.999, '59:59'],
    [3600, '1:00:00'],
    [3661, '1:01:01'],
    [86400, '24:00:00'],
    [-1, '—:—'],
    [NaN, '—:—'],
    [Infinity, '—:—'],
  ] as const
  for (const [seconds, expected] of cases) {
    expect(formatPlaybackTime(seconds)).toBe(expected)
  }
})

test('remaining time stays positive until the last fraction plays', () => {
  expect(formatRemainingTime(60.1, 0)).toBe('−1:01')
  expect(formatRemainingTime(60, 59.9)).toBe('−0:01')
  expect(formatRemainingTime(60, 60)).toBe('0:00')
  expect(formatRemainingTime(60, 60.1)).toBe('0:00')
})

test('seek ignores invalid requests and bounds valid ones to known media', () => {
  const video = { duration: 24, currentTime: 8 } as HTMLVideoElement
  for (const invalid of [NaN, Infinity, -Infinity]) {
    seekTo(video, invalid)
    expect(video.currentTime).toBe(8)
    const unknown = { duration: invalid, currentTime: 8 } as HTMLVideoElement
    seekTo(unknown, 4)
    expect(unknown.currentTime).toBe(8)
  }
  seekTo(video, -1)
  expect(video.currentTime).toBe(0)
  seekTo(video, 25)
  expect(video.currentTime).toBe(24)
})

test('preview follows the pointer inside the rail and stops at either end', () => {
  const rail = { left: 20, width: 120 }
  expect(getPreviewSeconds(10, rail, 24)).toBe(0)
  expect(getPreviewSeconds(50, rail, 24)).toBe(6)
  expect(getPreviewSeconds(150, rail, 24)).toBe(24)
  expect(getPreviewSeconds(20, { left: 20, width: 0 }, 24)).toBe(0)
})

test('leaving ends hover but keeps a captured drag active', () => {
  const hover = scrubTransition({ phase: 'idle' }, { type: 'hover', seconds: 5 })
  expect(scrubTransition(hover, { type: 'leave' })).toEqual({ phase: 'idle' })
  const drag = scrubTransition(hover, { type: 'start', seconds: 6 })
  expect(scrubTransition(drag, { type: 'leave' })).toEqual(drag)
  expect(scrubTransition(drag, { type: 'hover', seconds: 10 })).toEqual(drag)
  expect(scrubTransition(drag, { type: 'move', seconds: 7 })).toEqual({
    phase: 'dragging',
    seconds: 7,
  })
})

test('a cancelled scrub ignores repeated cancellation and movement until release', () => {
  const drag = scrubTransition({ phase: 'idle' }, { type: 'start', seconds: 4 })
  const cancelled = scrubTransition(drag, { type: 'cancel' })
  expect(cancelled.phase).toBe('cancelled')
  expect(scrubTransition(cancelled, { type: 'cancel' })).toEqual(cancelled)
  expect(scrubTransition(cancelled, { type: 'move', seconds: 10 })).toEqual(cancelled)
  expect(scrubTransition(cancelled, { type: 'release' })).toEqual({ phase: 'idle' })
})

test('an interrupted play request leaves pause and source changes quiet', async () => {
  const video = {
    paused: true,
    play: () => Promise.reject(new DOMException('', 'AbortError')),
  } as HTMLVideoElement
  expect(await togglePlayback(video)).toBeUndefined()
})
