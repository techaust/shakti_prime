import type { Principal } from '@shakti/contracts';
import { withRequestContext, type RequestScope } from '@shakti/db';
import { asMigrator } from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { databaseAuditSink as audit } from '../src/audit/sink';
import type { AnyCommand } from '../src/command/define-command';
import { runCommand } from '../src/command/run-command';
import { databaseOutboxSink as outbox } from '../src/outbox/sink';
import type { FieldCipher } from '../src/privacy/field-cipher';
import { asShownNow } from './schedule-shown';

// Two real transactions at once, for the tests of what each finds when they meet: one command's
// work is done and its transaction kept open until the test commits it, and the test reads from
// `pg_stat_activity` that the other waits, so the order never rests on a timer.

export interface HeldCommand<T> {
  /** The command's server process. */
  pid: number;
  /** Lets the command commit, and answers once it has. */
  commit: () => Promise<T>;
}

/** Runs the command and keeps its transaction open until `commit`. */
export async function heldCommand<T>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  scope: RequestScope = {},
  /** What the command needs of its runtime, such as the cipher that seals a key. */
  runtime: { fieldCipher?: FieldCipher } = {},
): Promise<HeldCommand<T>> {
  let held!: (pid: number) => void;
  let release!: () => void;
  const isHeld = new Promise<number>((resolve) => (held = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  const done = withRequestContext(principal, scope, async (context) => {
    const pressed = await asShownNow(command, input);
    const answer = (await runCommand(
      command,
      { context, audit, outbox, ...runtime },
      pressed,
    )) as T;
    const [me] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
      pid: number;
    }[];
    held(me?.pid ?? 0);
    await released;
    return answer;
  });
  const pid = await Promise.race([
    isHeld,
    done.then(() => {
      throw new Error('the command finished before it was held');
    }),
  ]);
  return {
    pid,
    commit: () => {
      release();
      return done;
    },
  };
}

/**
 * Waits until another server process waits on a lock `pid` holds: 50 ms polls, at most 10 s, or
 * until `over` is aborted.
 */
export async function waitUntilOneWaitsOn(pid: number, over?: AbortSignal): Promise<void> {
  const deadline = Date.now() + 10_000;
  await asMigrator(async (m) => {
    for (;;) {
      const [row] = await m<{ waiting: number }[]>`
        select count(*)::int as waiting
          from pg_stat_activity
         where pid <> ${pid}
           and wait_event_type = 'Lock'
           and ${pid} = any (pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0 || over?.aborted === true) return;
      if (Date.now() > deadline) throw new Error('nothing waited on the held command in 10 s');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

/**
 * Runs `other` while the held command's transaction is open, commits the held one once the other
 * waits on it (or is over without waiting, as when nothing holds it back), and answers what each
 * came to: the other's refusal reason when it was refused.
 */
export async function meets<T, U>(
  held: HeldCommand<T>,
  other: () => Promise<U>,
): Promise<{ held: T; waited: boolean; other: U | undefined; refused: unknown }> {
  const running = other().then(
    (answer) => ({ other: answer as U | undefined, refused: undefined as unknown }),
    (error: unknown) => ({
      other: undefined,
      refused: (error as { details?: { reason?: unknown } }).details?.reason ?? error,
    }),
  );
  const over = new AbortController();
  let waited = false;
  let first: T;
  try {
    waited = await Promise.race([
      waitUntilOneWaitsOn(held.pid, over.signal).then(() => true),
      running.then(() => false),
    ]);
  } finally {
    over.abort();
    first = await held.commit();
  }
  return { held: first, waited, ...(await running) };
}
