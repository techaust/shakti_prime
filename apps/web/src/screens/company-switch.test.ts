import { describe, expect, it } from 'vitest';
import { addressAfterSwitch, opensOneRecord } from './company-switch';

const ID = '01990000-0000-7000-8000-000000000001';
const after = (address: string, to?: number, from?: number) => {
  const [pathname = '', search = ''] = address.split('?');
  return addressAfterSwitch({ pathname, search }, { from, to });
};

describe('changing company on a list keeps the filters that still make sense (F23)', () => {
  it('the business line of the leads board, a state, a date, a tab and typed text', () => {
    expect(after('/leads/board?company=1&pipeline=farmer_pumps&show=nurture', 2)).toBe(
      '/leads/board?pipeline=farmer_pumps&show=nurture',
    );
    expect(after('/projects?state=active&segment=farmer_pumps', 3)).toBe(
      '/projects?state=active&segment=farmer_pumps',
    );
    expect(after('/inventory/stock?q=5+hp&category=pump', 2)).toBe(
      '/inventory/stock?q=5+hp&category=pump',
    );
  });

  it('a hub, which every company shares, but no person, record or place in the list', () => {
    expect(after(`/inventory/stock?hub=${ID}`, 2)).toBe(`/inventory/stock?hub=${ID}`);
    expect(after(`/projects?owner=${ID}&state=active`, 2)).toBe('/projects?state=active');
    expect(after(`/admin/users?person=${ID}`, 2)).toBe('/admin/users');
    expect(after('/hr/incentives?monthCursor=abc&cursor=def&month=2026-11', 2)).toBe(
      '/hr/incentives?month=2026-11',
    );
  });

  it('everything with All companies chosen', () => {
    const address = `/projects?company=2&owner=${ID}`;
    expect(after(address, undefined, 2)).toBe(address);
    expect(after('/leads', undefined, 2)).toBe('/leads');
  });
});

describe('changing company on a record', () => {
  it('stays on it, so the page can say which company it belongs to', () => {
    expect(after(`/orders/2/${ID}`, 1, 2)).toBe(`/orders/2/${ID}`);
    expect(after(`/customers/${ID}?company=2&tab=quotes`, 1, 2)).toBe(
      `/customers/${ID}?tab=quotes`,
    );
    expect(after(`/quotes/new?company=2&lead=${ID}`, 1, 2)).toBe(`/quotes/new?lead=${ID}`);
  });

  it('keeps it in its company when All companies is chosen, whatever its address names', () => {
    expect(after(`/inventory/serials/${ID}`, undefined, 3)).toBe(
      `/inventory/serials/${ID}?company=3`,
    );
    expect(after(`/inventory/serials/${ID}?company=2`, undefined, 3)).toBe(
      `/inventory/serials/${ID}?company=2`,
    );
  });

  it('opens an item’s stock card in the company chosen: items are the group’s', () => {
    expect(after(`/inventory/stock/2/${ID}`, 1, 2)).toBe(`/inventory/stock/1/${ID}`);
  });

  it('is told from a list and from a blank form', () => {
    expect(opensOneRecord(`/orders/2/${ID}`, '')).toBe(true);
    expect(opensOneRecord('/orders/new', `dealer=${ID}`)).toBe(true);
    expect(opensOneRecord('/leads/new', '')).toBe(false);
    expect(opensOneRecord('/projects', `owner=${ID}`)).toBe(false);
  });
});
