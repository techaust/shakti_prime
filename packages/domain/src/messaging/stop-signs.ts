import { createHmac } from 'node:crypto';
import { DomainError, E164_REGEX, normaliseIndianPhone } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';

// The sign by which a STOP is remembered once its number is gone (docs/07-security.md §5): an HMAC of
// the number under a secret only the app has. A mobile number is guessed in seconds, so a plain hash
// would hold the number itself. `WHATSAPP_STOP_KEYS` lists the secrets, `<id>:<secret>` with a comma
// between: the first signs, and every one of them is asked when a number comes in, since the list
// cannot be made again. The id stands beside each sign in the database and says nothing of the secret.
//
// A sign is handed over by the id of the phone or chat it belongs to, never beside the number, so
// that no statement, error or log line holds the two together.

/** One secret of the list, by the short id its signs carry. */
export interface StopKey {
  readonly id: string;
  readonly phrase: string;
}

/** What `app.*` takes as one sign: the id of the secret, then the sign made under it. */
export type StopSign = readonly [keyId: string, sign: string];

/** A phone or a chat with its number, as `contact_phones.e164` holds it. */
export interface NumberRow {
  readonly id: string;
  readonly e164: string;
}

const KEY_ID = /^[a-z0-9]{1,12}$/;

/** A developer's machine, the tests and the journeys sign with this; no hosted runtime may. */
export const LOCAL_STOP_KEYS = 'local:whatsapp-stops-on-this-machine-only';

/** The shortest secret a hosted runtime takes. */
export const MIN_STOP_PHRASE = 32;

/** The secrets of a value of `WHATSAPP_STOP_KEYS`, or what is wrong with it; never a value in it. */
export function readStopKeys(value: string): { keys: StopKey[] } | { problem: string } {
  const keys: StopKey[] = [];
  for (const part of value.split(',')) {
    const at = part.indexOf(':');
    const id = part.slice(0, at).trim();
    const phrase = part.slice(at + 1).trim();
    if (at < 0 || !KEY_ID.test(id) || phrase === '') {
      return { problem: 'must list <id>:<secret>, each id 1 to 12 small letters or digits' };
    }
    if (keys.some((k) => k.id === id || k.phrase === phrase)) {
      return { problem: 'must name each id and each secret once' };
    }
    keys.push({ id, phrase });
  }
  return { keys };
}

/** What stops a hosted runtime from starting with this value; empty when it may. */
export function stopKeyProblems(value: string | undefined): string[] {
  if (value === undefined || value.trim() === '') return [];
  const read = readStopKeys(value);
  if ('problem' in read) return [`WHATSAPP_STOP_KEYS ${read.problem}`];
  const local = readStopKeys(LOCAL_STOP_KEYS);
  const published = 'keys' in local ? local.keys.map((k) => k.phrase) : [];
  return read.keys.some((k) => k.phrase.length < MIN_STOP_PHRASE || published.includes(k.phrase))
    ? [
        `each secret of WHATSAPP_STOP_KEYS must be a private value of at least ${String(MIN_STOP_PHRASE)} characters`,
      ]
    : [];
}

/** True where the app may be running for real, whatever else is set (`hostedRuntime()` of the web app). */
function mayBeHosted(env: NodeJS.ProcessEnv): boolean {
  if ([env.BOS_HOSTING, env.AWS_LAMBDA_FUNCTION_NAME].some((v) => v !== undefined && v !== '')) {
    return true;
  }
  return env.NODE_ENV === 'production' && env.BOS_ENVIRONMENT !== 'local';
}

/**
 * The secrets this process signs and looks up with. A hosted runtime without them has not started
 * (`productionConfigProblems()`); one that got this far stops here, since a number nobody can look up
 * must never pass for one that did not stop.
 */
export function stopKeys(env: NodeJS.ProcessEnv = process.env): readonly [StopKey, ...StopKey[]] {
  const set = (env.WHATSAPP_STOP_KEYS ?? '').trim();
  const read = set === '' && mayBeHosted(env) ? undefined : readStopKeys(set || LOCAL_STOP_KEYS);
  if (read === undefined || 'problem' in read || read.keys[0] === undefined) {
    throw new DomainError('internal', 'WHATSAPP_STOP_KEYS is missing or cannot be read');
  }
  return [read.keys[0], ...read.keys.slice(1)];
}

/**
 * The signs of a number, one by each secret, the one that signs today first. The number is read once
 * more by the function every number is stored through, so that one line has one sign however it is
 * written.
 */
export function stopSignsOf(
  number: string,
  keys: readonly StopKey[] = stopKeys(),
): readonly StopSign[] {
  const e164 = normaliseIndianPhone(number) ?? (E164_REGEX.test(number) ? number : null);
  if (e164 === null) throw new DomainError('internal', 'a number to sign is not a phone number');
  return keys.map(
    (key) =>
      [
        key.id,
        createHmac('sha256', key.phrase).update(`whatsapp-stop|v1|${e164}`).digest('base64url'),
      ] as const,
  );
}

/** The signs of the rows' numbers by the rows' ids, as `p_signs` of `app.*` takes them. */
export function stopSignsJson(rows: readonly NumberRow[]): string {
  const keys = stopKeys();
  return JSON.stringify(Object.fromEntries(rows.map((r) => [r.id, stopSignsOf(r.e164, keys)])));
}

const uuids = (rows: readonly NumberRow[]) => `{${rows.map((r) => r.id).join(',')}}`;

/**
 * Looks up numbers this transaction just wrote, on phones or on chats, and answers the ids of those
 * that stopped WhatsApp messages, which stand as stopped from here on in every company
 * (`app.whatsapp_stops_arrived()`). Every way a number comes in calls it once for all its numbers,
 * after any consent that came with them.
 */
export async function lookUpStops(
  tx: RequestTx,
  rows: { phones?: readonly NumberRow[]; threads?: readonly NumberRow[] },
): Promise<ReadonlySet<string>> {
  const { phones = [], threads = [] } = rows;
  if (phones.length + threads.length === 0) return new Set();
  const [answer] = (await tx.execute(
    sql`select app.whatsapp_stops_arrived(${uuids(phones)}::uuid[], ${uuids(threads)}::uuid[],
                                          ${stopSignsJson([...phones, ...threads])}::jsonb) as stopped`,
  )) as unknown as { stopped: string[] }[];
  if (answer === undefined) throw new DomainError('internal', 'the numbers were not looked up');
  return new Set(answer.stopped);
}

/**
 * Keeps the STOP of numbers a person is about to take off, in the same transaction, before they are
 * deleted (`app.whatsapp_stops_leave()`). A number that did not stop leaves nothing behind.
 */
export async function keepStops(tx: RequestTx, phones: readonly NumberRow[]): Promise<void> {
  if (phones.length === 0) return;
  await tx.execute(
    sql`select app.whatsapp_stops_leave(${uuids(phones)}::uuid[], ${stopSignsJson(phones)}::jsonb)`,
  );
}

/** The numbers one of the `*_stops()` definers names, as signs for the call that takes them away. */
export function signedStops(rows: unknown): string {
  return stopSignsJson(
    (rows as { row_id: string; e164: string }[]).map((r) => ({ id: r.row_id, e164: r.e164 })),
  );
}
