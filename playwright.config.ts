import { defineConfig, devices } from '@playwright/test';

// Matches vite.config.ts.
const PORT = 5184;

const CHROMIUM = {
  ...devices['Desktop Chrome'],
  launchOptions: {
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'],
  },
};

/** Tests in the 3D city: `grep` matches the file name as well as the title and tags. */
const EXPLORE_3D = [/\bexplore[\w-]*\.spec\.ts/, /@explore\b/];

/** Smoke tests run against the production build served by `vite preview`. */
export default defineConfig({
  testDir: 'e2e',
  // Screenshot baselines are rendered on Linux (as in CI) and shared by name, without a platform
  // suffix: see e2e/reference.spec.ts.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  // GitHub's runners draw the map in software (SwiftShader) on four shared cores, several times
  // slower than a desktop, so CI gives each test, and each expectation, three times as long.
  timeout: process.env['CI'] ? 90_000 : 30_000,
  expect: { timeout: process.env['CI'] ? 15_000 : 5_000 },
  // On CI each shard also writes a small JSON report: per-test durations for balancing the shards.
  reporter: process.env['CI']
    ? [
        ['github'],
        ['html', { open: 'never' }],
        ['json', { outputFile: 'playwright-report/results.json' }],
      ]
    : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Recording a trace costs CPU on every action, which the software-rendered (SwiftShader) CI
    // runners can't spare, so CI records one only when it retries a failed test.
    trace: process.env['CI'] ? 'on-first-retry' : 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Chromium only for now; Firefox and WebKit come later (PRD §10). The tests that walk, drive or
  // fly through the 3D city (`explore*.spec.ts`, and tests tagged `@explore`) are a project of
  // their own: CI draws in software at about a frame a second, so they take minutes each and run
  // after merging to main rather than on every pull request (see .github/workflows/ci.yml).
  projects: [
    { name: 'chromium', use: CHROMIUM, grepInvert: EXPLORE_3D },
    { name: 'explore', use: CHROMIUM, grep: EXPLORE_3D },
  ],
  webServer: {
    command: `pnpm exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
