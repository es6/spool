import { titleKey } from './title'
import type { FeaturedTitle } from './featured'
import type { BackdropImage } from './artwork'

interface CuratedBackdrop extends BackdropImage {
  presentation: 'offsetRight' | 'lowerRight' | 'alignRight'
}

interface CuratedFeature {
  copy: string
  backdrop?: CuratedBackdrop
  logo?: string
}

const features: Partial<Record<string, CuratedFeature>> = {
  'movie:693134': {
    backdrop: {
      path: '/87IVlclAfWL6mdicU1DDuxdwXwe.jpg',
      width: 3840,
      presentation: 'offsetRight',
    },
    copy: 'Paul must choose between a life with Chani and the future he sees for the Fremen.',
  },
  'movie:157336': {
    backdrop: { path: '/vgnoBSVzWAV9sNQUORaDGvDp7wx.jpg', width: 3840, presentation: 'lowerRight' },
    logo: '/8G6W14aWn2jCYUADgXXwepN5tgv.png',
    copy: 'A pilot leaves his children behind to find a new home for humanity.',
  },
  'movie:1184918': {
    backdrop: { path: '/eK8HiCLv4zo6iZ0NbjZnmD9LZkd.jpg', width: 3840, presentation: 'alignRight' },
    copy: 'A robot stranded on a wild island becomes an unlikely parent to a gosling.',
  },
  'series:95396': {
    copy: 'At Lumon, Mark leaves work without a single memory of his day. Then a colleague finds him outside.',
  },
  'series:126308': {
    copy: 'A shipwreck brings an English pilot into the orbit of a powerful lord in Japan.',
  },
  'series:94605': {
    copy: 'Two sisters find themselves on opposite sides of a growing conflict between two cities.',
  },
}

export const getCuratedFeature = (title: FeaturedTitle) => features[titleKey(title)]
