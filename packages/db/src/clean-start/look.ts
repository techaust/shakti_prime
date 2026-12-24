import { LOGIN_ROLES } from '../login-roles';
import { assertNamed, readTarget, shellProblems } from './address';
import { assertSameCommit, ownCommit } from './commit';
import {
  assertLocks,
  assertNobodyElse,
  assertNoStrangers,
  assertOwnMigrations,
  assertRights,
  CleanStartDatabase,
  clockIn,
  countIn,
  phaseIn,
} from './database';
import { pgRestore } from './pg-tools';
import { CleanStartRefused } from './refusal';
import { noWork, show, type CleanStartTools } from './run';
import { assertSiteShut } from './site';
import { starterProblems } from './starter';

/**
 * Goes through the clean start's order as far as the question and says everything it would refuse
 * for, not the first reason alone, so that nothing is found out only on the day. It changes nothing:
 * it reads in transactions that may not write, takes none of the run's locks, and tries the rights
 * in a transaction that is taken back. It asks for no copy, and works while the site serves.
 */
export async function lookAhead(
  tools: Omit<CleanStartTools, 'work'>,
): Promise<readonly CleanStartRefused[]> {
  const { env, terminal, loginRoles = LOGIN_ROLES } = tools;
  const found: CleanStartRefused[] = [];
  const unseen: string[] = [];
  const check = async <T>(run: () => T | Promise<T>): Promise<T | undefined> => {
    try {
      return await run();
    } catch (error) {
      found.push(
        error instanceof CleanStartRefused
          ? error
          : new CleanStartRefused('work-failed', undefined, 'untouched', { cause: error }),
      );
      return undefined;
    }
  };
  const end = () => {
    terminal.say('');
    if (found.length === 0) {
      terminal.say('Nothing here would stop the clean start now.');
    } else {
      terminal.say(`The clean start would refuse now. Reasons: ${String(found.length)}.`);
      found.forEach((problem, i) => {
        terminal.say(`  ${String(i + 1)}. ${problem.message.split('\n')[0] ?? ''}`);
      });
    }
    for (const what of unseen) terminal.say(`  Not looked at, because of the above: ${what}`);
    terminal.say('Known only on the day: the copy, and whether something holds a table.');
    terminal.say('This was a look. Nothing was changed.');
    return found;
  };

  const starter = starterProblems(env, terminal);
  const { target, problems } = readTarget(env, tools.rehearsal);
  found.push(...starter, ...shellProblems(env), ...problems);
  await check(() => pgRestore(env));
  // Without a person, or an address that is whole, nothing may be opened.
  if (starter.length > 0 || target === undefined) {
    unseen.push('the project, the database, the site and the files');
    return end();
  }
  const named = await check(async () => {
    assertNamed(target, await terminal.ask("Type the reference of this database's project"));
    return true;
  });
  if (named !== true) {
    unseen.push('the database, the site and the files');
    return end();
  }
  await check(() => tools.files(target).left());

  const database = await check(() => CleanStartDatabase.open(target.url, env, true));
  if (database === undefined) {
    unseen.push('what stands in the database, and the site');
    return end();
  }
  try {
    await check(() => database.look((tx) => assertNobodyElse(tx, 'run')));
    await check(() => database.look((tx) => assertNobodyElse(tx, 'release')));
    const phase = await check(() => database.look(phaseIn));
    if (phase !== undefined) await check(() => database.look(assertOwnMigrations));
    await check(() => database.look((tx) => assertNoStrangers(tx, loginRoles)));
    await check(() => database.tryOnly((tx) => assertRights(tx, loginRoles)));
    await check(() => database.look(assertLocks));
    const now = await check(() => database.look(clockIn));
    if (now !== undefined) {
      const own = await check(tools.commit ?? ownCommit);
      await check(async () => {
        const served = await assertSiteShut(tools.fetch, target.site, now);
        if (own !== undefined) assertSameCommit(own, served, target.kind);
      });
    }
    if (phase?.kind === 'again') {
      terminal.say('An earlier clean start was stopped in the middle. The next run would end it.');
      await check(() => database.look((tx) => noWork(tx, 'records-came-back')));
    } else {
      const count = await check(() => database.look(countIn));
      if (count !== undefined) show(terminal, count);
    }
  } finally {
    await database.close();
  }
  return end();
}
