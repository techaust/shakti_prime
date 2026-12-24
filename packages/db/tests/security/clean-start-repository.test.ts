import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import {
  GO_LIVE_MARK,
  GO_LIVE_PLACE,
  PRE_LAUNCH_MARK,
  readDatabaseMarks,
  STARTED_FRESH,
} from '../../src/database-marks';
import { APP_SCHEMAS } from '../../src/app-schemas';
import { assertOwnShell } from '../../src/clean-start/address';
import { countIn } from '../../src/clean-start/database';
import { madeByMigrations, migrationTexts, strangersIn } from '../../src/clean-start/known';
import { requireEnv } from '../../src/env';
import { closeDb } from '../../src/testing/index';

// Nothing in the repository can set the pre-launch mark or start the clean start
// (docs/runs/phase7/production-only.md): every file that holds the mark's words, writes a comment
// on a database or on the schema `public`, or names the tool is on a list here with its reason. It
// stands among these suites, which Turbo never replays from its cache, since any file may break it.

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const TOOL = 'packages/db/src/clean-start';
const TESTS = 'packages/db/tests/security';
const DOCUMENTS = ['docs/runs/phase7/production-only.md'];

/** Every file of the repository, new ones too, whose text has a match. */
function filesWith(pattern: string): string[] {
  try {
    return execFileSync('git', ['grep', '-lIiE', '--untracked', '-e', pattern], {
      cwd: root,
      encoding: 'utf8',
    })
      .trim()
      .split('\n')
      .sort();
  } catch (error) {
    if ((error as { status?: number }).status === 1) return [];
    throw error;
  }
}
const inFolder = (folder: string) => (file: string) => file.startsWith(`${folder}/`);
afterAll(closeDb);
/** The database the suites run on, made by every migration and the seed, only read here. */
async function onSuiteDatabase<T>(read: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(requireEnv('DATABASE_URL_MIGRATOR'), {
    max: 1,
    connection: { default_transaction_read_only: true },
  });
  try {
    return await read(sql);
  } finally {
    await sql.end();
  }
}
/** The tool's own tests, which work on databases of their own (`support/clean-start-bench.ts`). */
const ownTest = (file: string) =>
  inFolder(TESTS)(file) && file.slice(TESTS.length).includes('clean-start-');

describe('the pre-launch mark', () => {
  it('has its words in the one file that reads it, and in no other but its tests and documents', () => {
    const files = filesWith('shakti pre-?launch').filter((f) => !ownTest(f));
    expect(files).toEqual([...DOCUMENTS, 'packages/db/src/database-marks.ts']);
  });

  it('is written by nothing: a comment on a database is made only where the run takes it off', () => {
    const comments = 'comment\\s+on\\s+database|pg_shdescription|pg_catalog\\.pg_description';
    const files = filesWith(comments).filter((f) => !ownTest(f));
    expect(files).toEqual([...DOCUMENTS, `${TOOL}/database.ts`]);
    const text = readFileSync(join(root, TOOL, 'database.ts'), 'utf8');
    const statements = text.match(/comment on database( %I is (null|%L))?/gi);
    // The note that a clean start is under way, and its end; never the mark's words.
    expect(statements).toEqual(['comment on database %I is %L', 'comment on database %I is null']);
    expect(text).toContain("const NOTE = 'shakti clean start under way: ';");
  });

  it('has no words split over a constant that a writer could join: only its reader imports them', () => {
    const users = filesWith('PRE_LAUNCH_MARK').filter((f) => !ownTest(f));
    expect(users).toEqual([
      'packages/db/src/database-marks.test.ts',
      'packages/db/src/database-marks.ts',
    ]);
  });

  it('is on no database that the migrations and the seed made', async () => {
    const marks = await onSuiteDatabase(readDatabaseMarks);
    expect(marks.database).not.toBe(PRE_LAUNCH_MARK);
    expect(marks.database ?? '').not.toMatch(/shakti/i);
    expect(marks.live).toBe(false);
  });
});

