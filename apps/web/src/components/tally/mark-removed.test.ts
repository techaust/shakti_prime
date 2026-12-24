import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';

// What the question before a Tally check is confirmed says, for none, one and more of each count.
// The counts are tested on real Postgres (packages/domain/tests/commands/reconciliation.test.ts),
// the question in its journey (e2e/tally.spec.ts).
const t = createTranslator({
  locale: 'en',
  messages: en,
  namespace: 'tallyChecks.confirmDialog',
});

describe('the question before a Tally check is confirmed', () => {
  it('says how many records are marked removed', () => {
    expect(t('records', { count: 1 })).toBe('1 record will be marked removed.');
    expect(t('records', { count: 1250 })).toBe('1,250 records will be marked removed.');
  });

  it('says how many payments that undoes', () => {
    expect(t('payments', { count: 0 })).toBe('None of them pays an order, so no payment changes.');
    expect(t('payments', { count: 1 })).toBe('1 payment made by them will be taken off its order.');
    expect(t('payments', { count: 3 })).toBe(
      '3 payments made by them will be taken off their orders.',
    );
  });
});
