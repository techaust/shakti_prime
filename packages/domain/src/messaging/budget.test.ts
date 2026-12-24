import { describe, expect, it } from 'vitest';
import { memoryKeyValue } from '../ports/key-value';
import {
  noteConversation,
  budgetFor,
  messagingHealth,
  qualityIsLow,
  recordQuality,
  tierLimit,
} from './budget';

const FIRST = '+911400000001';
const SECOND = '+911400000002';
const NOW = new Date('2026-11-14T06:30:00.000Z');

describe('the WhatsApp portfolio budget (BLUEPRINT §13, design phase2 §6.1)', () => {
  it('reads Meta’s tiers', () => {
    expect(tierLimit('TIER_250')).toBe(250);
    expect(tierLimit('TIER_1K')).toBe(1000);
    expect(tierLimit('tier_100k')).toBe(100_000);
    expect(tierLimit('TIER_UNLIMITED')).toBe(1_000_000_000);
    expect(tierLimit('SOMETHING')).toBeNull();
    expect(tierLimit(undefined)).toBeNull();
  });

  it('counts each customer once in a rolling day, from the starting limit until Meta reports one', async () => {
    let now = NOW.getTime();
    const kv = memoryKeyValue(() => now);
    expect(await budgetFor(kv, '919800000001', NOW)).toEqual({
      used: 0,
      limit: 250,
      alreadyCounted: false,
    });
    await noteConversation(kv, '919800000001', NOW);
    await noteConversation(kv, '919800000001', NOW);
    await noteConversation(kv, '919800000002', new Date(NOW.getTime() + 3_600_000));
    const later = new Date(NOW.getTime() + 3_600_000);
    expect(await budgetFor(kv, '919800000001', later)).toEqual({
      used: 2,
      limit: 250,
      alreadyCounted: true,
    });
    await recordQuality(kv, FIRST, 'UPGRADE', 'TIER_1K', NOW);
    expect((await budgetFor(kv, '919800000003', later)).limit).toBe(1000);
    // A day later the first customer's chat no longer counts.
    now = NOW.getTime() + 24.25 * 3_600_000;
    const dayLater = new Date(now);
    expect(await budgetFor(kv, '919800000001', dayLater)).toEqual({
      used: 1,
      limit: 1000,
      alreadyCounted: false,
    });
  });

  it('keeps each number’s last rating for Integration Health, by a key that does not show the number', async () => {
    const kv = memoryKeyValue(() => NOW.getTime());
    const keys: string[] = [];
    const noted = {
      ...kv,
      set: (key: string, value: string, seconds: number) => {
        keys.push(key);
        return kv.set(key, value, seconds);
      },
    };
    await recordQuality(noted, SECOND, 'FLAGGED', undefined, NOW);
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toContain(SECOND.slice(1));
    const numbers = [
      { entityId: 1, number: FIRST },
      { entityId: 2, number: SECOND },
    ];
    expect(await messagingHealth(kv, numbers, NOW)).toEqual({
      limit: 250,
      limitReported: false,
      used: 0,
      quality: [
        { entityId: 1, event: null, at: null },
        { entityId: 2, event: 'FLAGGED', at: NOW.toISOString() },
      ],
    });
  });

  it('holds a number at Low until Meta names a better rating, and no other number', async () => {
    let now = NOW.getTime();
    const kv = memoryKeyValue(() => now);
    expect(await qualityIsLow(kv, FIRST)).toBe(false);
    await recordQuality(kv, FIRST, 'FLAGGED', undefined, NOW);
    expect(await qualityIsLow(kv, FIRST)).toBe(true);
    expect(await qualityIsLow(kv, SECOND)).toBe(false);
    // A company with no number in use has no rating.
    expect(await qualityIsLow(kv, null)).toBe(false);
    // A year with no word from Meta is no better rating.
    now += 365 * 24 * 3_600_000;
    expect(await qualityIsLow(kv, FIRST)).toBe(true);
    await recordQuality(kv, FIRST, 'UNFLAGGED', undefined, new Date(now));
    expect(await qualityIsLow(kv, FIRST)).toBe(false);
  });

  it('never ends the hold on a limit lowered, nor on any event that names no rating', async () => {
    const kv = memoryKeyValue(() => NOW.getTime());
    await recordQuality(kv, FIRST, 'FLAGGED', 'TIER_10K', NOW);
    const limits = [];
    for (const [event, tier] of [
      ['DOWNGRADE', 'TIER_250'],
      ['UPGRADE', 'TIER_1K'],
      ['THROUGHPUT_UPGRADE', undefined],
      ['ONBOARDING', undefined],
      ['SOMETHING_NEW', undefined],
    ] as const) {
      await recordQuality(kv, FIRST, event, tier, NOW);
      limits.push((await budgetFor(kv, '919800000001', NOW)).limit);
      expect([event, await qualityIsLow(kv, FIRST)]).toEqual([event, true]);
    }
    // The limit such an event brings is still taken.
    expect(limits).toEqual([250, 1000, 1000, 1000, 1000]);
    // Nor do they make a number that was never rated Low, or say it is better than Low.
    await recordQuality(kv, SECOND, 'DOWNGRADE', undefined, NOW);
    expect(await qualityIsLow(kv, SECOND)).toBe(false);
    const [second] = (await messagingHealth(kv, [{ entityId: 2, number: SECOND }], NOW)).quality;
    expect(second).toEqual({ entityId: 2, event: null, at: null });
  });
});
