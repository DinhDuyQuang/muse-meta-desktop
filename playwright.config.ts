import { defineConfig } from '@playwright/test';

// E2E (`npm run e2e`): the built app (dist/) under Playwright's Electron driver,
// one app at a time, Muse CLI on the `echo` provider (no model usage).
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  timeout: 120_000,
  expect: { timeout: 60_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
});
