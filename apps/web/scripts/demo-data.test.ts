import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Production's project as the person running the script names it (made up here).
const PRODUCTION_PROJECT_REF = 'productionrefmadeupx';

// The command line itself: the target is decided before the first query. The addresses name the
// production project on hosts under `.invalid`, which never resolve, so even a script that tried
// to connect could reach nothing; it must stop at the guard, before it looks for the Executive.
const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
// On a freshly installed machine the child's first `tsx` start compiles the script and its imports
// with a cold cache, which took longer than a minute; the test waits a little longer than the child.
const CHILD_TIMEOUT_MS = 180_000;

function run(env: Record<string, string>) {
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('DATABASE_URL')),
  );
  return spawnSync(process.execPath, ['--import', 'tsx', 'scripts/demo-data.ts', 'load'], {
    cwd: webRoot,
    env: { ...clean, ...env } as NodeJS.ProcessEnv,
    encoding: 'utf8',
    timeout: CHILD_TIMEOUT_MS,
  });
}

describe('scripts/demo-data.ts', () => {
  it(
    'refuses an address of the project to keep out before it opens any connection',
    () => {
      const address = (role: string) =>
        `postgresql://${role}:pw@db.${PRODUCTION_PROJECT_REF}.invalid:5432/postgres`;
      const result = run({
        DATABASE_URL: address('app_user'),
        DATABASE_URL_AUTH: address('auth_service'),
        DATABASE_URL_MIGRATOR: address('postgres'),
        DATABASE_URL_OUTBOX: address('outbox_publisher'),
        DATABASE_URL_READER: address('app_reader'),
        PRODUCTION_PROJECT_REF,
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(
        /refused: DATABASE_URL names the project in PRODUCTION_PROJECT_REF/,
      );
      expect(result.stdout).not.toMatch(/acting as/);
      // A connection attempt would have failed on the address instead.
      expect(result.stderr).not.toMatch(/ENOTFOUND|getaddrinfo|ECONNREFUSED/);
    },
    CHILD_TIMEOUT_MS + 30_000,
  );
});
