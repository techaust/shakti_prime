import type { PermissionGrant } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { StockTabs } from './stock-tabs';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'inventory' }),
    ),
}));

// Whoever sees every tab: the stock and its cost.
const GRANTS: PermissionGrant[] = [
  { key: 'inventory.stock.read', scope: 'entity' },
  { key: 'finance.cost.read', scope: 'entity' },
];
const hrefs = async (company: number | undefined) =>
  [
    ...renderToStaticMarkup(await StockTabs({ current: 'low', grants: GRANTS, company })).matchAll(
      /href="([^"]+)"/g,
    ),
  ].map(([, href]) => href?.replaceAll('&amp;', '&'));

describe('the tabs of Stock', () => {
  it('keep the chosen company, each of them', async () => {
    expect(await hrefs(2)).toEqual([
      '/inventory/stock?view=low&company=2',
      '/inventory/stock?view=items&company=2',
      '/inventory/hubs?company=2',
      '/inventory?company=2',
      '/inventory/valuation?company=2',
    ]);
  });

  it('name none while every company is shown', async () => {
    for (const href of await hrefs(undefined)) expect(href).not.toContain('company');
  });
});
