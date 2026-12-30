const RETRY_LIMIT = 2
const RETRY_WINDOW_MS = 300_000

interface Failure {
  network: boolean
  advanced: boolean
  paused: boolean
  ended: boolean
  reconnecting: boolean
}

export const retryStarts = (retryTimestamps: readonly number[], now: number, failure: Failure) => {
  const { network, advanced, paused, ended, reconnecting } = failure
  if (!network || !advanced || paused || ended || reconnecting) {
    return null
  }
  const recent = retryTimestamps.filter((start) => now - start < RETRY_WINDOW_MS)
  return recent.length < RETRY_LIMIT ? [...recent, now] : null
}

export const RECOVERY_DEADLINE_MS = 5000

const SEEK_TOLERANCE_MS = 50

export const recoveryProgress = (
  now: number,
  retry: { deadline: number; seconds: number; anchor: number | null },
  playing: boolean,
  currentTime: number,
) => {
  if (now >= retry.deadline) {
    return 'expired'
  }
  const { seconds, anchor } = retry
  if (
    !playing ||
    anchor === null ||
    Math.round(Math.abs(anchor - seconds) * 1000) > SEEK_TOLERANCE_MS
  ) {
    return 'pending'
  }
  return currentTime > Math.max(anchor, seconds) ? 'advanced' : 'pending'
}
