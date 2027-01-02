const pad = (value: number) => String(value).padStart(2, '0')

export const formatPlaybackTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '—:—'
  }
  const wholeSeconds = Math.floor(seconds)
  const hours = Math.floor(wholeSeconds / 3600)
  const minutes = Math.floor(wholeSeconds / 60) % 60
  const suffix = pad(wholeSeconds % 60)
  return hours ? hours + ':' + pad(minutes) + ':' + suffix : minutes + ':' + suffix
}

export const formatRemainingTime = (duration: number, elapsed: number) => {
  const remaining = Math.ceil(duration - elapsed)
  return remaining > 0 ? '−' + formatPlaybackTime(remaining) : '0:00'
}
