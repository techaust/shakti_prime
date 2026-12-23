// The calling hours of a local run. A call is logged only from 9 AM to 9 PM in India (TRAI), so a
// run at another hour has every `logCall` refused. A `next start` on this machine takes the
// journeys' clock (`apps/web/src/test-clock.ts`): a cookie of the milliseconds it adds to its own,
// which every hosted site refuses. Pure, so `node --test` checks it.

const TEST_CLOCK_COOKIE = 'bos-test-clock';
const DAY_MS = 86_400_000;
/** 11 AM in India, inside the hours with room either side, as milliseconds of a UTC day. */
const ELEVEN_IN_INDIA_MS = (11 * 60 - 330) * 60_000;

/** The milliseconds from `now` to the next 11 AM in India: never back, less than a day. */
export function toCallingHours(now) {
  return (ELEVEN_IN_INDIA_MS - (now % DAY_MS) + DAY_MS) % DAY_MS;
}

/** The accounts file's content with every caller's clock moved there; a local run's only. */
export function insideCallingHours(input, now) {
  if (input.kind !== 'local') {
    throw new Error(
      'Only a run on this machine moves its clock: a hosted site refuses the cookie.',
    );
  }
  const clock = `${TEST_CLOCK_COOKIE}=${String(toCallingHours(now))}`;
  const moved = (cookie) =>
    [...cookie.split('; ').filter((c) => !c.startsWith(TEST_CLOCK_COOKIE)), clock].join('; ');
  return { ...input, callers: input.callers.map((c) => ({ ...c, cookie: moved(c.cookie) })) };
}
