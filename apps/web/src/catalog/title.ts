import { z } from 'zod'
import { artworkPath } from './artwork'

export const titleType = z.enum(['movie', 'series'])
export type TitleType = z.infer<typeof titleType>
export const titleFields = z.object({
  kind: titleType,
  tmdbId: z.int().positive(),
  title: z.string().trim().min(1),
  overview: z
    .string()
    .trim()
    .nullable()
    .transform((text) => text || null),
  posterPath: artworkPath.nullable(),
})

export const toTitle = <T extends z.infer<typeof titleFields>>({ kind, ...title }: T) => ({
  ...title,
  titleType: kind,
})
export type Title = ReturnType<typeof toTitle>
export const titleKey = ({ titleType, tmdbId }: Title) => `${titleType}:${tmdbId}`
