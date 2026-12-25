import type { VendorQuoteDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { lastEnded } from './ended-quote';

const quote = (over: Partial<VendorQuoteDto>) =>
  ({
    itemId: 'cable',
    entityId: 1,
    validUntil: '2026-11-30',
    status: 'expired',
    ...over,
  }) as VendorQuoteDto;

describe('lastEnded', () => {
  it('is the day the last quote ended that a line of the company could have taken', () => {
    const quotes = [
      quote({ validUntil: '2026-10-31' }),
      quote({ entityId: null }),
      quote({ entityId: 2, validUntil: '2026-12-01' }),
      quote({ itemId: 'pipe', validUntil: '2026-12-02' }),
      quote({ status: 'withdrawn', validUntil: '2026-12-03' }),
      quote({ status: 'live', validUntil: '2026-12-31' }),
    ];
    expect(lastEnded(quotes, 'cable', 1)).toBe('2026-11-30');
    expect(lastEnded(quotes, 'cable', 2)).toBe('2026-12-01');
  });

  it('is no day where none ended', () => {
    expect(lastEnded([quote({ status: 'live' })], 'cable', 1)).toBeUndefined();
    expect(lastEnded([], 'cable', 1)).toBeUndefined();
  });
});
