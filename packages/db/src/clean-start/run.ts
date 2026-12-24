import type postgres from 'postgres';
import { LOGIN_ROLES } from '../login-roles';
import { assertNamed, assertOwnShell, cleanStartTarget, type CleanStartTarget } from './address';
import { assertWithinTheHour, checkCopy, readKeptLine, type CheckedCopy } from './copy';
import type { CopyStore } from './copy-store';
import {
  assertNoStrangers,
  assertPhase,
  CleanStartDatabase,
  clearNote,
  clockIn,
  countIn,
  lockTables,
  noteUnderWay,
  recordsIn,
  setLogins,
  working,
  type DatabaseCount,
} from './database';
import type { FilesStore } from './files-store';
import { pgRestore } from './pg-tools';
import { CleanStartRefused, refuse, type Standing } from './refusal';
import { assertSiteShut } from './site';
import { assertPerson, type Terminal } from './starter';

/**
 * What empties the database and starts it again. Nothing fills this yet but the tests' stand-in,
 * which works on databases of its own (docs/runs/phase7/production-only.md, the early check).
 */
export interface CleanStartWork {
  /** Drops everything the app made, in the transaction given and nowhere else. */
  empty: (tx: postgres.TransactionSql) => Promise<void>;
  migrate: () => Promise<void>;
  seed: () => Promise<void>;
  /** What is not as on a database's first day, in plain words. */
  problems: (tx: postgres.TransactionSql) => Promise<string[]>;
}

export interface CleanStartTools {
  env: Readonly<Record<string, string | undefined>>;
  terminal: Terminal;
  fetch: typeof fetch;
  copies: (target: CleanStartTarget) => CopyStore;
  files: (target: CleanStartTarget) => FilesStore;
  work: CleanStartWork;
  /** The app's logins, barred while a clean start is under way; the tests have their own. */
  loginRoles?: readonly string[];
}

const TIMES_ASKED = 3;

const inIndia = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export const when = (at: Date) => inIndia.format(at).replaceAll('/', '-').replace(',', '');

export function show(terminal: Terminal, count: DatabaseCount): void {
  terminal.say('This would be removed from the database, for good:');
  for (const { name, rows, last } of count.kinds) {
    const by = last === undefined ? '' : `, the last made by ${last.by} on ${when(last.at)}`;
    terminal.say(`  ${name}: ${String(rows)}${by}`);
  }
  terminal.say(`  All records together: ${String(count.total)}`);
}

async function agree(terminal: Terminal, words: string, first = ''): Promise<void> {
  const typed = await terminal.ask(`${first === '' ? '' : `${first}\n`}To go on, type: ${words}`);
  if (typed.trim() !== words) refuse('not-agreed');
}

/**
 * Empties the group's database once, before its first real record, and starts it again as on its
 * first day. The order and every refusal are written down in docs/runs/phase7/production-only.md.
 * It throws `CleanStartRefused`, whose message says what is so, what to do, and what stands in the
 * database; when it returns, the database is as on its first day, without a mark, and the site is
 * still shut.
 */
