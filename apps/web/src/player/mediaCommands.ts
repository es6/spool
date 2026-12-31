export type CaptionLines = 0 | 1 | 2

export const CUSTOM_CONTROLS =
  typeof VTTCue !== 'undefined' &&
  typeof HTMLVideoElement.prototype.setPointerCapture === 'function'
export const seek = (video: HTMLVideoElement, seconds: number) => {
  if (Number.isFinite(video.duration)) {
    video.currentTime = Math.min(video.duration, Math.max(0, seconds))
  }
}
export const effectiveVolume = (video: HTMLVideoElement) => (video.muted ? 0 : video.volume)
export const changeVolume = (
  video: HTMLVideoElement,
  requested: number,
  restore = video.volume,
) => {
  const level = Math.round(requested * 100) / 100
  if (level > 0) {
    video.volume = Math.min(1, level)
    video.muted = false
  } else {
    video.muted = true
    video.volume = restore
  }
}
export const mute = (video: HTMLVideoElement) => {
  if (!video.volume) {
    changeVolume(video, 1)
  } else {
    video.muted = !video.muted
  }
}
export const togglePlay = async (video: HTMLVideoElement) => {
  if (!video.paused) {
    video.pause()
    return
  }
  try {
    await video.play()
  } catch {
    // A pause or a source change can interrupt a pending play request.
  }
}
export const fullscreen = async (stage: HTMLElement) => {
  try {
    if (document.fullscreenElement === stage) {
      await document.exitFullscreen()
    } else {
      await stage.requestFullscreen()
    }
  } catch {
    // Keep inline playback available if the browser denies fullscreen.
  }
}
