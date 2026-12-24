import { defineConfig } from '@playwright/test'

const url = 'http://127.0.0.1:8954'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.js',
  timeout: 60000,
  workers: 2,
  use: {
    baseURL: url,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--enable-unsafe-swiftshader'],
    },
  },
  webServer: {
    command: 'npm start -- --mode test',
    cwd: '../..',
    url,
    timeout: 60000,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
  },
})
