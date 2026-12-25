import { describe, expect, it } from 'vitest';
import {
  dailyCheckHref,
  dailyChecksHref,
  findOrderHref,
  monthStockHref,
  recordStockHref,
  recordsHref,
  recordsView,
} from './tally-work';

describe('the addresses of Tally work', () => {
  it('opens on the records to match, for anything but the matched ones', () => {
    expect(recordsView(undefined)).toBe('waiting');
    expect(recordsView('nonsense')).toBe('waiting');
    expect(recordsView(['matched', 'waiting'])).toBe('waiting');
    expect(recordsView('matched')).toBe('matched');
  });

  it('names the company only when one is chosen, and leaves out what is usual', () => {
    expect(recordsHref(undefined)).toBe('/finance/reconciliation');
    expect(recordsHref('2', 'matched', { q: 'rct 4', show: '3' })).toBe(
      '/finance/reconciliation?company=2&view=matched&q=rct+4&show=3',
    );
    expect(findOrderHref('2', 'v1')).toBe('/finance/reconciliation/v1?company=2');
    expect(dailyChecksHref(undefined)).toBe('/tally-checks');
    expect(dailyCheckHref('2', 's1', '2')).toBe('/tally-checks/s1?company=2&show=2');
    expect(monthStockHref('2', { month: '2026-11' })).toBe(
      '/finance/stock-valuation?company=2&month=2026-11',
    );
    expect(recordStockHref(undefined, '2026-11')).toBe(
      '/finance/stock-valuation/new?month=2026-11',
    );
  });
});
