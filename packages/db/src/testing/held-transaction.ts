import type { Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { RequestContext } from '../context';
// The index re-exports this module; both are read only when a test calls them.
import { asMigrator, asPrincipal } from './index';

// Two writers at once, in an order that never rests on a timer: the first keeps its transaction
// open, its locks taken, until the database shows the second waiting on it.

export interface Held<T> {
  /** The held transaction's server process. */
  pid: number;
  /** Lets the held transaction commit. */
  release: () => void;
  /** What the work answered, once it committed. */
  done: Promise<T>;
}

/** Runs `work` as `principal` and keeps its transaction open, its locks held, until released. */
export async function holding<T>(
  principal: Principal,
  work: (context: RequestContext) => Promise<T>,
): Promise<Held<T>> {
  let held!: (pid: number) => void;
  let release!: () => void;
  const isHeld = new Promise<number>((resolve) => (held = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  const done = asPrincipal(principal, async (context) => {
    const out = await work(context);
    const [me] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
      pid: number;
    }[];
    held(me?.pid ?? 0);
    await released;
    return out;
  });
  const pid = await Promise.race([
    isHeld,
    done.then(() => {
      throw new Error('the held work finished before it was held');
    }),
  ]);
  return { pid, release, done };
}

/**
 * Waits until another server process waits on a lock `pid` holds, and answers that process: 50 ms
 * polls, at most 10 s.
 */
export async function waitUntilBlockedBy(pid: number): Promise<number> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const [row] = await asMigrator(
      (m) => m<{ pid: number }[]>`
        select pid
          from pg_stat_activity
         where pid <> ${pid}
           and wait_event_type = 'Lock'
           and ${pid} = any (pg_blocking_pids(pid))
         order by pid
         limit 1`,
    );
    if (row !== undefined) return row.pid;
    if (Date.now() > deadline) throw new Error('nothing waited on the held transaction in 10 s');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
