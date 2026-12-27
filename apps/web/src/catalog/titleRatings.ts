import { z } from 'zod'
import type { Title } from './featured'

const rating = (minimum: number, maximum: number) =>
  z
    .object({ value: z.number().min(minimum).max(maximum), votes: z.int().positive() })
    .nullable()
    .catch(null)

const ratings = z.object({
  kind: z.enum(['movie', 'series']),
  tmdbId: z.int().positive(),
  letterboxd: rating(0.5, 5),
  imdb: rating(1, 10),
  rottenTomatoes: rating(0, 100),
})

export type TitleRatings = z.infer<typeof ratings>

export const parseRatings = (body: unknown, kind: Title['kind'], tmdbId: number) => {
  const { data } = ratings.safeParse(body)
  if (!data || data.kind !== kind || data.tmdbId !== tmdbId) {
    return null
  }
  return data.letterboxd || data.imdb || data.rottenTomatoes ? data : null
}
