import type postgres from 'postgres';
import { LOGIN_ROLES } from '../login-roles';
import { assertNamed, assertOwnShell, cleanStartTarget, type CleanStartTarget } from './address';
import { assertWithinTheHour, checkCopy, keptUntil, readKeptLine, type CheckedCopy } from './copy';
import { assertSameCommit, ownCommit, type OwnCommit } from './commit';
import type { CopyStore } from './copy-store';
import {
  assertCopied,
  assertNoStrangers,
  assertPhase,
  CleanStartDatabase,
  clearNote,
  clockIn,
  lockTables,
  noteStartedFresh,
  noteUnderWay,
  setLogins,
  working,
  workIn,
  type DatabaseCount,
} from './database';
import type { FilesStore } from './files-store';
import { pgRestore } from './pg-tools';
import { CleanStartRefused, refuse, type RefusalCode, type Standing } from './refusal';
import { assertSiteShut } from './site';
import { assertPerson, type Terminal } from './starter';

/**
 * What empties the database and starts it again (`work.ts`). Most tests fill it with a stand-in that
 * works on a small database of its own; the rehearsal runs the real one.
 */
export interface CleanStartWork {
  /** Takes every record out, in the transaction given and nowhere else. */
  empty: (tx: postgres.TransactionSql) => Promise<void>;
  /** Drops everything the app made, a few things in each transaction it asks for. */
  clear: (
    transaction: (run: (tx: postgres.TransactionSql) => Promise<boolean>) => Promise<boolean>,
  ) => Promise<void>;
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
  /** The commit this runs from, read from git unless a test gives its own. */
  commit?: () => Promise<OwnCommit>;
  /** The tests' alone: a local database called `postgres`, the only one that schedules jobs. */
  rehearsal?: true;
}

const TIMES_ASKED = 3;

/** What some refusals mean once this run has emptied the database, where its note was a moment ago. */
const AFTER_THE_EMPTYING: Partial<Record<RefusalCode, Standing>> = {
  // An end leaves the day of the clean start behind.
  live: 'ended',
  'no-mark': 'note-gone',
  'other-mark': 'note-gone',
  'connection-changed': 'lost',
  'database-unreadable': 'lost',
};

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

/** Until when the copy of a run is kept, by the time in its name; the backup removes it after a day. */
export function sayWayBack(terminal: Terminal, key: string, now: Date): void {
  const at = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-\d+\.dump$/.exec(key);
  if (at === null) return;
  const [, year, month, day, hours, minutes, seconds] = at;
  const until = keptUntil(
    new Date(
      `${year ?? ''}-${month ?? ''}-${day ?? ''}T${hours ?? ''}:${minutes ?? ''}:${seconds ?? ''}Z`,
    ),
  );
  terminal.say(
    until > now
      ? `The copy is kept until ${when(until)}; until then it is the way back.`
      : 'The copy is no longer kept: there is no way back to what stood here before.',
  );
}

