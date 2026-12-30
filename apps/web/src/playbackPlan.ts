import { z } from 'zod'

const PLAYBACK_PLAN_TIMEOUT_MS = 8000

const videoPath = z.string().regex(/^\/fixture\/[\w-]+\.mp4$/)
export const planSchema = z
  .object({
    primary: videoPath,
    backup: videoPath,
    englishCaptions: z.string().regex(/^\/[\w-]+\.en\.vtt$/),
  })
  .refine((plan) => plan.primary !== plan.backup)

export type PlaybackPlan = z.infer<typeof planSchema>

export const getPlaybackPlan = async (
  title: string,
  signal: AbortSignal,
): Promise<PlaybackPlan> => {
  const response = await fetch('/api/playback/' + encodeURIComponent(title), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(PLAYBACK_PLAN_TIMEOUT_MS)]),
    cache: 'no-store',
  })
  if (!response.ok) {
    throw new Error('Playback plan unavailable')
  }
  return planSchema.parse(await response.json())
}
