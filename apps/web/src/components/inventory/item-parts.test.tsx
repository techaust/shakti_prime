import type { ItemOrdersDto, StockBalanceRowDto, StockMovementRowDto } from '@shakti/contracts';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ItemFigures, ItemHolds, ItemPlaces, LastMovements } from './item-parts';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'inventory' }),
    ),
}));
vi.mock('./item-tasks', () => ({ ItemHoldsTable: () => null, ReverseButton: () => null }));

const ID = '01990000-0000-7000-8000-0000000000e1';
const orders = {
  entityId: 1,
  itemId: ID,
  waiting: { orders: 0, qty: '0.000' },
  waiters: [],
  moreWaiters: false,
  holds: [],
  moreHolds: false,
  supply: { dueIn: '0.000', nextDueOn: null, nextOrder: null, lateOrder: null, draftOrder: null },
} as ItemOrdersDto;
const elsewhere = [
  {
    hubId: ID,
    hubName: 'Sikar',
    binCode: 'B1',
    onHand: '4.000',
    reserved: '1.000',
    free: '3.000',
  },
] as StockBalanceRowDto[];
const rights = { adjust: false, move: false, levels: false, extend: null } as const;

/** The parts of the item's page that tell of its stock, as one string of words. */
async function page(hidden: boolean, stock: readonly StockBalanceRowDto[]): Promise<string> {
  const movements: StockMovementRowDto[] = [];
  const parts: ReactNode[] = [
    await ItemFigures({ stock, orders, hidden }),
    await ItemHolds({ orders, rights, now: new Date(), hidden }),
    await ItemPlaces({ stock, hidden }),
    await LastMovements({ entityId: 1, itemId: ID, movements, hubs: new Map(), hidden }),
  ];
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {parts.map((part, i) => (
        <div key={i}>{part}</div>
      ))}
    </NextIntlClientProvider>,
  );
}

const { figures, holds, places, last } = en.inventory.itemPage;
const EMPTY = [figures.noneOnHand, holds.none, places.none, last.none];

describe('an item whose stock is being counted', () => {
  it('says of nothing hidden that there is none', async () => {
    const all = await page(true, []);
    for (const words of EMPTY) expect(all).not.toContain(words);
    expect(all).not.toContain(figures.free);
    // What the count does not hide still stands.
    expect(all).toContain(figures.due);
    expect(all).toContain(figures.waiting);
  });

  it('says of what other hubs hold that it is not all', async () => {
    const part = await page(true, elsewhere);
    expect(part).toContain(figures.free);
    expect(part).toContain(figures.withoutCounted);
    expect(part).not.toContain('4 on hand, 1 held');
    expect(part).toContain('Sikar');
    expect(part).toContain(places.withoutCounted);
  });

  it('says what a count of a hub hides of what moved, when the shelf there is empty now', async () => {
    const parts = renderToStaticMarkup(
      await LastMovements({
        entityId: 1,
        itemId: ID,
        movements: [],
        hubs: new Map(),
        hidden: false,
        counting: true,
      }),
    );
    expect(parts).toContain(last.counted);
    expect(parts).not.toContain(last.none);
  });

  it('says that there is none where nothing is hidden', async () => {
    const all = await page(false, []);
    for (const words of EMPTY) expect(all).toContain(words);
  });
});

describe('the figures of an item', () => {
  const inBin = (binCode: string, onHand: string, reserved: string, free: string | null) =>
    ({ hubId: ID, hubName: 'Sikar', binCode, onHand, reserved, free }) as StockBalanceRowDto;

  it('add up in one line, with what is set apart', async () => {
    const all = await page(false, [
      inBin('A1', '120.000', '0.000', '120.000'),
      inBin('DISPATCH', '27.000', '0.000', null),
    ]);
    expect(all).toContain('147 on hand, 0 held, 27 set apart');
    // The hub's own line says the same.
    expect(all).toContain('0 held, 120 free, 27 set apart');
  });

  it('say nothing of it where there is none', async () => {
    const all = await page(false, [inBin('A1', '4.000', '1.000', '3.000')]);
    expect(all).toContain('4 on hand, 1 held');
    expect(all).not.toContain('set apart');
  });
});
