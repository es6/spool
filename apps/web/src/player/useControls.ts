import { useEffect, useEffectEvent, useState } from 'react'

import { changeVolume, effectiveVolume, fullscreen, mute, seek } from './mediaCommands'
export const useControls = (video: HTMLVideoElement, onToggle: () => void) => {
  const toggle = useEffectEvent(onToggle)
  const stage = video.closest('main')!
  const [idle, setIdle] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [paused, setPaused] = useState(video.paused)
  const [level, setLevel] = useState(effectiveVolume(video))
  useEffect(() => {
    video.focus({ preventScroll: true })
    let timer: number
    const hide = () => {
      if (
        stage.querySelector(
          'dialog[open], [data-scrubbing=true], [aria-expanded="true"], button:focus-visible, input:focus-visible, :active',
        ) ||
        (matchMedia('(hover:hover)').matches && stage.querySelector('button:hover, input:hover'))
      ) {
        timer = window.setTimeout(hide, 350)
        return
      }
      if (stage.contains(document.activeElement)) {
        video.focus({ preventScroll: true })
      }
      setIdle(true)
    }
    const wake = (event?: Event) => {
      if (
        event instanceof PointerEvent &&
        event.pointerType === 'touch' &&
        event.type !== 'click'
      ) {
        return
      }
      clearTimeout(timer)
      setIdle(false)
      if (!video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        timer = window.setTimeout(hide, 2500)
      }
    }
    const sync = () => {
      setPaused(video.paused)
      setLevel(effectiveVolume(video))
      setExpanded(document.fullscreenElement === stage)
      wake()
    }
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        !(target instanceof HTMLElement) ||
        target.closest('dialog') ||
        stage.querySelector('[aria-expanded="true"]')
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (
        (target instanceof HTMLInputElement && key.startsWith('arrow')) ||
        (key === ' ' && target.closest('button'))
      ) {
        return
      }
      if (event.repeat && !key.startsWith('arrow')) {
        return
      }
      switch (key) {
        case ' ':
          toggle()
          break
        case 'f':
          void fullscreen(stage)
          break
        case 'm':
          mute(video)
          break
        case 'arrowleft':
          seek(video, video.currentTime - 10)
          break
        case 'arrowright':
          seek(video, video.currentTime + 10)
          break
        case 'arrowup':
          changeVolume(video, effectiveVolume(video) + 0.05)
          break
        case 'arrowdown':
          changeVolume(video, effectiveVolume(video) - 0.05)
          break
        default:
          return
      }
      event.preventDefault()
    }
    const surface = (event: MouseEvent) => {
      if (
        event.target === video &&
        !stage.querySelector('[aria-expanded=true]') &&
        !(event instanceof PointerEvent && event.pointerType === 'touch')
      ) {
        toggle()
      }
    }
    const events = ['click', 'pointermove', 'pointerdown', 'pointerup', 'focusin', 'keydown']
    const changes = ['emptied', 'play', 'playing', 'waiting', 'pause', 'volumechange', 'ended']
    events.forEach((name) => stage.addEventListener(name, wake))
    changes.forEach((name) => video.addEventListener(name, sync))
    stage.addEventListener('keydown', keyboard)
    stage.addEventListener('click', surface)
    document.addEventListener('fullscreenchange', sync)
    sync()
    return () => {
      if (document.fullscreenElement === stage) {
        void document.exitFullscreen().catch(() => {})
      }
      clearTimeout(timer)
      events.forEach((name) => stage.removeEventListener(name, wake))
      changes.forEach((name) => video.removeEventListener(name, sync))
      stage.removeEventListener('keydown', keyboard)
      stage.removeEventListener('click', surface)
      document.removeEventListener('fullscreenchange', sync)
    }
  }, [video, stage])
  return { stage, idle, paused, level, expanded }
}
