import { z } from 'zod'

export const artworkPath = z.string().regex(/^\/[a-zA-Z0-9]+\.(jpg|png)$/)
export const backdropSchema = z.object({ path: artworkPath, width: z.int().positive().max(3840) })
export type BackdropImage = z.infer<typeof backdropSchema>

type ArtworkSize = 'w342' | 'w500' | 'w780' | 'w1280' | 'original'
export const getArtworkUrl = (file: string, size: ArtworkSize) =>
  `https://image.tmdb.org/t/p/${size}${file}`

const desktopBandwidthCap = 1280
export const backdropSizes = `(max-width: 1920px) min(100vw, ${desktopBandwidthCap}px), 100vw`
const backdropWidths = [780, 1280] as const

export const getBackdropSrcSet = ({ path, width }: BackdropImage) => {
  const sources = backdropWidths
    .filter((size) => size < width)
    .map((size) => `${getArtworkUrl(path, `w${size}`)} ${size}w`)
  sources.push(`${getArtworkUrl(path, 'original')} ${width}w`)
  return sources.join(', ')
}
