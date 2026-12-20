import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Production's project as the person running the script names it (made up here).
const PRODUCTION_PROJECT_REF = 'productionrefmadeupx';

// The rehearsal's command line (G3): the demo data's target guard decides before the first query.
// The addresses name hosts under `.invalid`, which never resolve, so even a script that tried to
// connect could reach nothing; it must stop at the guard, before it looks for the Executive.
const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
// A cold `tsx` start compiles the script and its imports; the test waits a little longer.
const CHILD_TIMEOUT_MS = 180_000;

function run(env: Record<string, string>, action = 'run') {
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith('DATABASE_URL') && name !== 'BOS_ENVIRONMENT',
    ),
  );
  return spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/stock-audit-rehearsal.ts', action],
    {
      cwd: webRoot,
      env: { ...clean, ...env } as NodeJS.ProcessEnv,
      encoding: 'utf8',
      timeout: CHILD_TIMEOUT_MS,
    },
  );
}

const addresses = (host: (role: string) => string) => ({
  DATABASE_URL: host('app_user'),
  DATABASE_URL_AUTH: host('auth_service'),
  DATABASE_URL_MIGRATOR: host('postgres'),
  DATABASE_URL_OUTBOX: host('outbox_publisher'),
  DATABASE_URL_READER: host('app_reader'),
});

function refusedBeforeConnecting(result: ReturnType<typeof run>, reason: RegExp): void {
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(reason);
  expect(result.stdout).not.toMatch(/acting as/);
  // A connection attempt would have failed on the address instead.
  expect(result.stderr).not.toMatch(/ENOTFOUND|getaddrinfo|ECONNREFUSED/);
}

describe('scripts/stock-audit-rehearsal.ts', () => {
  it(
    'refuses production before it opens any connection, for both actions',
    () => {
      const production = addresses(
        (role) => `postgresql://${role}:pw@db.${PRODUCTION_PROJECT_REF}.invalid:5432/postgres`,
      );
      for (const action of ['run', 'remove']) {
        refusedBeforeConnecting(
          run({ ...production, BOS_ENVIRONMENT: 'staging', PRODUCTION_PROJECT_REF }, action),
          /refused: DATABASE_URL names the production project/,
        );
      }
      refusedBeforeConnecting(
        run({
          ...addresses((role) => `postgresql://${role}:pw@localhost:5432/postgres`),
          BOS_ENVIRONMENT: 'production',
        }),
        /refused: BOS_ENVIRONMENT is production/,
      );
    },
    3 * CHILD_TIMEOUT_MS + 30_000,
  );

  it(
    'refuses any other host unless it is the staging project named',
    () => {
      refusedBeforeConnecting(
        run(addresses((role) => `postgresql://${role}:pw@db.example.invalid:5432/postgres`)),
        /refused: The database is not on this machine, and BOS_ENVIRONMENT is not staging/,
      );
    },
    CHILD_TIMEOUT_MS + 30_000,
  );

  it(
    'names its actions',
    () => {
      const result = run({}, 'load');
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/usage: stock-audit-rehearsal\.ts run\|remove/);
    },
    CHILD_TIMEOUT_MS + 30_000,
  );
});
