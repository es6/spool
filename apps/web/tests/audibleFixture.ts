import type { Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

export const serveTone = async (page: Page) => {
  const bundled = 'C:\\Program Files\\ShareX\\ffmpeg.exe'
  const ffmpeg = process.env.FFMPEG_PATH ?? (existsSync(bundled) ? bundled : 'ffmpeg')
  const body = execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=12',
    '-c:a',
    'aac',
    '-movflags',
    'frag_keyframe+empty_moov',
    '-f',
    'mp4',
    'pipe:1',
  ])
  await page.route('**/fixture/backup.mp4', (route) =>
    route.fulfill({ contentType: 'video/mp4', body }),
  )
}
