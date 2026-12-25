import type { RunningLowRowDto, StockItemRowDto } from '@shakti/contracts';
import { createTranslator } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { RunningLowList, StockItemsList } from './stock-lists';

vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) =>
    Promise.resolve(
      createTranslator({ locale: 'en', messages: en, namespace: namespace as 'inventory' }),
    ),
}));

const HUB = '01990000-0000-7000-8000-0000000000e2';
const row = (over: Partial<RunningLowRowDto>): RunningLowRowDto => ({
  entityId: 1,
  itemId: '01990000-0000-7000-8000-0000000000e1',
  sku: 'CABLE-4',
  itemName: 'Cable 4 mm',
  unit: 'metre',
  category: 'cable',
  need: 'nothing_ordered',
  free: '30.000',
  held: '0.000',
  waiting: { orders: 0, qty: '0.000' },
  supply: { dueIn: '0.000', nextDueOn: null, nextOrder: null, lateOrder: null, draftOrder: null },
  hasPreferredVendor: true,
  lowAt: [{ hubId: HUB, hubName: 'Jaipur', free: '30.000', reorderLevel: '100.000' }],
  hiddenByCount: false,
  ...over,
});
const LIST = 'view=low&q=cable';
const drawn = async (rows: RunningLowRowDto[]) =>
  renderToStaticMarkup(await RunningLowList({ rows, companies: undefined, list: LIST }));

describe('what runs low', () => {
  it('says how much is free against which level', async () => {
    const text = await drawn([row({})]);
    expect(text).toContain('30 free, level 100');
    // Beside it, a phone's line of figures does not say the same again.
    expect(text).toContain('0 held, 0 due in');
    expect(text).not.toContain('30 free, 0 held');
  });

  it('names each hub where it runs low at more than one', async () => {
    const two = [
      { hubId: HUB, hubName: 'Jaipur', free: '30.000', reorderLevel: '100.000' },
      { hubId: HUB, hubName: 'Sikar', free: '5.500', reorderLevel: '40.000' },
    ];
    const text = await drawn([row({ lowAt: two })]);
    expect(text).toContain('Jaipur: 30 free, level 100');
    expect(text).toContain('Sikar: 5.5 free, level 40');
  });

  it('opens an item with the way back to this list, as it was searched', async () => {
    expect(await drawn([row({})])).toContain(`?list=${encodeURIComponent(LIST)}"`);
  });
});

describe('all items', () => {
  const shown = async (
    figures: Pick<StockItemRowDto, 'onHand' | 'held' | 'free'> & Partial<StockItemRowDto>,
  ) => {
    const item: StockItemRowDto = {
      entityId: 1,
      itemId: row({}).itemId,
      sku: 'CABLE-4',
      itemName: 'Cable 4 mm',
      unit: 'metre',
      category: 'cable',
      places: [{ hubId: HUB, hubName: 'Jaipur', onHand: figures.onHand }],
      runningLow: false,
      ...figures,
    };
    const list = StockItemsList({ rows: [item], companies: undefined, list: LIST });
    return renderToStaticMarkup(await list);
  };

  it('gives figures that add up: what is picked or in quarantine is said to be set apart', async () => {
    const text = await shown({ onHand: '147.000', held: '0.000', free: '120.000' });
    expect(text).toContain('147 on hand, 0 held, 120 free, 27 set apart');
    // Beside the columns of the table too, which leave it over.
    expect(text).toMatch(/<span class="[^"]*@md:inline[^"]*">27 set apart<\/span>/);
  });

  it('says nothing of it where there is none, binary fractions included', async () => {
    const text = await shown({ onHand: '0.300', held: '0.100', free: '0.200' });
    expect(text).toContain('0.3 on hand, 0.1 held, 0.2 free<');
    expect(text).not.toContain('set apart');
  });

  /** A phone's row of the item, as its lines are read: the name, the figures, where it is. */
  const onPhone = async (...given: Parameters<typeof shown>) => {
    const row = /<li class="phone-row.*<\/li>/s.exec(await shown(...given))?.[0] ?? '';
    const [name = '', where = ''] = row.split('<div class="phone-line"');
    return { name, where };
  };
  const hub = (n: number, hubName: string, onHand: string) => ({
    hubId: `01990000-0000-7000-8000-00000000000${String(n)}`,
    hubName,
    onHand,
  });

  it('gives a phone the figures first, then where it is under its own name', async () => {
    const { name, where } = await onPhone({ onHand: '300.000', held: '0.000', free: '300.000' });
    expect(name).toContain('300 on hand, 0 held, 300 free');
    expect(name).not.toContain('Where it is');
    expect(where).toMatch(/Where it is<\/dt><dd[^>]*>.*Jaipur 300/);
    expect(where).not.toContain('on hand');
  });

  it('gives a phone a line for each hub that holds some', async () => {
    const { where } = await onPhone({
      onHand: '305.500',
      held: '0.000',
      free: '305.500',
      places: [hub(1, 'Jaipur', '300.000'), hub(2, 'Sikar', '5.500')],
    });
    expect(where.match(/<span class="block @md:inline">[^<]*/g)).toEqual([
      '<span class="block @md:inline">Jaipur 300',
      '<span class="block @md:inline">Sikar 5.5',
    ]);
    expect(where.match(/Where it is/g)).toHaveLength(1);
  });

  it('asks nowhere where there is none, and still says that it runs low', async () => {
    const none = { onHand: '0.000', held: '0.000', free: '0.000', places: [], runningLow: true };
    const { name, where } = await onPhone(none);
    expect(name).toContain('0 on hand, 0 held, 0 free');
    expect(name).toContain('Running low');
    expect(where).not.toContain('Where it is');
    // In the table too, where it stands by the name as nothing holds the item.
    const table = (await shown(none)).split('<ul')[0] ?? '';
    expect(table.match(/Running low/g)).toHaveLength(1);
  });

  it('says once that it runs low, in the table and on a phone', async () => {
    const text = await shown({ onHand: '3.000', held: '0.000', free: '3.000', runningLow: true });
    expect(text.match(/<span class="@md:hidden"><span[^>]*>Running low/g)).toHaveLength(2);
    expect(text.match(/<span class="hidden @md:inline"><span[^>]*>Running low/g)).toHaveLength(2);
  });
});
