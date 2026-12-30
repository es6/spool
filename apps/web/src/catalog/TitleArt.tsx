import { useState } from 'react'
import type { FeaturedTitle } from './featured'
import { getArtworkUrl } from './artwork'
import { getCuratedFeature } from './showcase'

interface TitleArtProps {
  title: FeaturedTitle
  variant: 'poster' | 'logo'
  className?: string
}

export const TitleArt = ({ title, variant, className }: TitleArtProps) => {
  const poster = variant === 'poster'
  const fallback = poster ? title.posterPath : title.logoPath
  const preferred = poster ? null : getCuratedFeature(title)?.logo
  const [path, setPath] = useState(preferred ?? fallback)
  if (!path) {
    return title.title
  }
  const handleError = () => {
    if (path === fallback) {
      setPath(null)
      return
    }
    setPath(fallback)
  }
  return (
    <img
      className={className}
      alt={title.title}
      src={getArtworkUrl(path, poster ? 'w342' : 'w500')}
      onError={handleError}
    />
  )
}
