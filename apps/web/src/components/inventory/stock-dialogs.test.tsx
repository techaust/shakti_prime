// @vitest-environment jsdom
import type { StockItemDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  boxOf,
  button,
  click,
  heldAction,
  mount,
  press,
  settled,
  typeIn,
  unmount,
} from '../../testing/mount';
import { AdjustDialog, MoveDialog } from './stock-dialogs';

// Adjusting and moving stock by hand (docs/runs/phase7/vs-stock.md, the review of 24-12-2026): a
// lost answer reads as one, a part of a piece is refused, and a serial number still being looked
// up is waited for.

const actions = vi.hoisted(() => ({
  adjustStock: vi.fn(),
  transferStock: vi.fn(),
  reverseStock: vi.fn(),
}));
const labels = vi.hoisted(() => ({ resolveScannedCode: vi.fn() }));
vi.mock('../../actions/inventory', () => actions);
vi.mock('../../actions/labels', () => labels);
const bins = vi.hoisted(() => ({
  bins: [
    { id: '01990000-0000-7000-8000-0000000000a1', code: 'A1', kind: 'storage' },
    { id: '01990000-0000-7000-8000-0000000000b1', code: 'B1', kind: 'storage' },
    { id: '01990000-0000-7000-8000-0000000000c1', code: 'RECEIVING', kind: 'receiving' },
  ],
  failure: undefined,
}));
vi.mock('./use-hub-bins', () => ({ useHubBins: () => bins }));

const words = en.inventory.dialogs;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const [A1, B1, RECEIVING] = bins.bins.map((bin) => bin.id);
const HUB = id(0x10);
const item = (facts: Partial<StockItemDto>): StockItemDto => ({
  id: id(1),
  sku: 'PUMP-5',
  name: 'Pump 5 HP',
  unit: 'nos',
  category: 'pump',
  isSerialTracked: false,
  isActive: true,
  ...facts,
});
const form = {
  entityId: 1,
  hubs: [{ id: HUB, name: 'Jaipur' }],
  stock: [{ hubId: HUB, binId: A1 ?? '', binKind: 'storage' as const, onHand: '9.000' }],
  returnFocusTo: () => [],
  onClose: vi.fn(),
  onSaved: vi.fn(),
};

