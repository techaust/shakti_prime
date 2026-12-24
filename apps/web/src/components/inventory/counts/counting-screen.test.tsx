// @vitest-environment jsdom
import type { StockCountSheetDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import {
  boxOf,
  button,
  click,
  heldAction,
  mount,
  settled,
  typeIn,
  unmount,
} from '../../../testing/mount';
import { CountingScreen } from './counting-screen';
import type { Row } from './use-save-count';

// What a counter types is what is saved (docs/runs/phase7/vs-stock.md, the review of 24-12-2026):
// a part of a piece is refused, a serial number nobody knows is named, and a count that takes the
// place of another person's says so, with no figure.

const actions = vi.hoisted(() => ({ recordStockCount: vi.fn(), submitStockCount: vi.fn() }));
vi.mock('../../../actions/stock-counts', () => actions);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/inventory/counts/x',
}));
// The scanning is a file of its own, fetched when a sheet needs it: here it always comes late.
vi.mock('./serial-count', async (original) => {
  await new Promise((resolve) => setTimeout(resolve, 150));
  return original();
});
vi.mock('./count-tasks', () => ({ CountFailure: () => null }));
vi.mock('./count-more', () => ({ CountMore: () => null }));
const said = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock('@shakti/ui', async (original) => ({ ...(await original<object>()), toast: said }));

const words = en.inventory.counts.sheet;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const row = (facts: Partial<Row>): Row => ({
  binId: id(2),
  binCode: 'A1',
  itemId: id(3),
  sku: 'PUMP-5',
  itemName: 'Pump 5 HP',
  unit: 'nos',
  isSerialTracked: false,
  serialPattern: null,
  state: 'to_count',
  countedQty: null,
  serialNos: null,
  ...facts,
});
const sheet = (...rows: Row[]): StockCountSheetDto => ({
  count: {
    id: id(1),
    entityId: 1,
    hubId: id(4),
    hubCode: 'JAI',
    hubName: 'Jaipur',
    scope: 'hub',
    binIds: null,
    itemIds: null,
    state: 'counting',
    startedAt: '2026-12-24T04:00:00.000Z',
    startedBy: id(5),
    startedByName: 'Sunita',
    submittedAt: null,
    postedAt: null,
    postNote: null,
    cancelledAt: null,
    cancelReason: null,
  },
  rows,
  bins: [{ id: id(2), code: 'A1' }],
  progress: { itemsInBins: rows.length, toCount: rows.length, recountOpen: 0 },
});
const show = (...rows: Row[]) =>
  mount(
    <CountingScreen
      sheet={sheet(...rows)}
      binChoices={[]}
      shownBin={null}
      allBins
      bins={[]}
      canReview={false}
    />,
  );

let record: ReturnType<typeof heldAction>;
beforeEach(() => {
  record = heldAction();
  actions.recordStockCount.mockImplementation(record.action);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const save = () => click(button(words.save));
const problem = () => document.getElementById('count-qty-error')?.textContent ?? '';

describe('how much is here', () => {
  it('refuses a part of a piece in words, and leaves it as it was typed', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7.5');
    await save();
    expect(problem()).toBe(en.errors.stock_qty_whole);
    expect(boxOf('count-qty').value).toBe('7.5');
    expect(record.action).not.toHaveBeenCalled();
    await typeIn(boxOf('count-qty'), '7');
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '7' });
  });

  it('takes a part of a metre', async () => {
    await show(row({ unit: 'metre' }));
    await typeIn(boxOf('count-qty'), '7.5');
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '7.5' });
  });

  it('asks for a point where a comma was typed for one, and takes the commas of thousands', async () => {
    await show(row({ unit: 'metre' }));
    await typeIn(boxOf('count-qty'), '1,5');
    await save();
    expect(problem()).toBe('Write 1.5, with a point.');
    expect(record.action).not.toHaveBeenCalled();
    await typeIn(boxOf('count-qty'), '1,250.5');
    await save();
    expect(record.action.mock.calls[0]?.[0]).toMatchObject({ qty: '1250.5' });
  });

  it('says that another person had counted it, with no figure', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7');
    await save();
    await record.answer(0, { ok: true, data: { replacedAnother: true } });
    expect(said.success).toHaveBeenCalledTimes(1);
    expect(said.success).toHaveBeenCalledWith(
      'Pump 5 HP is saved. Another person had counted it before, and your count stands now.',
    );
  });

  it('says only that it is saved when nobody else had counted it', async () => {
    await show(row({}));
    await typeIn(boxOf('count-qty'), '7');
    await save();
    await record.answer(0, { ok: true, data: { replacedAnother: false } });
    expect(said.success).toHaveBeenCalledWith('Pump 5 HP is saved.');
  });
});

describe('the serial numbers in the bin', () => {
  it('names the one the records do not know', async () => {
    await show(row({ isSerialTracked: true }));
    await vi.waitFor(async () => {
      await settled();
      boxOf('count-serial');
    });
    for (const code of ['SN-1', 'SN-X', 'SN-3']) {
      await typeIn(boxOf('count-serial'), code);
      await click(button(en.inventory.shelf.add));
      await settled();
    }
    await save();
    await record.answer(0, { ok: false, error: 'stock_count_serial_unknown', serialNo: 'SN-X' });
    await settled();
    const alerts = [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent);
    expect(alerts).toEqual([`SN-X: ${en.errors.stock_count_serial_unknown}`]);
  });
});
