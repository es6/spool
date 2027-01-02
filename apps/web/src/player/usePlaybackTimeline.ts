import { useEffect, useState } from 'react'

const TIMELINE_EVENTS = [
  'timeupdate',
  'progress',
  'durationchange',
  'seeking',
  'seeked',
  'loadedmetadata',
]

const readTimeline = (video: HTMLVideoElement) => {
  const ranges = video.buffered
  const buffered = []
  for (let index = 0; index < ranges.length; index++) {
    buffered.push({ start: ranges.start(index), end: ranges.end(index) })
  }
  const duration = Number.isFinite(video.duration) ? video.duration : 0
  return { duration, currentTime: video.currentTime, buffered }
}

export const usePlaybackTimeline = (video: HTMLVideoElement) => {
  const [timeline, setTimeline] = useState(() => readTimeline(video))
  useEffect(() => {
    const sync = () => {
      // Keep the last position while the same video reconnects.
      if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
        setTimeline(readTimeline(video))
      }
    }
    TIMELINE_EVENTS.forEach((name) => video.addEventListener(name, sync))
    sync()
    return () => TIMELINE_EVENTS.forEach((name) => video.removeEventListener(name, sync))
  }, [video])
  return timeline
}
