import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'

const CONTROLS_IDLE_DELAY_MS = 2500
const MEDIA_WAKE_EVENTS = [
  'emptied',
  'play',
  'playing',
  'waiting',
  'pause',
  'volumechange',
  'ended',
]

export const useControlVisibility = (stage: HTMLElement, video: HTMLVideoElement) => {
  const [idle, setIdle] = useState(false)
  const timer = useRef<number>(undefined)
  const heldPointer = useRef<number | null>(null)

  const wake = useCallback(() => {
    clearTimeout(timer.current)
    setIdle(false)
    const hide = () => {
      if (
        heldPointer.current !== null ||
        stage.querySelector('dialog[open], [aria-expanded=true]')
      ) {
        return
      }
      const focused = document.activeElement
      if (stage.contains(focused) && focused !== video && focused?.matches(':focus-visible')) {
        return
      }
      if (matchMedia('(hover:hover)').matches && stage.querySelector('button:hover, input:hover')) {
        return
      }
      if (stage.contains(focused)) {
        video.focus({ preventScroll: true })
      }
      setIdle(true)
    }
    if (!video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      timer.current = window.setTimeout(hide, CONTROLS_IDLE_DELAY_MS)
    }
  }, [stage, video])

  const release = useEffectEvent((event: PointerEvent) => {
    if (heldPointer.current === event.pointerId) {
      heldPointer.current = null
      // When hidden, wait for click so a tap cannot hit a newly revealed button.
      if (!idle) {
        wake()
      }
    }
  })

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        wake()
      }
    }
    const hold = (event: PointerEvent) => {
      if (!event.isPrimary) {
        return
      }
      heldPointer.current = event.pointerId
      move(event)
    }
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    stage.addEventListener('pointerdown', hold, options)
    stage.addEventListener('pointermove', move, options)
    stage.addEventListener('pointerleave', move, options)
    stage.addEventListener('focusin', wake, options)
    stage.addEventListener(
      'focusout',
      (event) => {
        if (document.activeElement !== event.target) {
          wake()
        }
      },
      options,
    )
    stage.addEventListener('close', wake, { ...options, capture: true })
    window.addEventListener('pointerup', release, options)
    window.addEventListener('pointercancel', release, options)
    document.addEventListener('fullscreenchange', wake, options)
    MEDIA_WAKE_EVENTS.forEach((name) => video.addEventListener(name, wake, options))
    video.focus({ preventScroll: true })
    wake()
    return () => {
      listeners.abort()
      clearTimeout(timer.current)
    }
  }, [video, stage, wake])
  return { idle, wake }
}
