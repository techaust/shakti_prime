import { asMigrator } from '@shakti/db/testing';
import { expect } from 'vitest';

function signal() {
  let give: () => void = () => undefined;
  const given = new Promise<void>((resolve) => {
    give = resolve;
  });
  return { given, give };
}

/**
 * Runs two commands across each other: `first` has done its work and not finished (`held`) when
 * `second` begins, and finishes once `second` waits for it, or has ended without waiting. Answers how
 * the second ended. Each file of the suite runs alone, so a waiting lock is this pair's.
 */
export async function behind<T>(
  first: (held: () => Promise<void>) => Promise<unknown>,
  second: () => Promise<T>,
): Promise<PromiseSettledResult<T>> {
  const [gate, done] = [signal(), signal()];
  const holding = first(() => {
    done.give();
    return gate.given;
  });
  await Promise.race([done.given, holding]);
  let ended = false;
  const answer = Promise.allSettled([second()]).then(([result]) => {
    ended = true;
    return result;
  });
  const waits = async () => {
    const waiting = await asMigrator(
      (m) => m`select 1 from pg_stat_activity
                where datname = current_database() and wait_event_type = 'Lock'`,
    );
    return waiting.length > 0;
  };
  try {
    await expect.poll(async () => ended || (await waits()), { timeout: 10_000 }).toBe(true);
  } finally {
    gate.give();
  }
  await holding;
  return answer;
}
