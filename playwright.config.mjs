import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
// Every test runs against the live app; with a built review version (next/) also against that one.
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
  ],
  webServer: { command: `node tests/server.mjs ${port}`, url: `${origin}/practicepro/version.js`, reuseExistingServer: false },
});
