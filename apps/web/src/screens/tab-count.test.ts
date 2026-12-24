import { TAB_COUNT_LIMIT } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { tabCount } from './tab-count';

describe('tabCount()', () => {
  it('shows a number up to 99, then says there are more', () => {
    expect(tabCount(0)).toBe('0');
    expect(tabCount(99)).toBe('99');
    expect(TAB_COUNT_LIMIT).toBe(100);
    expect(tabCount(100)).toBe('99+');
  });

  it('shows none that was not read', () => {
    expect(tabCount(null)).toBeUndefined();
    expect(tabCount(undefined)).toBeUndefined();
  });
});
