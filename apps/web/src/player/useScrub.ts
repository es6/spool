import { useReducer, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { seekTo } from './mediaCommands'
import { getPreviewSeconds, scrubTransition } from './scrub'

export const useScrub = (video: HTMLVideoElement, duration: number) => {
  const [scrub, dispatch] = useReducer(scrubTransition, { phase: 'idle' })
  const resetScrub = (event: PointerEvent<HTMLInputElement>) => {
    if (event.isPrimary) {
      dispatch({ type: 'release' })
    }
  }

  const onPointerDown = (event: PointerEvent<HTMLInputElement>) => {
    if (duration && event.button === 0 && event.isPrimary) {
      event.currentTarget.setPointerCapture(event.pointerId)
      dispatch({ type: 'start', seconds: event.currentTarget.valueAsNumber })
    }
  }
  const onPointerMove = (event: PointerEvent<HTMLInputElement>) => {
    if (event.pointerType === 'mouse' && !event.buttons) {
      const track = event.currentTarget.getBoundingClientRect()
      dispatch({ type: 'hover', seconds: getPreviewSeconds(event.clientX, track, duration) })
    }
  }
  const onPointerUp = (event: PointerEvent<HTMLInputElement>) => {
    if (!event.isPrimary) {
      return
    }
    if (scrub.phase === 'dragging') {
      seekTo(video, event.currentTarget.valueAsNumber)
    }
    resetScrub(event)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    if (event.key === 'Escape') {
      dispatch({ type: 'cancel' })
    }
    if (event.key.startsWith('Arrow')) {
      event.preventDefault()
      dispatch({ type: 'cancel' })
      const back = event.key === 'ArrowLeft' || event.key === 'ArrowDown'
      seekTo(video, video.currentTime + (back ? -10 : 10))
    }
  }
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    // Touch release can send a trailing change with the old position.
    if (event.nativeEvent.type !== 'input') {
      return
    }
    const seconds = event.currentTarget.valueAsNumber
    if (scrub.phase === 'dragging') {
      dispatch({ type: 'move', seconds })
    } else if (scrub.phase !== 'cancelled') {
      seekTo(video, seconds)
    }
  }

  return {
    scrub,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onChange,
      onKeyDown,
      onPointerLeave: () => dispatch({ type: 'leave' }),
      onPointerCancel: resetScrub,
      onLostPointerCapture: resetScrub,
    },
  }
}
