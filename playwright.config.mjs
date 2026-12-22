import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
// Every test runs against the live app; with a built preview version (next/) also against that one.
const port = 4173, origin = `http://localhost:${port}`;
const use = path => ({ baseURL: `${origin}${path}`, viewport: { width: 1100, height: 800 } });
export default defineConfig({
  testDir: 'tests',
  snapshotPathTemplate: 'tests/expected/{arg}{ext}',   // one expected result for both versions
  timeout: 45000,
  reporter: 'line',
  use: { trace: 'off', locale: 'en-GB' },
  projects: [
    { name: 'live', use: use('/practicepro/') },
    ...(existsSync('next/index.html') ? [{ name: 'next', use: use('/practicepro/next/') }] : []),
    // Singers mostly use Chrome on Android and Safari on iPhone (Dan 2026-12-23). The Safari engine is only installed on
    // GitHub (.github/workflows/tests.yml), so the iPhone runs only when IPHONE=1.
    { name: 'android', testMatch: ['app.spec.mjs', 'singer.spec.mjs'], use: { ...devices['Pixel 7'], baseURL: `${origin}/practicepro/` } },
    ...(process.env.IPHONE ? [{ name: 'iphone', use: { ...devices['iPhone 15'], baseURL: `${origin}/practicepro/` } }] : []),
    ...(process.env.IPHONE && existsSync('next/index.html') ? [{ name: 'iphone-next', use: { ...devices['iPhone 15'], baseURL: `${origin}/practicepro/next/` } }] : []),
  ],
  webServer: { command: `node tests/server.mjs ${port}`, url: `${origin}/practicepro/version.js`, reuseExistingServer: false },
});
