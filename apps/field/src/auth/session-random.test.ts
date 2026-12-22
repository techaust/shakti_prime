import { playPhone } from '../test/phone-days';

/**
 * The session under random days: each seed plays one phone (`src/test/phone-days.ts`), so a run
 * that fails here fails again the same way, and its order of events is in the failure.
 *
 * CI plays a short, fixed range. After a change to `session.ts` play a long one by hand, a range
 * at a time (about a minute for 40,000):
 *
 *   SESSION_SEEDS=2001-40000 pnpm --filter @shakti/field exec jest --ci src/auth/session-random
 */
const SHORT = '1-2000';

/** The range to play, first and last seed. */
function seeds(): { first: number; last: number } {
  const [first = NaN, last = NaN] = (process.env.SESSION_SEEDS ?? SHORT).split('-').map(Number);
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first) {
    throw new Error('SESSION_SEEDS is a range of seeds, as 2001-40000');
  }
  return { first, last };
}

/** The order of events shown for a failed seed: enough to see what crossed. */
const EVENTS_SHOWN = 60;

async function failuresOf(played: Iterable<number>): Promise<string[]> {
  const failures: string[] = [];
  for (const seed of played) {
    const { problems, events } = await playPhone(seed);
    const [first] = problems;
    if (first === undefined) continue;
    const order = events.slice(Math.max(0, first.at - EVENTS_SHOWN), first.at + 1);
    failures.push([`seed ${String(seed)}: ${first.problem}`, ...order].join('\n'));
  }
  return failures;
}

function* range(first: number, last: number) {
  for (let seed = first; seed <= last; seed += 1) yield seed;
}

describe('the session under random days', () => {
  it('keeps its promises on every seed', async () => {
    const { first, last } = seeds();
    expect(await failuresOf(range(first, last))).toEqual([]);
  }, 600_000);
});
