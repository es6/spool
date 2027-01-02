import { useEffect, useState } from 'react'
import { exitPlayerFullscreen, getVolumePercent, toggleFullscreen } from './mediaCommands'
import { useControlVisibility } from './useControlVisibility'
import { usePlayerShortcuts } from './usePlayerShortcuts'

const PLAYBACK_EVENTS = ['emptied', 'play', 'pause', 'ended']

export const useControls = (
  video: HTMLVideoElement,
  onToggle: () => void,
  onNotice: (message?: string) => void,
) => {
  const stage = video.closest('main')!
  const [paused, setPaused] = useState(video.paused)
  const [volumePercent, setDisplayedVolume] = useState(getVolumePercent(video))
  const [expanded, setExpanded] = useState(document.fullscreenElement === stage)
  const { idle, wake } = useControlVisibility(stage, video)
  const onFullscreen = () => {
    onNotice()
    void toggleFullscreen(stage).then(onNotice)
  }
  usePlayerShortcuts(stage, video, { onToggle, onFullscreen, wake })

  useEffect(() => {
    const syncPaused = () => setPaused(video.paused)
    const syncVolume = () => setDisplayedVolume(getVolumePercent(video))
    PLAYBACK_EVENTS.forEach((name) => video.addEventListener(name, syncPaused))
    video.addEventListener('volumechange', syncVolume)
    syncPaused()
    syncVolume()
    return () => {
      PLAYBACK_EVENTS.forEach((name) => video.removeEventListener(name, syncPaused))
      video.removeEventListener('volumechange', syncVolume)
    }
  }, [video])
  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === stage)
    document.addEventListener('fullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      void exitPlayerFullscreen(stage).catch(() => {
        // The browser may already be leaving fullscreen as the stage unmounts.
      })
    }
  }, [stage])
  return { idle, paused, expanded, volumePercent, onFullscreen }
}
