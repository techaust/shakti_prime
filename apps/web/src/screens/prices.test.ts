import { describe, expect, it } from 'vitest';
import {
  editHref,
  isId,
  kindHref,
  mayChangeList,
  newHref,
  pricedFilters,
  PRICES,
  recordHref,
  sameUnder,
  sheetFilters,
  sheetHref,
} from './prices';

const ID = '0199e2e0-0000-7000-8000-00000000f003';

describe('the addresses of Prices and items', () => {
  it('names the lists, a record, its form and a price list', () => {
    expect([
      kindHref(PRICES, 'items'),
      kindHref(PRICES, 'kits'),
      newHref(PRICES, 'kits'),
      recordHref(PRICES, 'items', ID),
      editHref('/catalogue', 'items', ID),
    ]).toEqual([
      '/price-master',
      '/price-master/kits',
      '/price-master/kits/new',
      `/price-master/items/${ID}`,
      `/catalogue/items/${ID}/edit`,
    ]);
    expect(isId(ID)).toBe(true);
    expect(isId('new')).toBe(false);
  });

  it('leads to the same page under the other base, with what was searched for', () => {
    expect(sameUnder('/catalogue', '/kits', { q: 'solar', twice: ['a', 'b'], empty: '' })).toBe(
      '/catalogue/kits?q=solar',
    );
    expect(sameUnder(PRICES, '')).toBe('/price-master');
  });

  it('reads the filters it knows and leaves out the rest', () => {
    expect(pricedFilters({ q: 'cable', category: 'cable', unpriced: '1' })).toMatchObject({
      q: 'cable',
      category: 'cable',
    });
    expect(pricedFilters({ q: '', category: 'boat' })).not.toHaveProperty('category');
    expect(sheetFilters({ view: 'changed', category: 'kit', q: 'solar' })).toEqual({
      view: 'changed',
      category: 'kit',
      q: 'solar',
    });
    expect(sheetFilters({ view: 'mine', category: 'boat' })).toEqual({});
  });

  it('keeps the search and the category when a price list shows another view', () => {
    expect(sheetHref(ID, 'all', { view: 'changed', q: 'solar', category: 'kit' })).toBe(
      `/price-master/lists/${ID}?view=all&q=solar&category=kit`,
    );
  });
});

describe('who may change a price list', () => {
  const group = { entityId: null, open: true };
  const own = { entityId: 1, open: true };
  const every = { setsPrices: true, forEveryCompany: true };
  const one = { setsPrices: true, forEveryCompany: false };

  it.each([
    [group, every, true],
    [group, one, false],
    [own, one, true],
    [own, { setsPrices: false, forEveryCompany: false }, false],
    [{ ...own, open: false }, every, false],
  ])('%j by %j: %s', (list, acts, may) => {
    expect(mayChangeList(list, acts)).toBe(may);
  });
});
