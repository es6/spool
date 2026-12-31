import { scrubTransition } from '../src/player/scrub'
import { test, expect } from '@playwright/test'
import { clock } from '../src/player/clock'

test('clock rolls over minutes and hours without rounding up', () => {
  expect([0, 59.99, 60, 3599, 3600].map(clock)).toEqual([
    '0:00',
    '0:59',
    '1:00',
    '59:59',
    '1:00:00',
  ])
})

test('a cancelled scrub ignores repeated cancellation and movement until release', () => {
  const drag = scrubTransition({ phase: 'idle' }, { type: 'start', seconds: 4 })
  const cancelled = scrubTransition(drag, { type: 'cancel' })
  expect(cancelled.phase).toBe('cancelled')
  expect(scrubTransition(cancelled, { type: 'cancel' })).toEqual(cancelled)
  expect(scrubTransition(cancelled, { type: 'move', seconds: 10 })).toEqual(cancelled)
  expect(scrubTransition(cancelled, { type: 'release' })).toEqual({ phase: 'idle' })
})
