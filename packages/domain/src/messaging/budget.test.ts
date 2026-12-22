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
    await recordQuality(kv, 1, 'UPGRADE', 'TIER_1K', NOW);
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

  it('keeps each company’s last quality event for Integration Health', async () => {
    const kv = memoryKeyValue(() => NOW.getTime());
    await recordQuality(kv, 2, 'FLAGGED', undefined, NOW);
    expect(await messagingHealth(kv, [1, 2], NOW)).toEqual({
      limit: 250,
      limitReported: false,
      used: 0,
      quality: [
        { entityId: 1, event: null, at: null },
        { entityId: 2, event: 'FLAGGED', at: NOW.toISOString() },
      ],
    });
  });

  it('holds a company at Low until a better rating, and no other company', async () => {
    let now = NOW.getTime();
    const kv = memoryKeyValue(() => now);
    expect(await qualityIsLow(kv, 1)).toBe(false);
    await recordQuality(kv, 1, 'FLAGGED', undefined, NOW);
    expect(await qualityIsLow(kv, 1)).toBe(true);
    expect(await qualityIsLow(kv, 2)).toBe(false);
    // An event that says nothing of the quality keeps the rating, and still brings the limit.
    await recordQuality(kv, 1, 'THROUGHPUT_UPGRADE', 'TIER_10K', NOW);
    expect(await qualityIsLow(kv, 1)).toBe(true);
    expect((await budgetFor(kv, '919800000001', NOW)).limit).toBe(10_000);
    // A year with no word from Meta is no better rating.
    now += 365 * 24 * 3_600_000;
    expect(await qualityIsLow(kv, 1)).toBe(true);
    for (const better of ['UNFLAGGED', 'UPGRADE', 'DOWNGRADE', 'ONBOARDING']) {
      await recordQuality(kv, 1, 'FLAGGED', undefined, new Date(now));
      await recordQuality(kv, 1, better, undefined, new Date(now));
      expect([better, await qualityIsLow(kv, 1)]).toEqual([better, false]);
    }
  });
});
