import { createHash } from 'node:crypto';
import type { KeyValue } from '../ports/key-value';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { qualityRating } from './quality';

// The portfolio's WhatsApp messaging limit (BLUEPRINT §13, design phase2 §6.1): Meta counts
// business-initiated conversations to distinct customers in a rolling 24 hours across all four
// companies' numbers, against a limit it reports in `phone_number_quality_update`. Kept in the
// key-value store: an hour's bucket of new conversations, and a key per customer that holds for 24
// hours, so a customer counts once however many messages they get. Customers are keyed by a hash of
// their number, never the number.

const HOUR_MS = 3_600_000;
const DAY_SECONDS = 86_400;
const LIMIT_KEY = 'whatsapp:limit';
/** Five years: a Low rating holds marketing until Meta reports a better one, not until it lapses. */
const QUALITY_SECONDS = 5 * 365 * DAY_SECONDS;

const customerKey = (waId: string): string =>
  `whatsapp:budget:customer:${createHash('sha256').update(waId).digest('hex').slice(0, 32)}`;
const hourKey = (hour: number): string => `whatsapp:budget:hour:${String(hour)}`;
/** The rating is the number's own, so its key is made of the number, which it does not show. */
const qualityKey = (number: string): string =>
  `whatsapp:quality:${createHash('sha256').update(number).digest('hex').slice(0, 32)}`;

/** Meta's limit tiers as `current_limit` names them; an unlimited tier counts as a billion. */
export function tierLimit(tier: string | undefined): number | null {
  if (tier === undefined) return null;
  const match = /^TIER_(\d+)(K?)$/i.exec(tier.trim());
  if (match) return Number(match[1]) * (match[2] === '' ? 1 : 1000);
  return /^TIER_UNLIMITED$/i.test(tier.trim()) ? 1_000_000_000 : null;
}

/** The budget as the send checks read it (`SendBudget`). */
export async function budgetFor(
  kv: KeyValue,
  waId: string,
  now: Date,
): Promise<{ used: number; limit: number; alreadyCounted: boolean }> {
  const stored = await kv.get(LIMIT_KEY);
  const limit = stored === null ? WORKSHOP_DEFAULTS.whatsapp.startingLimit : Number(stored);
  const hour = Math.floor(now.getTime() / HOUR_MS);
  const counts = await Promise.all(Array.from({ length: 24 }, (_, i) => kv.get(hourKey(hour - i))));
  const used = counts.reduce((sum, c) => sum + (c === null ? 0 : Number(c)), 0);
  return { used, limit, alreadyCounted: (await kv.get(customerKey(waId))) !== null };
}

/** A business-initiated message was sent: its customer counts for the next 24 hours, once. */
export async function noteConversation(kv: KeyValue, waId: string, now: Date): Promise<void> {
  if (await kv.setIfAbsent(customerKey(waId), '1', DAY_SECONDS)) {
    await kv.incr(hourKey(Math.floor(now.getTime() / HOUR_MS)), DAY_SECONDS + 3600);
  }
}

/** What Meta last said of a number's quality: the event that rated it, and when. */
export interface NumberQuality {
  event: string;
  at: string;
}

const readQuality = async (kv: KeyValue, number: string): Promise<NumberQuality | null> => {
  const raw = await kv.get(qualityKey(number));
  return raw === null ? null : (JSON.parse(raw) as NumberQuality);
};

/**
 * Records a `phone_number_quality_update` of `number` (E.164): the rating, when the event names
 * one, and the portfolio's limit, when it is given. An event that names no rating, a limit lowered
 * above all, leaves the number's rating as it was, so only a rating better than Low ends a hold.
 * The rating is kept by the number, whether or not a company has it in use: a number a company
 * changes to starts with its own rating, and one brought back has what Meta said of it meanwhile.
 */
export async function recordQuality(
  kv: KeyValue,
  number: string,
  event: string,
  tier: string | undefined,
  now: Date,
): Promise<void> {
  if (qualityRating(event) !== 'unknown') {
    const quality: NumberQuality = { event: event.slice(0, 40), at: now.toISOString() };
    await kv.set(qualityKey(number), JSON.stringify(quality), QUALITY_SECONDS);
  }
  const limit = tierLimit(tier);
  if (limit !== null) await kv.set(LIMIT_KEY, String(limit), 90 * DAY_SECONDS);
}

/**
 * Whether Meta's latest rating of a company's WhatsApp number is Low, while which its marketing
 * messages are held; false for a company with no number in use.
 */
export async function qualityIsLow(kv: KeyValue, number: string | null): Promise<boolean> {
  if (number === null) return false;
  return qualityRating((await readQuality(kv, number))?.event ?? null) === 'red';
}

/** A year: past it the chat still shows a held message waiting, only no longer why. */
const HELD_SECONDS = 365 * DAY_SECONDS;
const heldKey = (messageId: string): string => `whatsapp:held:${messageId}`;

/**
 * The messaging worker held a message (`quality_held`, `marketing_held`): it stays queued and
 * nothing sends it later, so its chat keeps saying so after the rating or the limit has changed.
 */
export async function noteHeld(kv: KeyValue, messageId: string): Promise<void> {
  await kv.set(heldKey(messageId), '1', HELD_SECONDS);
}

/** Whether the messaging worker held a message. */
export async function wasHeld(kv: KeyValue, messageId: string): Promise<boolean> {
  return (await kv.get(heldKey(messageId))) !== null;
}

/** Integration Health's view: the rating of each company's number, the limit and the budget used. */
export async function messagingHealth(
  kv: KeyValue,
  numbers: readonly { entityId: number; number: string }[],
  now: Date,
): Promise<{
  limit: number;
  limitReported: boolean;
  used: number;
  quality: { entityId: number; event: string | null; at: string | null }[];
}> {
  const stored = await kv.get(LIMIT_KEY);
  const { used } = await budgetFor(kv, '', now);
  const quality = await Promise.all(
    numbers.map(async ({ entityId, number }) => {
      const parsed = await readQuality(kv, number);
      return { entityId, event: parsed?.event ?? null, at: parsed?.at ?? null };
    }),
  );
  return {
    limit: stored === null ? WORKSHOP_DEFAULTS.whatsapp.startingLimit : Number(stored),
    limitReported: stored !== null,
    used,
    quality,
  };
}
