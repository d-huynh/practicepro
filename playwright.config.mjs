import { defineConfig, devices } from '@playwright/test';
// Every test runs against the built app in _site/ and its preview version in _site/next/ (npm run build).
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
    { name: 'next', use: use('/practicepro/next/') },
    // Singers mostly use Chrome on Android and Safari on iPhone (Dan 2026-12-23). The Safari engine is only installed on
    // GitHub (.github/workflows/nightly.yml), so the iPhone runs only when IPHONE=1.
    { name: 'android', testMatch: ['app.spec.mjs', 'singer.spec.mjs', 'two-editors.spec.mjs', 'tags.spec.mjs', 'record-bars.spec.mjs', 'edit-boxes.spec.mjs', 'staff-tools.spec.mjs', 'full-screen.spec.mjs', 'line.spec.mjs', 'keep-place.spec.mjs', 'come-back.spec.mjs'], use: { ...devices['Pixel 7'], baseURL: `${origin}/practicepro/` } },
    ...(process.env.IPHONE ? [{ name: 'iphone', use: { ...devices['iPhone 15'], baseURL: `${origin}/practicepro/` } }] : []),
    ...(process.env.IPHONE ? [{ name: 'iphone-next', use: { ...devices['iPhone 15'], baseURL: `${origin}/practicepro/next/` } }] : []),
  ],
  webServer: { command: `node tests/server.mjs ${port}`, url: `${origin}/practicepro/version.js`, reuseExistingServer: false },
});
