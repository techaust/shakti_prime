import { databaseNow } from './database-now';

const DAY_MS = 24 * 60 * 60 * 1000;
/** After the moment: a nightly job that starts on the minute is over. */
const AFTER_MS = 3_000;

/** Midnight in India, in UTC. */
export const INDIA_MIDNIGHT = '18:30';

/** How long to wait so that nothing done in the next `ms` stands across `moment`; most often 0. */
export function waitPast(now: Date, moment: string, ms: number): number {
  const at = Date.parse(`1970-01-01T${moment}:00Z`);
  if (Number.isNaN(at)) throw new RangeError(`no moment of a day: ${moment}`);
  const since = (now.getTime() - at + DAY_MS) % DAY_MS;
  if (since < AFTER_MS) return AFTER_MS - since;
  const left = DAY_MS - since;
  return left <= ms ? left + AFTER_MS : 0;
}

/**
 * Waits until `moment` of the day (`HH:MM` in UTC) has passed, when it comes within `ms`: for a
 * test whose rows and their reading stand on one side of a midnight in India, or which counts the
 * runs of a job that pg_cron also starts at that minute. At any other hour it waits for nothing.
 */
export async function clearOf(moment: string, ms = 8_000): Promise<void> {
  const wait = waitPast(await databaseNow(), moment, ms);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}