let adjust: ReturnType<typeof heldAction>;
let move: ReturnType<typeof heldAction>;
let look: ReturnType<typeof heldAction>;
beforeEach(() => {
  adjust = heldAction();
  move = heldAction();
  look = heldAction();
  actions.adjustStock.mockImplementation(adjust.action);
  actions.transferStock.mockImplementation(move.action);
  labels.resolveScannedCode.mockImplementation(look.action);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const alerts = () =>
  [...document.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent).join(' ');
const note = async () => {
  const box = document.querySelector('textarea');
  if (box === null) throw new Error('no reason box');
  await typeIn(box, 'Found behind the shelf');
};
const chooseTo = (bin: string | undefined) =>
  acted(() => {
    const select = document.getElementById('stock-move-to') as HTMLSelectElement;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, bin);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });

describe('where a form starts', () => {
  const row = (binId = '', binKind: 'storage' | 'receiving', onHand: string) => ({
    hubId: HUB,
    binId,
    binKind,
    onHand,
  });
  const stock = [
    row(A1, 'storage', '0.000'),
    row(B1, 'storage', '4.000'),
    row(RECEIVING, 'receiving', '8.000'),
  ];
  const starts = (box: string) => (document.getElementById(box) as HTMLSelectElement).value;

  it('is the bin that holds the goods: in receiving when they are moved, on a shelf when corrected', async () => {
    await mount(<MoveDialog {...form} stock={stock} item={item({})} />);
    expect(starts('stock-move-from')).toBe(RECEIVING);
    await unmount();
    await mount(<AdjustDialog {...form} stock={stock} item={item({})} />);
    expect(starts('stock-adjust-bin')).toBe(B1);
    await unmount();
    await mount(<MoveDialog {...form} stock={stock.slice(0, 2)} item={item({})} />);
    expect(starts('stock-move-from')).toBe(B1);
  });
});

describe('Adjust stock', () => {
  it('says that a lost answer is lost and that trying again saves nothing twice', async () => {
    await mount(<AdjustDialog {...form} item={item({})} />);
    await typeIn(boxOf('stock-adjust-qty'), '2');
    await note();
    await click(button(words.adjustSubmit));
    await adjust.answer(0, { ok: false, error: 'connection_lost' });
    await settled();
    expect(alerts()).toBe(en.errors.answer_lost);
    // The same details go again under the same key, so the server acts once.
    await click(button(words.adjustSubmit));
    const [first, second] = adjust.action.mock.calls;
    expect(second).toEqual(first);
  });

  it('refuses a part of a piece before it is sent, and takes a part of a metre', async () => {
    await mount(<AdjustDialog {...form} item={item({})} />);
    await typeIn(boxOf('stock-adjust-qty'), '1.5');
    await note();
    await click(button(words.adjustSubmit));
    expect(document.getElementById('stock-adjust-qty-error')?.textContent).toBe(
      en.errors.stock_qty_whole,
    );
    expect(adjust.action).not.toHaveBeenCalled();
    await unmount();
    await mount(<AdjustDialog {...form} item={item({ unit: 'metre' })} />);
    await typeIn(boxOf('stock-adjust-qty'), '1.5');
    await note();
    await click(button(words.adjustSubmit));
    expect(adjust.action.mock.calls[0]?.[0]).toMatchObject({ qty: '1.5' });
  });

  it('takes the commas of thousands, and asks for a point where another was typed', async () => {
    await mount(<AdjustDialog {...form} item={item({ unit: 'metre' })} />);
    await typeIn(boxOf('stock-adjust-qty'), '1,5');
    await note();
    // It foretells nothing from a number it cannot take.
    expect(document.querySelector('[role="status"]')?.textContent ?? '').toBe('');
    await click(button(words.adjustSubmit));
    expect(document.getElementById('stock-adjust-qty-error')?.textContent).toBe(
      'Write 1.5, with a point.',
    );
    expect(adjust.action).not.toHaveBeenCalled();
    await typeIn(boxOf('stock-adjust-qty'), '1,200');
    await click(button(words.adjustSubmit));
    expect(adjust.action.mock.calls[0]?.[0]).toMatchObject({ qty: '1200' });
  });

  it('waits for a serial number that is still being looked up, then saves it', async () => {
    await mount(<AdjustDialog {...form} item={item({ isSerialTracked: true })} />);
    await typeIn(boxOf('stock-adjust-serials'), 'SN-9');
    await press('Enter');
    await note();
    await click(button(words.adjustSubmit));
    // It asks for no serial number: one is on its way.
    expect(document.body.textContent).not.toContain(words.serialsInvalid);
    expect(adjust.action).not.toHaveBeenCalled();
    await look.answer(0, { ok: true, data: { outcome: 'not_ours' } });
    await settled();
    expect(adjust.action.mock.calls[0]?.[0]).toMatchObject({ serialNos: ['SN-9'] });
  });

  it('names the serial number a refusal is about', async () => {
    await mount(<AdjustDialog {...form} item={item({ isSerialTracked: true })} />);
    await typeIn(boxOf('stock-adjust-serials'), 'SN-9');
    await press('Enter');
    await look.answer(0, { ok: true, data: { outcome: 'not_ours' } });
    await note();
    await click(button(words.adjustSubmit));
    await adjust.answer(0, { ok: false, error: 'stock_serial_exists', serialNo: 'SN-9' });
    await settled();
    expect(alerts()).toBe(`SN-9: ${en.errors.stock_serial_exists}`);
  });
});

describe('Move between bins', () => {
  it('says that a lost answer is lost', async () => {
    await mount(<MoveDialog {...form} item={item({})} />);
    await chooseTo(B1);
    await typeIn(boxOf('stock-move-qty'), '2');
    await click(button(words.moveSubmit));
    await move.answer(0, { ok: false, error: 'connection_lost' });
    await settled();
    expect(alerts()).toBe(en.errors.answer_lost);
  });
});
