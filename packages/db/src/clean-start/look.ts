import { LOGIN_ROLES } from '../login-roles';
import { assertNamed, readTarget, shellProblems } from './address';
import { assertSameCommit, ownCommit } from './commit';
import { assertWithinTheHour, checkCopy, readKeptLine } from './copy';
import {
  assertLocks,
  assertNobodyElse,
  assertNoHold,
  assertNoStrangers,
  assertOwnMigrations,
  assertRights,
  CleanStartDatabase,
  clockIn,
  countIn,
  identityIn,
  writtenSince,
  type Phase,
} from './database';
import { jobsLacking } from './known';
import { pgRestore } from './pg-tools';
import { CleanStartRefused } from './refusal';
import { show, showWritten, when, type CleanStartTools } from './run';
import { assertSiteShut } from './site';
import { starterProblems } from './starter';

/**
 * Goes through the clean start's order as far as the question and says everything it would refuse
 * for, not the first reason alone, so that nothing is found out only on the day. It changes nothing:
 * it reads in transactions that may not write, takes none of the run's locks, and tries the rights
 * in a transaction that is taken back. It works while the site serves, and opens a copy when one is
 * named, whatever its age: so that a computer that cannot open one is found out a week before.
 */
export async function lookAhead(
  tools: Omit<CleanStartTools, 'work'>,
): Promise<readonly CleanStartRefused[]> {
  const { env, terminal, loginRoles = LOGIN_ROLES } = tools;
  const found: CleanStartRefused[] = [];
  const unseen: string[] = [];
  const more: string[] = [];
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
    more.forEach((line) => {
      terminal.say(line);
    });
    terminal.say(
      'Known only on the day: whether the copy is still what stands here, and whether something holds a table.',
    );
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
  const rightProject = await check(async () => {
    assertNamed(target, await terminal.ask("Type the reference of this database's project"));
    return true;
  });
  if (rightProject !== true) {
    unseen.push('the database, the site and the files');
    return end();
  }
  await check(() => tools.files(target).left());

  const database = await check(() => CleanStartDatabase.open(target.url, env, true));
  if (database === undefined) {
    unseen.push('what stands in the database, and the site');
    return end();
  }
  const named = async (now: Date, phase: Phase) => {
    const line = await terminal.ask(
      'To have a copy opened too, paste the last line it printed, from "Kept" on. Without one, press Enter',
    );
    if (line.trim() === '') {
      more.push('No copy was named, so none was opened.');
      return;
    }
    const first = phase.kind === 'first' ? await database.look(identityIn) : undefined;
    const copy = await checkCopy(readKeptLine(line, target.kind), {
      store: tools.copies(target),
      read: await pgRestore(env),
      now,
      tables: [],
      ...first,
      anyAge: 'any',
    });
    more.push(`The copy opens and is whole. It was started on ${when(copy.startedAt)}.`);
    try {
      assertWithinTheHour(copy.startedAt, now);
    } catch {
      more.push('It is older than an hour: the clean start itself needs a new one.');
    }
  };
  /** After the connection is gone each further question would only wait and say the same. */
  const gone = () => found.some(({ code }) => code === 'database-unreadable');
  const ask = <T>(run: () => T | Promise<T>) => (gone() ? undefined : check(run));
  try {
    await ask(() => database.look((tx) => assertNobodyElse(tx, 'run')));
    await ask(() => database.look((tx) => assertNobodyElse(tx, 'release')));
    const phase = await ask(() => database.phase(loginRoles));
    if (phase !== undefined) await ask(() => database.look((tx) => assertOwnMigrations(tx)));
    await ask(() => database.look((tx) => assertNoStrangers(tx, loginRoles)));
    await ask(() => database.look(assertNoHold));
    await ask(() => database.tryOnly((tx) => assertRights(tx, loginRoles)));
    await ask(() => database.look(assertLocks));
    const now = await ask(() => database.look(clockIn));
    if (now !== undefined) {
      const own = await check(tools.commit ?? ownCommit);
      await check(async () => {
        const served = await assertSiteShut(tools.fetch, target.site, now);
        if (own !== undefined) assertSameCommit(own, served, target.kind);
      });
    }
    if (phase?.kind === 'again') {
      terminal.say('An earlier clean start was stopped in the middle. The next run would end it.');
      const written = await ask(() => database.look((tx) => writtenSince(tx, phase.since)));
      if (written !== undefined && written.total > 0) {
        showWritten(terminal, written);
        terminal.say('The next run asks for that number before it removes them.');
      }
    } else {
      const count = await ask(() => database.look(countIn));
      if (count !== undefined) show(terminal, count);
      await ask(() => database.look(identityIn));
      const lacking = await ask(() => database.look(jobsLacking));
      if (lacking !== undefined && lacking.length > 0) {
        more.push(`Jobs that are not scheduled here: ${lacking.join(', ')}.`);
      }
    }
    if (now !== undefined && phase !== undefined) await ask(() => named(now, phase));
    if (gone()) {
      unseen.push(
        `whatever stands in the database and is not named above${now === undefined ? ', and the site' : ''}`,
      );
    }
  } finally {
    await database.close();
  }
  return end();
}
