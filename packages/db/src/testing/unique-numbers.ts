import { gstinCheckCharacter } from '@shakti/contracts';

/**
 * Matching keys for the suites on real Postgres whose shape a test fixes in part: a mobile number
 * with chosen last digits, a GSTIN with its PAN. A customer is matched by phone and a vendor by
 * GSTIN, so a key another test (or an earlier run) already holds turns the command down for a
 * reason that has nothing to do with the change under test.
 *
 * A slice of `testPhone()` with fixed digits after it is not unique: its free digits are the
 * clock's slow ones, so it names a number `testPhone()` itself gives another file within seconds.
 * These count instead, from a random start drawn once per test file: one file never draws a key
 * twice, two files start far apart, and a phone keeps out of the numbers `testPhone()` gives
 * around the present (its numbers count up from the clock).
 */

/** How far from the present `testPhone()`'s numbers are kept clear of, either way. */
const CLOCK_MARGIN_MS = 2 * 60 * 60 * 1000;
/** `testPhone()`'s span: its numbers are 6e9 plus the clock in milliseconds modulo this. */
const PHONE_SPAN = 4_000_000_000;

const randomBelow = (n: number): number => {
  const [word] = crypto.getRandomValues(new Uint32Array(1));
  return Math.floor(((word ?? 0) / 2 ** 32) * n);
};

/** One counter per length of ending: where it started and how many it has given. */
const phoneCounters = new Map<number, { start: number; given: number }>();

/**
 * A made-up Indian mobile number, ten digits beginning 6 to 9, that ends in `ending` (one to six
 * digits), for a test that asserts on its last digits (a masked number ends in them).
 */
export function testPhoneEnding(ending: string, now: number = Date.now()): string {
  if (!/^\d{1,6}$/.test(ending)) throw new RangeError('an ending is one to six digits');
  const unit = 10 ** ending.length;
  /** How many numbers end in `ending`: the digits before it, the first 6 to 9. */
  const size = 4 * (10_000_000_000 / unit / 10);
  const counter = phoneCounters.get(ending.length) ?? { start: randomBelow(size), given: 0 };
  phoneCounters.set(ending.length, counter);
  // testPhone()'s numbers of the present, in the same units: these are passed over.
  const present = Math.floor((6_000_000_000 + (now % PHONE_SPAN)) / unit) - 6 * (size / 4);
  const margin = Math.ceil(CLOCK_MARGIN_MS / unit) + 1;
  while (counter.given < size) {
    const index = (counter.start + counter.given) % size;
    counter.given += 1;
    const apart = Math.abs(index - present);
    if (Math.min(apart, size - apart) <= margin) continue;
    return `${String(6 * (size / 4) + index)}${ending}`;
  }
  throw new RangeError(`every number ending in ${ending} is drawn`);
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The PAN letters of this file, drawn once: another file's differ. */
const panLetters = Array.from({ length: 5 }, () => LETTERS.charAt(randomBelow(26))).join('');
/** The four digits and last letter of a PAN: 260,000 a file, counted from a random start. */
const PAN_TAIL = 260_000;
const panCounter = { start: randomBelow(PAN_TAIL), given: 0 };

/**
 * A GSTIN of `state` (a GST state code, two digits) and the PAN it holds, never drawn before in
 * this file and unlike another file's: as `EntityGstinSchema` takes it (state, PAN, entity number,
 * `Z`, its check character).
 */
export function testGstin(state = '08'): { gstin: string; pan: string } {
  if (!/^\d{2}$/.test(state)) throw new RangeError('a state code is two digits');
  if (panCounter.given >= PAN_TAIL) throw new RangeError('every GSTIN of this file is drawn');
  const index = (panCounter.start + panCounter.given) % PAN_TAIL;
  panCounter.given += 1;
  const pan = `${panLetters}${String(index % 10_000).padStart(4, '0')}${LETTERS.charAt(Math.floor(index / 10_000))}`;
  const first = `${state}${pan}1Z`;
  return { gstin: `${first}${gstinCheckCharacter(first)}`, pan };
}
