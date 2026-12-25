import { REFUSALS_KEPT, type WebhookProvider } from '@shakti/contracts';
import type { KeyValue } from '@shakti/domain';
import type { CheckProblem } from './checks';

/**
 * Deliveries refused at their check are never stored, so they are counted in the key-value store
 * instead (docs/03-roadmap-appendix/phase2.md §5.1): one counter per provider and UTC hour, kept
 * a little over a day, which Integration Health sums over the last 24 hours. Those that carried a
 * wrong secret or signature are counted once more on their own, and the times of the last few are
 * kept for 30 days: several in a row, with none let in between, are what a secret that does not
 * match looks like, however long ago they came. One that carried none is any stranger's post to a
 * public address, so it is counted and alarms nobody.
 */
const KEEP_SECONDS = 25 * 60 * 60;

function hourOf(at: Date): string {
  return at.toISOString().slice(0, 13).replace(/[-T]/g, '');
}

export function refusedKey(provider: WebhookProvider, at: Date): string {
  return `webhook:refused:${provider}:${hourOf(at)}`;
}

const wrongKey = (provider: WebhookProvider, at: Date): string =>
  `webhook:refused_wrong:${provider}:${hourOf(at)}`;

const KEEP_TIMES_SECONDS = 30 * 24 * 60 * 60;
const timesKey = (provider: WebhookProvider, place: string): string =>
  `webhook:refused_last:${provider}:${place}`;

/**
 * Counts one refused delivery and, unless it carried no secret at all, keeps its time in the place
 * of the oldest one kept.
 */
export async function countRefusal(
  keyValue: KeyValue,
  provider: WebhookProvider,
  problem: CheckProblem,
  at: Date,
): Promise<void> {
  await keyValue.incr(refusedKey(provider, at), KEEP_SECONDS);
  if (problem === 'unsigned') return;
  await keyValue.incr(wrongKey(provider, at), KEEP_SECONDS);
  const nth = await keyValue.incr(timesKey(provider, 'count'), KEEP_TIMES_SECONDS);
  await keyValue.set(
    timesKey(provider, String(nth % REFUSALS_KEPT)),
    at.toISOString(),
    KEEP_TIMES_SECONDS,
  );
}

/** When the last deliveries were refused over a wrong secret, newest first, `REFUSALS_KEPT` at most. */
export async function lastRefusals(
  keyValue: KeyValue,
  provider: WebhookProvider,
): Promise<string[]> {
  const times = await Promise.all(
    Array.from({ length: REFUSALS_KEPT }, (_, place) =>
      keyValue.get(timesKey(provider, String(place))),
    ),
  );
  return times.filter((t) => t !== null).sort((a, b) => b.localeCompare(a));
}

/** The deliveries refused in the 24 hours up to `at`, by the hours they fell in: all, and those over a wrong secret. */
export async function refusedLastDay(
  keyValue: KeyValue,
  provider: WebhookProvider,
  at: Date,
): Promise<{ all: number; wrong: number }> {
  const hours = Array.from({ length: 24 }, (_, i) => new Date(at.getTime() - i * 60 * 60 * 1000));
  const sum = async (key: typeof refusedKey) => {
    const counts = await Promise.all(hours.map((h) => keyValue.get(key(provider, h))));
    return counts.reduce((n, value) => n + (value === null ? 0 : Number(value) || 0), 0);
  };
  const [all, wrong] = await Promise.all([sum(refusedKey), sum(wrongKey)]);
  return { all, wrong };
}
