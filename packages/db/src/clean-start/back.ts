import type postgres from 'postgres';
import { readDatabaseMarks, STARTED_FRESH } from '../database-marks';
import { LOGIN_ROLES } from '../login-roles';
import { assertNamed, assertOwnShell, cleanStartTarget } from './address';
import {
  assertRights,
  CleanStartDatabase,
  lockTables,
  phaseIn,
  setLogins,
  working,
} from './database';
import { CleanStartRefused, refuse, type Standing } from './refusal';
import { agree, noWork, type CleanStartTools } from './run';
import { assertSiteShut } from './site';
import { assertPerson } from './starter';

/** Refuses unless a clean start emptied this database, or was cut off while it did. */
async function assertStartedFresh(tx: postgres.ISql): Promise<void> {
  const marks = await readDatabaseMarks(tx);
  const [row] = await tx<{ words: string | null }[]>`
    select obj_description('public'::regnamespace, 'pg_namespace') as words`;
  if (row?.words?.startsWith(STARTED_FRESH) === true && marks.database === null) return;
  // The marks' own refusals first: the owner's words at go-live, no mark at all, another one.
  if ((await phaseIn(tx)).kind === 'first') refuse('not-emptied');
}

/**
 * Makes room for the copy of a clean start, the way back from it: `pg_restore` cannot put a copy over
 * the app's partitioned tables, only into a database without them. It drops what the migrations and
 * the seed made and nothing else: with one record of anybody's in it, it refuses. The app's logins
 * stay barred, and the owner lets them in once the copy is back (docs/runbooks/deploy.md).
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
    await database.look(assertStartedFresh);
    await database.transaction(async (tx) => {
      await noWork(tx, 'records-came-back');
      await assertRights(tx, loginRoles);
    });
    await siteShut();
    await agree(
      terminal,
      'make room for the copy',
      'This removes the empty tables, so that the copy of the clean start can be put back.',
    );
    await siteShut();
    await database.transaction(async (tx) => {
      await lockTables(tx);
      await assertStartedFresh(tx);
      await noWork(tx, 'records-came-back');
      await setLogins(tx, loginRoles, false);
    });
    standing = 'no-room';
    await database.signOut(loginRoles);
    await working(() =>
      tools.work.clear((run) => database.transaction((tx) => working(() => run(tx)))),
    );
    terminal.say("There is room for the copy now, and the app's logins are barred.");
    terminal.say('The site must stay shut. Put the copy back now, with the steps of the runbook.');
  } catch (error) {
    if (error instanceof CleanStartRefused) throw error.at(standing);
    throw new CleanStartRefused('work-failed', undefined, standing, { cause: error });
  } finally {
    await database.close();
  }
}
