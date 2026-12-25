import { playPhone } from '../test/phone-days';

/**
 * The session under random days: each seed plays one phone (`src/test/phone-days.ts`), so a run
 * that fails here fails again the same way, and its order of events is in the failure.
 *
 * CI plays a short, fixed range. After a change to `session.ts` play a long one by hand, a range
 * at a time (two to three minutes for 40,000):
 *
 *   SESSION_SEEDS=2001-40000 pnpm --filter @shakti/field exec jest --ci src/auth/session-random
 */
const SHORT = '1-2000';

/**
 * Seeds that fail on the session with each defect put back, played every time. Each order has its
 * own case in `session.test.ts`, `owed-sign-out.test.ts`, `empty-phone.test.ts` or
 * `token-store.test.ts`. A change to how the days are played, or to what the session keeps and
 * when, moves the seeds: they are then found again, defect by defect.
 * A new token left by a refresh begun as the phone signed out has none: the token store now waits
 * for it in every order, and its case in `owed-sign-out.test.ts` holds the session's own part.
 */
const FAILED_BEFORE: readonly [seed: number, order: string][] = [
  [18, 'a code due heard after a lock opened the code screen with no PIN'],
  [20600, 'an access token that ran out on its way to the phone signed it out'],
  [32994, 'an access token that ran out on its way to the office signed the phone out'],
  [902, 'coming back as the sign-in ended showed the unlock screen'],
  [144, 'an app closed as it signed out kept the PIN and the person at its next start'],
  [54083, 'too many wrong PINs signed the phone out and the office never heard'],
  [27676, 'a newer token owed was forgotten with the office’s answer to the older one'],
  [26718, 'an app opening as its person signed out opened for the next one with no PIN'],
  [383, 'a phone closed as it emptied itself showed its unlock screen at its next start'],
  [79, 'a phone said it was empty with something still on it'],
  [256, 'someone signed in on a phone that was not empty yet'],
  [9818, 'a late word that the sign-in had ended signed out the person who came next'],
  [19915, 'a PIN typed as the office signed a locked phone out left its count of tries there'],
  [13908, 'a full phone closed after a wrong PIN gave more of them than the rule'],
  [4074, 'a full phone forgot the wrong PINs typed while the app was open'],
  [6592, 'what was on its way to the store as the phone emptied itself was kept'],
];

/** The range to play, first and last seed. */
function seeds(): { first: number; last: number } {
  const asked: unknown = process.env.SESSION_SEEDS;
  const [first = NaN, last = NaN] = (typeof asked === 'string' ? asked : SHORT)
    .split('-')
    .map(Number);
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
  it('keeps its promises on the seeds that found a defect', async () => {
    expect(await failuresOf(FAILED_BEFORE.map(([seed]) => seed))).toEqual([]);
  });

  it('keeps its promises on every seed', async () => {
    const { first, last } = seeds();
    expect(await failuresOf(range(first, last))).toEqual([]);
  }, 600_000);
});
