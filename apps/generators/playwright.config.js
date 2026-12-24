import { defineConfig } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const url = 'http://127.0.0.1:8954'
const vars = new URL('../../.dev.vars.test', import.meta.url)
if (!existsSync(vars))
  writeFileSync(vars, 'WORKSHOP_PASSWORD=' + randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
const password = readFileSync(vars, 'utf8').match(/^WORKSHOP_PASSWORD=(\w+)$/m)?.[1]
if (!password) throw Error('Invalid local test credentials.')
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.js',
  timeout: 60000,
  workers: 2,
  use: {
    baseURL: url,
    httpCredentials: { username: 'maker', password, origin: url },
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
