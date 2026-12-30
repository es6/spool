const API_TIMEOUT_MS = 8000

export const withApiTimeout = (signal: AbortSignal) =>
  AbortSignal.any([signal, AbortSignal.timeout(API_TIMEOUT_MS)])
