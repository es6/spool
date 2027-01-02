export type CaptionLines = 0 | 1 | 2

export const SUPPORTS_CUSTOM_CONTROLS =
  typeof VTTCue !== 'undefined' &&
  typeof HTMLVideoElement.prototype.setPointerCapture === 'function'

export const seekTo = (video: HTMLVideoElement, seconds: number) => {
  if (!Number.isFinite(seconds) || !Number.isFinite(video.duration)) {
    return
  }
  video.currentTime = Math.min(video.duration, Math.max(0, seconds))
}

export const getVolumePercent = (video: HTMLVideoElement) =>
  video.muted ? 0 : Math.round(video.volume * 100)

export const setVolumePercent = (
  video: HTMLVideoElement,
  percent: number,
  restorePercent = video.volume * 100,
) => {
  if (percent <= 0) {
    video.muted = true
    // Keep the level from before the gesture for the next unmute.
    video.volume = restorePercent / 100
    return
  }
  video.volume = Math.min(100, percent) / 100
  video.muted = false
}

export const toggleMute = (video: HTMLVideoElement) => {
  if (video.volume === 0) {
    setVolumePercent(video, 10)
  } else {
    video.muted = !video.muted
  }
}

export const togglePlayback = async (video: HTMLVideoElement): Promise<string | undefined> => {
  if (!video.paused) {
    video.pause()
    return
  }
  try {
    await video.play()
  } catch (error) {
    // Pause and source changes interrupt play. Media errors have their own recovery path.
    if (video.error || (error instanceof DOMException && error.name === 'AbortError')) {
      return
    }
    return error instanceof DOMException && error.name === 'NotAllowedError'
      ? 'Playback was blocked. Press Play to try again.'
      : 'Playback could not start. Press Play to try again.'
  }
}

export const exitPlayerFullscreen = async (stage: HTMLElement) => {
  if (document.fullscreenElement === stage) {
    await document.exitFullscreen()
  }
}

export const toggleFullscreen = async (stage: HTMLElement): Promise<string | undefined> => {
  try {
    if (document.fullscreenElement === stage) {
      await exitPlayerFullscreen(stage)
    } else {
      await stage.requestFullscreen()
    }
  } catch {
    return 'Fullscreen could not be changed.'
  }
}
