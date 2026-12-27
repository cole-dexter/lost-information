import { defineConfig, webkit } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4321'
const phone = { width: 390, height: 844 }
const touch = {
  browserName: 'webkit',
  hasTouch: true,
  isMobile: true,
  screenshot: 'off',
  launchOptions: { executablePath: webkit.executablePath() },
} as const
export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL,
    locale: 'en-US',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4321 --strictPort --bypass-lock',
    url: baseURL,
    timeout: 45_000,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: '**/flat.spec.ts',
      use: {
        browserName: 'chromium',
        viewport: { width: 1440, height: 900 },
        launchOptions: { args: ['--enable-unsafe-swiftshader'] },
      },
    },
    {
      name: 'iphone',
      testMatch: '**/{tour,wings,parity}.spec.ts',
      use: { ...touch, viewport: phone, deviceScaleFactor: 3 },
    },
    {
      name: 'ipad',
      testMatch: '**/{tour,wings,parity}.spec.ts',
      use: { ...touch, viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2 },
    },
    {
      name: 'firefox',
      testMatch: '**/{tour,wings,parity}.spec.ts',
      use: { browserName: 'firefox', viewport: { width: 1366, height: 768 } },
    },
    {
      name: 'flat',
      testMatch: '**/{flat,wings}.spec.ts',
      use: {
        browserName: 'chromium',
        viewport: phone,
        hasTouch: true,
        isMobile: true,
        launchOptions: { args: ['--disable-webgl'] },
      },
    },
  ],
})
