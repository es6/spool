import { assertNever } from '../playbackState'

type Scrub =
  | { phase: 'idle' }
  | { phase: 'cancelled' }
  | { phase: 'hover'; seconds: number }
  | { phase: 'dragging'; seconds: number }

type ScrubEvent =
  | { type: 'start'; seconds: number }
  | { type: 'hover'; seconds: number }
  | { type: 'move'; seconds: number }
  | { type: 'cancel' }
  | { type: 'leave' }
  | { type: 'release' }

export const getPreviewSeconds = (
  pointerX: number,
  track: Pick<DOMRect, 'left' | 'width'>,
  duration: number,
) => {
  if (track.width === 0) {
    return 0
  }
  const fraction = (pointerX - track.left) / track.width
  return Math.min(1, Math.max(0, fraction)) * duration
}

export const scrubTransition = (state: Scrub, event: ScrubEvent): Scrub => {
  const isPointerInteractionActive = state.phase === 'dragging' || state.phase === 'cancelled'
  switch (event.type) {
    case 'start':
      return { phase: 'dragging', seconds: event.seconds }
    case 'hover':
      return isPointerInteractionActive ? state : { phase: 'hover', seconds: event.seconds }
    case 'move':
      return state.phase === 'dragging' ? { phase: 'dragging', seconds: event.seconds } : state
    case 'leave':
      return isPointerInteractionActive ? state : { phase: 'idle' }
    case 'cancel':
      return { phase: isPointerInteractionActive ? 'cancelled' : 'idle' }
    case 'release':
      return { phase: 'idle' }
    default:
      return assertNever(event)
  }
}