const few = (names: readonly string[]) =>
  `${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${String(names.length - 5)} more` : ''}`;

export async function noWork(
  tx: postgres.ISql,
  code: 'records-came-back' | 'records-left',
): Promise<void> {
  const work = await workIn(tx);
  if (work.length > 0) refuse(code, few(work));
}

export async function agree(terminal: Terminal, words: string, first = ''): Promise<void> {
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
  const target = cleanStartTarget(env, tools.rehearsal);
  assertNamed(target, await terminal.ask("Type the reference of this database's project"));

  const database = await CleanStartDatabase.open(target.url, env);
  let standing: Standing = 'untouched';
  let said = false;
  const siteShut = async () => {
    const served = await assertSiteShut(tools.fetch, target.site, await database.now());
    const own = await (tools.commit ?? ownCommit)();
    if (!said) terminal.say(`This runs from the commit ${own.sha.slice(0, 9)}.`);
    said = true;
    assertSameCommit(own, served, target.kind);
  };

  const files = tools.files(target);
  /** The files are the owner's to empty, last; the run does not end while one is there. */
  const filesGone = async () => {
    for (let asked = 0; asked < TIMES_ASKED; asked += 1) {
      const { files: left, more } = await files.left();
      if (left === 0) return;
      terminal.say(`Files in the store: ${String(left)}${more ? ' or more' : ''}.`);
      await agree(terminal, 'the files are gone', files.empty);
    }
    const { files: left } = await files.left();
    if (left > 0) refuse('files-left', `at least ${String(left)}`);
  };

  /** One transaction: the logins barred, every record gone, the note in the mark's place. */
  const empty = (copy: CheckedCopy | undefined) =>
    database.transaction(async (tx) => {
      await lockTables(tx);
      await assertPhase(tx, copy === undefined ? 'again' : 'first');
      await assertNoStrangers(tx, loginRoles);
      const now = await clockIn(tx);
      if (copy === undefined) {
        await noWork(tx, 'records-came-back');
      } else {
        assertWithinTheHour(copy.startedAt, now);
        await assertCopied(tx, copy.contents);
      }
      await setLogins(tx, loginRoles, false);
      await working(() => work.empty(tx));
      await noWork(tx, 'records-left');
      // Read last, so that a mark set while this worked still stops it.
      await assertPhase(tx, copy === undefined ? 'again' : 'first');
      await noteUnderWay(tx, now, copy);
      // The commit comes next: if its answer is lost, only the database knows.
      standing = 'unknown';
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
    terminal.say(`It is the only way back, and is kept until ${when(keptUntil(copy.keptAt))}.`);
    await database.assertCopied(copy.contents);
    const count = await database.count();
    show(terminal, count);
    await agree(terminal, `remove ${String(count.total)} records`);
    await siteShut();
    await empty(copy);
  };

  const firstDay = async (tx: postgres.TransactionSql) => {
    await assertPhase(tx, 'again');
    const problems = await working(() => tools.work.problems(tx));
    const work = await workIn(tx);
    if (work.length > 0) problems.push(`it holds records already: ${few(work)}`);
    if (problems.length > 0) refuse('not-first-day', problems.join('; '));
  };

  const secondTime = async (copy: string) => {
    terminal.say(`An earlier clean start was stopped in the middle. Its copy is ${copy}.`);
    sayWayBack(terminal, copy, await database.now());
    await database.transaction((tx) => noWork(tx, 'records-came-back'));
    await agree(terminal, 'finish the clean start');
    await siteShut();
    await empty(undefined);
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
    await working(() => work.clear((run) => database.transaction((tx) => working(() => run(tx)))));
    terminal.say('Everything the app had made is removed.');
    // These two work on connections of their own: only while this run still holds its session.
    await database.now();
    await working(() => work.migrate());
    terminal.say('The tables are made again.');
    await database.now();
    await working(() => work.seed());
    terminal.say('The companies, roles and lists are in place again.');

    // Before the files go, which no copy holds, the database must be known to be good.
    await database.transaction((tx) => firstDay(tx));
    terminal.say('The database is as on its first day.');
    await filesGone();

    await siteShut();
    await database.transaction(async (tx) => {
      await firstDay(tx);
      await clearNote(tx);
      await noteStartedFresh(tx);
      await setLogins(tx, loginRoles, true);
      standing = 'ending';
    });
    terminal.say('The clean start is done, and its mark is gone: it can never run here again.');
    terminal.say('The site is still shut: open it only once the steps that follow are done.');
  } catch (error) {
    if (error instanceof CleanStartRefused) {
      // That refusal is read from the note of a run that is still open.
      const early = error.code === 'live-too-early' && standing === 'untouched';
      const later = standing === 'emptied' ? AFTER_THE_EMPTYING[error.code] : undefined;
      throw error.at(early ? 'earlier-run' : (later ?? standing));
    }
    throw new CleanStartRefused('work-failed', undefined, standing, { cause: error });
  } finally {
    await database.close();
  }
}
