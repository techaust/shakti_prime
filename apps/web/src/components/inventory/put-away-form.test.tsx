// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  button,
  choose,
  click,
  heldAction,
  mount,
  select,
  settled,
  unmount,
} from '../../testing/mount';
import { PutAwayForm, type LineToShelve } from './put-away-form';

// One press puts a whole receipt on its shelves, as the lines were shown; a shelf nobody chose is
// asked for, never guessed (W8).

const actions = vi.hoisted(() => ({ putAwayReceipt: vi.fn() }));
vi.mock('../../actions/inventory', () => actions);
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const said = vi.hoisted(() => vi.fn());
vi.mock('@shakti/ui', async (original) => ({
  ...(await original<object>()),
  toast: { success: said, error: vi.fn() },
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const cable: LineToShelve = {
  receiptLineId: id(2),
  itemName: 'Submersible cable',
  qty: '30.000',
  words: '30 metres',
  shelfId: id(11),
};
const pump: LineToShelve = {
  receiptLineId: id(3),
  itemName: 'Pump 5 HP',
  qty: '2.000',
  words: '2 pieces',
  shelfId: null,
};
let press: ReturnType<typeof heldAction>;
const show = (...lines: LineToShelve[]) =>
  mount(
    <PutAwayForm
      entityId={1}
      receiptId={id(1)}
      lines={lines}
      shelves={[
        { id: id(11), code: 'A-01' },
        { id: id(12), code: 'B-02' },
      ]}
    />,
  );

beforeEach(() => {
  press = heldAction();
  actions.putAwayReceipt.mockImplementation(press.action);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('a receipt onto its shelves', () => {
  it('goes with one press where every item has a shelf already', async () => {
    await show(cable);
    await click(button('Put away'));
    expect(press.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      receiptId: id(1),
      lines: [{ receiptLineId: cable.receiptLineId, qty: '30.000', binId: id(11) }],
    });
    await press.answer(0, { ok: true, data: { movementIds: [id(20)] } });
    expect(said).toHaveBeenCalledWith('1 item is on its shelf.');
    expect(refresh).toHaveBeenCalled();
    // Until the page is read again a second press sends nothing.
    await click(document.querySelector<HTMLElement>('button[type="submit"]') ?? document.body);
    expect(press.action).toHaveBeenCalledTimes(1);
  });

  it('asks for the shelf of an item the hub keeps nowhere, and sends nothing before', async () => {
    await show(cable, pump);
    await click(button('Put away'));
    expect(press.action).not.toHaveBeenCalled();
    const box = select(`put-away-${pump.receiptLineId}`);
    expect(document.activeElement).toBe(box);
    expect(document.body.textContent).toContain('Choose a shelf for it.');
    await choose(box, id(12));
    await click(button('Put away'));
    expect(press.action.mock.calls[0]?.[0]).toMatchObject({
      lines: [{ binId: id(11) }, { receiptLineId: pump.receiptLineId, binId: id(12) }],
    });
  });
});
