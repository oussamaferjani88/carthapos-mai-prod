import { defineConfig } from '@playwright/test';

/**
 * Playwright config for the builder e2e suite.
 *
 * The dev server is started with `VITE_POS_BUILDER_V1=true` so the builder
 * actually mounts (the portal defaults the flag OFF). The e2e page is a
 * dev-only vite multi-page entry that mounts the real `PosBuilderApp` directly,
 * so no backend is needed and no production route is touched.
 *
 * `@playwright/test` is a devDependency only: it is never imported by the app,
 * so it cannot appear in a production chunk, and `verify:builder` does not run
 * this suite. If no Chromium is installed, the spec skips visibly instead of
 * failing.
 */
export default defineConfig({
  // Both e2e folders: `e2e-builder` (the builder suite) and `e2e` (the drag
  // precision spec run by `test:e2e:drag`). Only spec files are tests.
  testDir: '.',
  testMatch: ['e2e-builder/**/*.spec.ts', 'e2e/**/*.spec.ts'],
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8080',
    locale: 'en-US',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command:
      'set VITE_POS_BUILDER_V1=true&& node ./node_modules/vite/bin/vite.js --port 8080 --strictPort',
    url: 'http://localhost:8080',
    // A dev server already on 8080 (VITE_POS_BUILDER_V1=true) is reused instead of
    // failing the run; with none running, Playwright starts its own as before.
    reuseExistingServer: true,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});