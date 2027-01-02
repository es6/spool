import { useEffect, useEffectEvent } from 'react'
import { getVolumePercent, setVolumePercent, toggleMute, seekTo } from './mediaCommands'

interface PlayerActions {
  onToggle: () => void
  onFullscreen: () => void
  wake: () => void
}

export const usePlayerShortcuts = (
  stage: HTMLElement,
  video: HTMLVideoElement,
  actions: PlayerActions,
) => {
  const keyboard = useEffectEvent((event: KeyboardEvent) => {
    actions.wake()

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
        actions.onToggle()
        break
      case 'f':
        actions.onFullscreen()
        break
      case 'm':
        toggleMute(video)
        break
      case 'arrowleft':
        seekTo(video, video.currentTime - 10)
        break
      case 'arrowright':
        seekTo(video, video.currentTime + 10)
        break
      case 'arrowup':
        setVolumePercent(video, getVolumePercent(video) + 5)
        break
      case 'arrowdown':
        setVolumePercent(video, getVolumePercent(video) - 5)
        break
      default:
        return
    }
    event.preventDefault()
  })
  const surface = useEffectEvent((event: MouseEvent) => {
    actions.wake()
    if (
      event.target === video &&
      !stage.querySelector('[aria-expanded=true]') &&
      !(event instanceof PointerEvent && event.pointerType === 'touch')
    ) {
      actions.onToggle()
    }
  })

  useEffect(() => {
    stage.addEventListener('keydown', keyboard)
    stage.addEventListener('click', surface)
    return () => {
      stage.removeEventListener('keydown', keyboard)
      stage.removeEventListener('click', surface)
    }
  }, [stage])
}
