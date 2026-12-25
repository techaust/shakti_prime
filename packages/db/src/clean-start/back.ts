import type postgres from 'postgres';
import { readDatabaseMarks } from '../database-marks';
import { LOGIN_ROLES } from '../login-roles';
import { assertNamed, assertOwnShell, cleanStartTarget } from './address';
import { checkCopy, keptKey, readKeptLine } from './copy';
import {
  assertNoHold,
  assertNoStrangers,
  assertNoteStands,
  assertRights,
  CleanStartDatabase,
  lockTables,
  phaseIn,
  sameWritten,
  setLogins,
  startedFreshOn,
  working,
  writtenSince,
  type Note,
  type Written,
} from './database';
import { pgRestore } from './pg-tools';
import { CleanStartRefused, refuse, type Standing } from './refusal';
import { agree, clearAll, showWritten, when, type CleanStartTools } from './run';
import { assertSiteShut } from './site';
import { assertPerson } from './starter';

/** When a clean start emptied this database, and its note while none has ended it. */
interface Emptied {
  since: Date;
  note?: Note;
}

/** Refuses unless a clean start emptied this database, or was cut off while it did. */
async function emptiedIn(tx: postgres.ISql): Promise<Emptied> {
  const day = await startedFreshOn(tx);
  if (day !== undefined && (await readDatabaseMarks(tx)).database === null) return { since: day };
  // The marks' own refusals first: the owner's words at go-live, no mark at all, another one.
  const phase = await phaseIn(tx);
  if (phase.kind === 'first') return refuse('not-emptied');
  return { since: phase.since, note: phase };
}

/**
 * What was written here since. Behind the note nobody of the app can sign in, so it is the owner's
 * own, and may be asked for by its number. After an ended clean start it is the group's first work.
 */
async function writtenIn(tx: postgres.ISql, { since, note }: Emptied): Promise<Written> {
  const written = await writtenSince(tx, since);
  if (note === undefined && written.total > 0) {
    refuse('work-begun', written.tables.map(({ name }) => name).join(', '));
  }
  return written;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Refuses a copy but the one the clean start here was made with: its note names it, or its day. */
function assertItsCopy(copy: { key: string; sha256: string; keptAt: Date }, from: Emptied): void {
  if (from.note !== undefined) {
    const { copy: key, sha256 } = from.note;
    if (copy.key !== key || copy.sha256 !== sha256) refuse('copy-of-another-run', keptKey(key));
    return;
  }
  // A run may go over midnight.
  const days = (copy.keptAt.getTime() - from.since.getTime()) / DAY_MS;
  if (days < -1 || days > 1) refuse('copy-of-another-run', `the day was ${when(from.since)}`);
}

/**
 * Makes room for the copy of a clean start, the way back from it: `pg_restore` cannot put a copy over
 * the app's partitioned tables, only into a database without them. The copy is opened and read to its
 * end first. Then it drops what the migrations and the seed made and nothing else: with one record of
 * the group's in it, it refuses. The app's logins stay barred, and the owner lets them in once the
 * copy is back (docs/runbooks/deploy.md).
 */
export async function makeRoom(tools: CleanStartTools): Promise<void> {
  const { env, terminal, loginRoles = LOGIN_ROLES } = tools;
  assertPerson(env, terminal);
  assertOwnShell(env);
  const target = cleanStartTarget(env, tools.rehearsal);
  assertNamed(target, await terminal.ask("Type the reference of this database's project"));
  const database = await CleanStartDatabase.open(target.url, env);
  let standing: Standing = 'untouched';
  const siteShut = async () => {
    await assertSiteShut(tools.fetch, target.site, await database.now());
  };
  try {
    const emptied = await database.look(async (tx) => {
      await assertNoteStands(tx, loginRoles);
      return emptiedIn(tx);
    });
    const written = await database.transaction(async (tx) => {
      const found = await writtenIn(tx, emptied);
      await assertNoHold(tx);
      await assertNoStrangers(tx, loginRoles);
      await assertRights(tx, loginRoles);
      return found;
    });
    await siteShut();
    const line = await terminal.ask(
      'Paste the line of the copy that this clean start was made with, from "Kept" on. It stands in the record of that day',
    );
    const named = readKeptLine(line, target.kind);
    assertItsCopy(named, emptied);
    const copy = await checkCopy(named, {
      store: tools.copies(target),
      read: await pgRestore(env),
      now: await database.now(),
      tables: [],
      anyAge: 'kept',
    });
    terminal.say(`The copy opens and is whole. It was started on ${when(copy.startedAt)}.`);
    if (written.total > 0) {
      showWritten(terminal, written);
      await agree(terminal, `remove ${String(written.total)} records`);
    }
    await agree(
      terminal,
      'make room for the copy',
      'This removes the empty tables, so that the copy of the clean start can be put back.',
    );
    await siteShut();
    await database.transaction(async (tx) => {
      await lockTables(tx);
      const now = await emptiedIn(tx);
      if (!sameWritten(await writtenIn(tx, now), written)) refuse('written-behind');
      await setLogins(tx, loginRoles, false);
      // Its number was agreed to; a table is dropped only when it holds none.
      if (written.total > 0) await working(() => tools.work.empty(tx));
      // The commit comes next: if its answer is lost, only the database knows.
      standing = 'barring';
    });
    standing = 'no-room';
    await database.signOut(loginRoles);
    await clearAll(database, tools.work, loginRoles);
    terminal.say("There is room for the copy now, and the app's logins are barred.");
    terminal.say('The site must stay shut. Put the copy back now, with the steps of the runbook.');
  } catch (error) {
    if (error instanceof CleanStartRefused) throw error.at(standing);
    throw new CleanStartRefused('work-failed', undefined, standing, { cause: error });
  } finally {
    await database.close();
  }
}
