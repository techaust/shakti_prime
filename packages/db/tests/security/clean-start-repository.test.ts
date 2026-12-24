import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { GO_LIVE_PLACE, PRE_LAUNCH_MARK } from '../../src/database-marks';
import { asMigrator, closeDb } from '../../src/testing/index';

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
/** The tool's own tests, which work on databases of their own (`support/clean-start-bench.ts`). */
const ownTest = (file: string) =>
  inFolder(TESTS)(file) && file.slice(TESTS.length).includes('clean-start-');

describe('the pre-launch mark', () => {
  it('has its words in the one file that reads it, and in no other but its tests and documents', () => {
    const files = filesWith('shakti pre-?launch|made-up data only').filter((f) => !ownTest(f));
    expect(files).toEqual([...DOCUMENTS, 'packages/db/src/database-marks.ts']);
  });

  it('is written by nothing: a comment on a database is made only where the run takes it off', () => {
    const comments = 'comment\\s+on\\s+database|pg_shdescription|pg_catalog\\.pg_description';
    const files = filesWith(comments).filter((f) => !ownTest(f));
    expect(files).toEqual([...DOCUMENTS, `${TOOL}/database.ts`]);
    const statements = readFileSync(join(root, TOOL, 'database.ts'), 'utf8').match(
      /comment on database[^`]*/gi,
    );
    // The note that a clean start is under way, and its end; never the mark's words.
    expect(statements?.map((s) => s.replace(/\s+/g, ' '))).toEqual([
      'comment on database %I is %L',
      'comment on database %I is null',
    ]);
  });

  it('has no words split over a constant that a writer could join: only its reader imports them', () => {
    const users = filesWith('PRE_LAUNCH_MARK').filter((f) => !ownTest(f));
    expect(users).toEqual([
      'packages/db/src/database-marks.test.ts',
      'packages/db/src/database-marks.ts',
    ]);
  });

  it('is on no database that the migrations and the seed made', async () => {
    await asMigrator(async (tx) => {
      const [row] = (await tx.execute(sql`
        select shobj_description(d.oid, 'pg_database') as mark,
               obj_description('public'::regnamespace, 'pg_namespace') as live
          from pg_database d where d.datname = current_database()`)) as unknown as {
        mark: string | null;
        live: string | null;
      }[];
      expect(row?.mark).not.toBe(PRE_LAUNCH_MARK);
      expect(row?.live ?? '').not.toMatch(/shakti/i);
    });
  });
  afterAll(closeDb);
});

describe('the mark of go-live', () => {
  it('is set by nothing in the repository', () => {
    expect(GO_LIVE_PLACE).toBe('the comment on the schema public');
    const files = filesWith('comment\\s+on\\s+schema').filter((f) => !ownTest(f));
    expect(files).toEqual([]);
  });
});

describe('the clean start', () => {
  const names = 'clean-start|cleanStart|clean_start|CLEAN_START';

  it('is named by no workflow, action, script, seed, migration, setting or app', () => {
    const files = filesWith(names).filter((f) => !ownTest(f) && !inFolder(TOOL)(f));
    // The error's words in the marks' reader are the one mention in the code outside its folder.
    expect(files).toEqual(DOCUMENTS);
  });

  it('is imported by nothing outside its folder and its tests', () => {
    const files = filesWith("from '[^']*(clean-start|cleanStart)[^']*'").filter(
      (f) => !ownTest(f) && !inFolder(TOOL)(f),
    );
    expect(files).toEqual([]);
  });

  it('has no command yet, and no file that empties: its work is a port the tests fill', () => {
    const files = filesWith('.').filter(inFolder(TOOL));
    expect(files.map((f) => f.slice(TOOL.length + 1)).filter((f) => !f.endsWith('.test.ts'))).toEqual(
      [
        'address.ts',
        'copy-store.ts',
        'copy.ts',
        'database.ts',
        'pg-tools.ts',
        'refusal.ts',
        'run.ts',
        'site.ts',
        'starter.ts',
      ],
    );
    for (const file of files.filter((f) => !f.endsWith('.test.ts'))) {
      const text = readFileSync(join(root, file), 'utf8');
      expect([file, /\b(drop|truncate|delete)\s+(schema|table|from|owned)\b/i.test(text)]).toEqual([
        file,
        false,
      ]);
      expect([file, text.includes('process.argv') || text.includes('import.meta')]).toEqual([
        file,
        false,
      ]);
      // It never reads a .env file: `env.ts` loads one when it is imported.
      expect([file, /from '[^']*(\/env|\/migrate|dotenv|testing)[^']*'/.test(text)]).toEqual([
        file,
        false,
      ]);
    }
  });
});
