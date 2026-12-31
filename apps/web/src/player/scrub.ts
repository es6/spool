import { assertNever } from '../playbackState'

type Scrub = { phase: 'idle' | 'cancelled' } | { phase: 'hover' | 'dragging'; seconds: number }
type ScrubEvent =
  { type: 'start' | 'hover' | 'move'; seconds: number } | { type: 'cancel' | 'leave' | 'release' }

export const scrubTransition = (state: Scrub, event: ScrubEvent): Scrub => {
  const held = state.phase === 'dragging' || state.phase === 'cancelled'
  switch (event.type) {
    case 'start':
      return { phase: 'dragging', seconds: event.seconds }
    case 'hover':
      return held ? state : { phase: 'hover', seconds: event.seconds }
    case 'move':
      return state.phase === 'dragging' ? { phase: 'dragging', seconds: event.seconds } : state
    case 'leave':
      return held ? state : { phase: 'idle' }
    case 'cancel':
      return { phase: held ? 'cancelled' : 'idle' }
    case 'release':
      return { phase: 'idle' }
    default:
      return assertNever(event)
  }
}
