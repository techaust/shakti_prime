import { describe, expect, it } from 'vitest';
import { addressWith, searchToKeep } from './list-filter-address';

describe('the words a list is searched by', () => {
  it('are none until there are as many letters as the search takes, blanks not counted', () => {
    expect(searchToKeep('', 2)).toBe('');
    expect(searchToKeep('  r ', 2)).toBe('');
    expect(searchToKeep(' ra ', 2)).toBe('ra');
  });
});

describe('the address with its filters changed', () => {
  it('sets, changes and takes off a filter, and keeps what else the address holds', () => {
    expect(addressWith('/orders', '', { mine: '1' })).toBe('/orders?mine=1');
    expect(addressWith('/orders', '?view=late&mine=1', { mine: '', company: '3' })).toBe(
      '/orders?view=late&company=3',
    );
    expect(addressWith('/orders', '?mine=1', { mine: '' })).toBe('/orders');
  });

  it('starts a list over that keeps its place in the address', () => {
    const at = '?view=late&cursor=abc&page=3';
    expect(addressWith('/orders', at, { mine: '1' }, ['cursor', 'page'])).toBe(
      '/orders?view=late&mine=1',
    );
    expect(addressWith('/orders', at, { mine: '1' })).toBe(`/orders${at}&mine=1`);
  });

  it('writes the words of a search so that they come back as they were typed', () => {
    const address = addressWith('/orders', '', { q: 'Ram & sons 50%' });
    expect(new URL(address, 'http://bos.test').searchParams.get('q')).toBe('Ram & sons 50%');
  });
});
