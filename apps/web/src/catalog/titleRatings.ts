import { useState, useEffect } from 'react'
import { z } from 'zod'
import { titleTypeSchema, type Title, type TitleType } from './title'

const rating = (minimum: number, maximum: number) =>
  z
    .object({ value: z.number().min(minimum).max(maximum), votes: z.int().positive() })
    .nullable()
    .catch(null)

const ratings = z.object({
  titleType: titleTypeSchema,
  tmdbId: z.int().positive(),
  imdbId: z
    .string()
    .regex(/^tt\d{7,8}$/)
    .nullable()
    .catch(null),
  letterboxd: rating(0.5, 5),
  imdb: rating(1, 10),
  rottenTomatoes: rating(0, 100),
})

export const parseRatings = (body: unknown, expectedType: TitleType, tmdbId: number) => {
  const { data } = ratings.safeParse(body)
  if (!data || data.titleType !== expectedType || data.tmdbId !== tmdbId) {
    return null
  }
  const { letterboxd, imdb, imdbId, rottenTomatoes } = data
  return { letterboxd, imdb, imdbId, rottenTomatoes }
}

export const useTitleRatings = ({ titleType, tmdbId }: Title) => {
  const [scores, setScores] = useState<ReturnType<typeof parseRatings>>(null)

  useEffect(() => {
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
    const load = async () => {
      try {
        const response = await fetch(`/api/catalog/${titleType}/${tmdbId}/ratings`, {
          mode: 'same-origin',
          redirect: 'error',
          signal,
        })
        if (!response.ok) {
          return
        }
        const data = parseRatings(await response.json(), titleType, tmdbId)
        if (data && !signal.aborted) {
          setScores(data)
        }
      } catch {
        return
      }
    }
    void load()
    return () => controller.abort()
  }, [titleType, tmdbId])

  return scores
}
