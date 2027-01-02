import { defineConfig } from '@playwright/test'
import { apiOrigin } from './preview/api.ts'

const port = Number(process.env.SPOOL_WEB_PORT ?? 5173)
const baseURL = 'http://127.0.0.1:' + port
const reuseExistingServer = !process.env.CI && !process.env.SPOOL_WEB_PORT

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: { baseURL, channel: 'chrome', screenshot: 'only-on-failure' },
  webServer: [{
    command: 'cargo run --locked --manifest-path ../server/Cargo.toml',
    url: apiOrigin + '/health',
    reuseExistingServer,
    timeout: 180_000,
  }, {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --strictPort --bypass-lock --port ' + port,
    url: baseURL,
    reuseExistingServer,
    timeout: 60_000,
  }],
})