describe('the mark of go-live', () => {
  it('is set by nothing in the repository', () => {
    expect(GO_LIVE_PLACE).toBe('the comment on the schema public');
    const files = filesWith('comment\\s+on\\s+schema').filter((f) => !ownTest(f));
    expect(files).toEqual([...DOCUMENTS, `${TOOL}/database.ts`, `${TOOL}/refusal.ts`]);
    // The day of the clean start, which refuses as that mark does, and the words that take one off.
    const written = readFileSync(join(root, TOOL, 'database.ts'), 'utf8');
    expect(written.match(/comment on schema[^']*/g)).toEqual(['comment on schema public is %L']);
    expect(written).toContain('${STARTED_FRESH}::text ||');
    expect(GO_LIVE_MARK.startsWith(STARTED_FRESH)).toBe(false);
    expect(filesWith('shakti live').filter((f) => !ownTest(f))).toEqual([
      ...DOCUMENTS,
      'packages/db/src/database-marks.ts',
    ]);
  });
});

describe('what the app has made', () => {
  it('is known whole: on a migrated database nothing is a stranger', async () => {
    const made = madeByMigrations(migrationTexts());
    expect(made.size).toBeGreaterThan(900);
    const found = await onSuiteDatabase((sql) => strangersIn(sql, made, []));
    // The bench's own logins, when a run of these tests was stopped, are cleared by the next one.
    expect(found.filter((name) => !/^the login cs_(app|auth)_/.test(name))).toEqual([]);
    // The list decides: without it everything the app made is one.
    expect(
      (await onSuiteDatabase((sql) => strangersIn(sql, new Set(), []))).length,
    ).toBeGreaterThan(900);
  });

  it('can be counted on the real tables, by kind and altogether', async () => {
    const count = await onSuiteDatabase(countIn);
    expect(count.kinds.map((k) => k.name)).toEqual([
      'Customers',
      'Leads',
      'Orders',
      'Payments',
      'Files',
      'Team members',
    ]);
    expect(count.total).toBeGreaterThan(500);
  });

  it('covers the schemas the backup copies, so a copy holds all that is dropped', () => {
    const template = readFileSync(join(root, 'infra/aws/backups.yaml'), 'utf8');
    const schemas = /"Name": "SCHEMAS",\s*"Type": "PLAINTEXT",\s*"Value": "([^"]+)"/.exec(template);
    expect(schemas?.[1]?.split(' ').sort()).toEqual([...APP_SCHEMAS].sort());
  });
});

describe('the clean start', () => {
  it('refuses the example settings copied whole into the window', () => {
    const example = Object.fromEntries(
      readFileSync(join(root, '.env.example'), 'utf8')
        .split('\n')
        .filter((line) => /^[A-Z]/.test(line))
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    );
    expect(Object.keys(example).length).toBeGreaterThan(30);
    expect(() => {
      assertOwnShell(example);
    }).toThrow('a whole settings file was copied');
  });

  const names = 'clean-start|cleanStart|clean_start|CLEAN_START';

  it('is named by no workflow, action, script, seed, migration, setting or app', () => {
    const files = filesWith(names).filter((f) => !ownTest(f) && !inFolder(TOOL)(f));
    expect(files).toEqual([
      // Where its copy is kept for 30 days, and the test of that.
      'apps/web/src/backups-template.test.ts',
      ...DOCUMENTS,
      'infra/aws/backups.yaml',
    ]);
  });

  it('has a switch for its rehearsal that only the tests set', () => {
    const files = filesWith('rehearsal: true|rehearsal = true').filter((f) => f.includes('db/'));
    expect(files.filter((f) => !ownTest(f))).toEqual([]);
  });

  it('is imported by nothing outside its folder and its tests', () => {
    const files = filesWith("from '[^']*(clean-start|cleanStart)[^']*'").filter(
      (f) => !ownTest(f) && !inFolder(TOOL)(f),
    );
    expect(files).toEqual([]);
  });

  it('has no command yet, and no file that empties: its work is a port the tests fill', () => {
    const files = filesWith('.').filter(inFolder(TOOL));
    expect(
      files.map((f) => f.slice(TOOL.length + 1)).filter((f) => !f.endsWith('.test.ts')),
    ).toEqual([
      'address.ts',
      'commit.ts',
      'contents.ts',
      'copy-store.ts',
      'copy.ts',
      'database.ts',
      'files-store.ts',
      'known.ts',
      'look.ts',
      'pg-tools.ts',
      'refusal.ts',
      'run.ts',
      'site.ts',
      'starter.ts',
    ]);
    for (const file of files.filter((f) => !f.endsWith('.test.ts'))) {
      const text = readFileSync(join(root, file), 'utf8');
      expect([file, /\b(drop|truncate|delete)\s+(schema|table|from|owned)\b/i.test(text)]).toEqual([
        file,
        false,
      ]);
      expect([file, text.includes('process.argv')]).toEqual([file, false]);
      // It never reads a .env file: `env.ts` loads one when it is imported.
      expect([file, /from '[^']*(\/env|\/migrate|dotenv|testing)[^']*'/.test(text)]).toEqual([
        file,
        false,
      ]);
    }
  });
});
