import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { JOURNEY_SERVER_ENV } from './e2e/setup/server-env';
import { SERVER_LOG } from './e2e/support/mail';
import { partTestMatch } from './e2e/support/parts';

/**
 * End-to-end journeys (docs/09-testing.md §5). The database is seeded on the host first
 * (`pnpm --filter web e2e:seed`); `auth.setup.ts` then signs each role in once and every spec
 * reuses its session. Screenshots are compared only in the Linux container (`e2e:snap`), where the
 * baselines are made.
 */

// The repo-root .env holds the port the app runs on locally (BETTER_AUTH_URL).
const rootEnv = resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3031';
const port = new URL(baseURL).port || '3031';
/** Set by `e2e:snap`: the app runs on the host and the runner only drives the browser. */
const external = process.env.E2E_EXTERNAL_APP === '1';

/**
 * Each run signs in from its own address, so the per-address caps on sign-in and password links
 * (docs/07-security.md §2) count one run's attempts, not the sum of every earlier run against the
 * same server.
 */
const runAddress = `10.${String(Math.floor(Math.random() * 250))}.${String(Math.floor(Math.random() * 250))}.${String(1 + Math.floor(Math.random() * 250))}`;

/** The spec files of the part of the journeys this run is (`E2E_PART`, set by CI's jobs), or all. */
const specs = partTestMatch(resolve(import.meta.dirname, 'e2e'), process.env.E2E_PART);
const partOnly = specs === undefined ? {} : { testMatch: specs };

export default defineConfig({
  testDir: './e2e',
  // The support helpers' own unit tests (`e2e/support/*.test.ts`) run in vitest, not here.
  testIgnore: 'support/**',
  outputDir: './e2e/test-results',
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  // One retry, reported as flaky: a busy machine now and then misses a page load. The steps that
  // use up a single-use link or code never retry (public.spec.ts). In CI a flaky journey fails the
  // run, so a race that passes on its second try is reported and never merges itself (audit OPS-16).
  retries: 1,
  failOnFlakyTests: process.env.CI !== undefined,
  // CI compares against the committed baselines and never writes one; a local Linux run writes
  // a missing baseline, which is then reviewed and committed (`e2e:snap`).
  updateSnapshots: process.env.CI === undefined ? 'missing' : 'none',
  workers: 2,
  timeout: 60_000,
  // In CI a run that cannot finish in time stops with its report, before its step's limit (26
  // minutes) and the job's (35, which counts the set-up before the step too) in ci.yml.
  globalTimeout: process.env.CI === undefined ? 0 : 25 * 60_000,
  expect: {
    timeout: 15_000,
    // A fixed number of pixels, whatever the page's length, so a missing button or icon fails
    // the comparison; a ratio of a long full-page picture lets thousands of pixels through (audit
    // OPS-15). `threshold` is how far one pixel's colour may move before it counts.
    toHaveScreenshot: {
      maxDiffPixels: 300,
      threshold: 0.2,
      animations: 'disabled',
      caret: 'hide',
    },
  },
  // In CI each failed or flaky journey is also written as a GitHub annotation on the check, which
  // can be read through the API when the job's log and report cannot be fetched.
  reporter: [
    ['list'],
    ['html', { outputFolder: './e2e/playwright-report', open: 'never' }],
    ...(process.env.CI === undefined ? [] : [['github'] as const]),
  ],
  use: {
    baseURL,
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    extraHTTPHeaders: { 'x-forwarded-for': runAddress },
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'desktop-light',
      dependencies: ['setup'],
      ...partOnly,
      use: {
        ...devices['Desktop Chrome'],
        colorScheme: 'light',
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'desktop-dark',
      dependencies: ['setup'],
      ...partOnly,
      use: {
        ...devices['Desktop Chrome'],
        colorScheme: 'dark',
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'phone',
      dependencies: ['setup'],
      ...partOnly,
      use: {
        ...devices['Pixel 7'],
        colorScheme: 'light',
        viewport: { width: 400, height: 860 },
      },
    },
  ],
  ...(external
    ? {}
    : {
        webServer: {
          // The production build, started as a local production run (apps/web/src/auth/deps.ts).
          // `next` straight from the script's PATH: under `pnpm exec`, pnpm 12 on Linux outlives
          // the runner's stop and leaves the server holding the port.
          // Its output is kept, as CI keeps it, since a journey reads its own mail there (mail.ts);
          // a server that stops by itself has its last lines printed, as CI does.
          command: `next start -p ${port} > ${SERVER_LOG} 2>&1 || node e2e/setup/print-server-log.mjs ${SERVER_LOG}`,
          url: `${baseURL}/api/v1/health`,
          env: JOURNEY_SERVER_ENV,
          reuseExistingServer: process.env.CI === undefined,
          timeout: 120_000,
        },
      }),
});
