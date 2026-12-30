import { z } from 'zod'
import { artworkPath } from './artwork'

export const titleTypeSchema = z.enum(['movie', 'series'])
export type TitleType = z.infer<typeof titleTypeSchema>

export const titleSchema = z.object({
  titleType: titleTypeSchema,
  tmdbId: z.int().positive(),
  title: z.string().trim().min(1),
  overview: z
    .string()
    .trim()
    .nullable()
    .transform((text) => text || null),
  posterPath: artworkPath.nullable(),
})

export type Title = z.infer<typeof titleSchema>

export const titleKey = ({ titleType, tmdbId }: Title) => `${titleType}:${tmdbId}`