export async function cleanStart(tools: CleanStartTools): Promise<void> {
  const { env, terminal, work, loginRoles = LOGIN_ROLES } = tools;
  assertPerson(env, terminal);
  assertOwnShell(env);
  const target = cleanStartTarget(env);
  assertNamed(target, await terminal.ask("Type the reference of this database's project"));

  const database = await CleanStartDatabase.open(target.url, env);
  let standing: Standing = 'untouched';
  const siteShut = async () => {
    await assertSiteShut(tools.fetch, target.site, await database.now());
  };

  const files = tools.files(target);
  /** The files are the owner's to empty, last; the run does not end while one is there. */
  const filesGone = async () => {
    for (let asked = 0; asked < TIMES_ASKED; asked += 1) {
      const { files: left, more } = await files.left();
      if (left === 0) return;
      terminal.say(`Files in the store: ${String(left)}${more ? ' or more' : ''}.`);
      await agree(
        terminal,
        'the files are gone',
        'Empty the store in the S3 console now, with every earlier version.',
      );
    }
    const { files: left } = await files.left();
    if (left > 0) refuse('files-left', `at least ${String(left)}`);
  };

  /** One transaction: the logins barred, everything dropped, the note in the mark's place. */
  const empty = (shown: DatabaseCount | undefined, copy: CheckedCopy | undefined) =>
    database.transaction(async (tx) => {
      await lockTables(tx);
      await assertPhase(tx, copy === undefined ? 'again' : 'first');
      await assertNoStrangers(tx, loginRoles);
      const now = await clockIn(tx);
      if (copy === undefined) {
        if ((await recordsIn(tx)) > 0) refuse('records-came-back');
      } else {
        assertWithinTheHour(copy.startedAt, now);
        const { tables } = await countIn(tx);
        if (tables.join('\n') !== shown?.tables.join('\n')) return false;
      }
      await setLogins(tx, loginRoles, false);
      await working(() => work.empty(tx));
      if ((await recordsIn(tx)) > 0) refuse('records-left');
      await noteUnderWay(tx, now, copy);
      // The commit comes next: if its answer is lost, only the database knows.
      standing = 'unknown';
      return true;
    });

  const firstTime = async () => {
    const line = await terminal.ask(
      'Paste the last line that the copy made just now printed, from "Kept" on',
    );
    const named = readKeptLine(line, target.kind);
    const copy = await checkCopy(named, {
      store: tools.copies(target),
      read: await pgRestore(env),
      now: await database.now(),
      ...(await database.identity()),
    });
    terminal.say(`The copy opens. It was started on ${when(copy.startedAt)}.`);
    for (let asked = 0; asked < TIMES_ASKED; asked += 1) {
      const shown = await database.count();
      if (asked > 0) terminal.say('The numbers changed while you were asked. They are now:');
      show(terminal, shown);
      if (shown.newest !== undefined && shown.newest > copy.startedAt) {
        refuse('written-since-copy', when(shown.newest));
      }
      await agree(terminal, `remove ${String(shown.total)} records`);
      await siteShut();
      if (await empty(shown, copy)) return;
    }
    refuse('still-changing');
  };

  const secondTime = async (copy: string) => {
    terminal.say(`An earlier clean start was stopped in the middle. Its copy is ${copy}.`);
    if ((await database.transaction(recordsIn)) > 0) refuse('records-came-back');
    await agree(terminal, 'finish the clean start');
    await siteShut();
    await empty(undefined, undefined);
  };

  try {
    const phase = await database.phase();
    if (phase.kind === 'again') standing = 'earlier-run';
    await database.assertReady(loginRoles);
    await siteShut();
    // Read now, so that the run cannot find out at its end that it may not count them.
    await files.left();
    await (phase.kind === 'first' ? firstTime() : secondTime(phase.copy));

    standing = 'emptied';
    terminal.say("The database is emptied, and the app's logins are barred.");
    await database.signOut(loginRoles);
    terminal.say("The app's logins are signed out.");
    await working(() => work.migrate());
    terminal.say('The tables are made again.');
    await working(() => work.seed());
    terminal.say('The companies, roles and lists are in place again.');

    await filesGone();

    await siteShut();
    await database.transaction(async (tx) => {
      await assertPhase(tx, 'again');
      const problems = await working(() => work.problems(tx));
      if ((await recordsIn(tx)) > 0) problems.push('it holds records already');
      if (problems.length > 0) refuse('not-first-day', problems.join('; '));
      await clearNote(tx);
      await setLogins(tx, loginRoles, true);
    });
    terminal.say('The database is as on its first day, and its mark is gone.');
    terminal.say('The site is still shut: open it only once the steps that follow are done.');
  } catch (error) {
    if (error instanceof CleanStartRefused) throw error.at(standing);
    throw new CleanStartRefused('work-failed', undefined, standing, { cause: error });
  } finally {
    await database.close();
  }
}
