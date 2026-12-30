import { z } from 'zod'
import { artworkPath } from './artwork'

export const titleTypeSchema = z.enum(['movie', 'series'])
export type TitleType = z.infer<typeof titleTypeSchema>

export const titleSchema = z.object({
  kind: titleTypeSchema,
  tmdbId: z.int().positive(),
  title: z.string().trim().min(1),
  overview: z
    .string()
    .trim()
    .nullable()
    .transform((text) => text || null),
  posterPath: artworkPath.nullable(),
})

type ApiTitle = z.infer<typeof titleSchema>

export const toTitle = <T extends ApiTitle>({ kind, ...title }: T) => ({
  ...title,
  titleType: kind,
})
export type Title = ReturnType<typeof toTitle>
export const titleKey = ({ titleType, tmdbId }: Title) => `${titleType}:${tmdbId}`
