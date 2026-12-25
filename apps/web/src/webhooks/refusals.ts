import { LOST_FOR_DAYS, REFUSALS_KEPT, type WebhookProvider } from '@shakti/contracts';
import type { KeyValue } from '@shakti/domain';
import type { CheckProblem } from './checks';

/** Why a route let a delivery go without storing it: its check, its size, or the database. */
export type TurnedAway = CheckProblem | 'too_large' | 'not_stored';

/**
 * What the page of the connections makes of each. `secret`: it carried a secret or signature that is
 * not ours, so several in a row, with none let in between, are what a secret that does not match
 * looks like. `lost`: a call that could not be kept, which its system never sends again. Both may be
 * missing here. `counted`: any stranger's post to a public address carries no secret or is too
 * large to read, so it is counted and alarms nobody.
 */
const MEANS = {
  no_secret: 'secret',
  unsigned: 'counted',
  bad_signature: 'secret',
  expired: 'secret',
  bad_key: 'secret',
  bad_token: 'secret',
  bad_body_hash: 'secret',
  too_large: 'counted',
  not_stored: 'lost',
} as const satisfies Record<TurnedAway, 'secret' | 'lost' | 'counted'>;

const DAY_HOURS = 24;
const LOST_FOR_HOURS = LOST_FOR_DAYS * DAY_HOURS;

/**
 * Deliveries let go are never stored, so they are counted in the key-value store instead
 * (docs/03-roadmap-appendix/phase2.md §5.1): one counter per provider and UTC hour, of which
 * Integration Health sums the last 24 hours. Those that may be missing here are counted once more
 * on their own, summed over the last `LOST_FOR_DAYS` days, and the times of the last few that
 * carried a wrong secret are kept for 30 days, so that such a run is seen however long ago it came.
 */
const KEEP_SECONDS = (LOST_FOR_HOURS + 1) * 60 * 60;

function hourOf(at: Date): string {
  return at.toISOString().slice(0, 13).replace(/[-T]/g, '');
}

export function refusedKey(provider: WebhookProvider, at: Date): string {
  return `webhook:refused:${provider}:${hourOf(at)}`;
}

const missingKey = (provider: WebhookProvider, at: Date): string =>
  `webhook:refused_wrong:${provider}:${hourOf(at)}`;

const KEEP_TIMES_SECONDS = 30 * DAY_HOURS * 60 * 60;
const timesKey = (provider: WebhookProvider, place: string): string =>
  `webhook:refused_last:${provider}:${place}`;

/**
 * Counts one delivery that was let go and, when it carried a wrong secret, keeps its time in the
 * place of the oldest one kept.
 */
export async function countRefusal(
  keyValue: KeyValue,
  provider: WebhookProvider,
  problem: TurnedAway,
  at: Date,
): Promise<void> {
  await keyValue.incr(refusedKey(provider, at), KEEP_SECONDS);
  if (MEANS[problem] === 'counted') return;
  await keyValue.incr(missingKey(provider, at), KEEP_SECONDS);
  if (MEANS[problem] === 'lost') return;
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

/**
 * The deliveries let go up to `at`, by the hours they fell in: all of the last 24 hours, and those
 * of the last `LOST_FOR_DAYS` days that may be missing here. 96 reads a provider, which the store's
 * client sends together in one call.
 */
export async function refusedLately(
  keyValue: KeyValue,
  provider: WebhookProvider,
  at: Date,
): Promise<{ lastDay: number; mayBeMissing: number }> {
  const sum = async (key: typeof refusedKey, hours: number) => {
    const counts = await Promise.all(
      Array.from({ length: hours }, (_, i) =>
        keyValue.get(key(provider, new Date(at.getTime() - i * 60 * 60 * 1000))),
      ),
    );
    return counts.reduce((n, value) => n + (value === null ? 0 : Number(value) || 0), 0);
  };
  const [lastDay, mayBeMissing] = await Promise.all([
    sum(refusedKey, DAY_HOURS),
    sum(missingKey, LOST_FOR_HOURS),
  ]);
  return { lastDay, mayBeMissing };
}
