// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  boxOf,
  button,
  click,
  heldAction,
  mount,
  settled,
  typeIn,
  unmount,
} from '../../testing/mount';
import { PickingScreen, type PickLine } from './picking-screen';

// A quantity is what was typed: the box corrects no number, and what cannot be is refused in words
// (docs/runs/phase7/vs-stock.md, the lead's answers of 24-12-2026).

const actions = vi.hoisted(() => ({ pickDispatch: vi.fn(), resolveDispatchScan: vi.fn() }));
vi.mock('../../actions/dispatch', () => actions);
// One router for every drawing, as Next.js keeps it: the question of leaving hangs on it.
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/inventory/dispatch/x/pick',
}));
vi.mock('./dispatch-tasks', () => ({ TaskButton: () => null }));
const said = vi.hoisted(() => vi.fn());
vi.mock('@shakti/ui', async (original) => ({
  ...(await original<object>()),
  toast: { success: said, error: vi.fn() },
}));

const words = en.dispatch.picking;
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;

const line = (facts: Partial<PickLine>): PickLine => ({
  id: id(2),
  itemName: 'Submersible cable',
  sku: 'CABLE-4',
  unit: 'metre',
  tracked: false,
  qty: '12.500',
  qtyPicked: '0.000',
  bins: ['A1'],
  ...facts,
});

let pick: ReturnType<typeof heldAction>;
let scan: ReturnType<typeof heldAction>;

const show = (...lines: PickLine[]) =>
  mount(
    <PickingScreen
      entityId={1}
      dispatchId={id(1)}
      customer="Ramesh Kumar"
      about="Dispatch 7"
      lines={lines}
    />,
  );

beforeEach(() => {
  pick = heldAction();
  scan = heldAction();
  actions.pickDispatch.mockImplementation(pick.action);
  actions.resolveDispatchScan.mockImplementation(scan.action);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const box = () => boxOf('pick-qty');
/** Leaves the box, as pressing the next thing does. */
const leave = () =>
  acted(() => {
    box().blur();
  });
const save = () => click(button(words.save));
const problem = () => document.getElementById('pick-qty-error')?.textContent ?? '';
const sentQty = () => pick.action.mock.calls.map(([sent]) => (sent as { qty?: string }).qty);

describe('how much was taken', () => {
  it('sends 7.5 of 12.5 metres as 7.5, and goes on showing it', async () => {
    await show(line({}));
    await typeIn(box(), '7.5');
    await leave();
    expect(box().value).toBe('7.5');
    await save();
    expect(sentQty()).toEqual(['7.500']);
    await pick.answer(0, { ok: true, data: { qtyPicked: '10.000', qty: '12.500' } });
    // What was taken now, and what that comes to.
    expect(said).toHaveBeenCalledWith('Picked 7.5 of Submersible cable. That makes 10 of 12.5.');
  });

  it('leaves what stands in the box as it is when it is only touched', async () => {
    await show(line({ qty: '4.500' }));
    await acted(() => {
      box().focus();
    });
    await leave();
    expect(box().value).toBe('4.5');
    await save();
    expect(sentQty()).toEqual(['4.500']);
  });

  it('refuses more than is left in words, and sends nothing in its place', async () => {
    await show(line({ qty: '2.000', unit: 'nos' }));
    await typeIn(box(), '20');
    await leave();
    expect(box().value).toBe('20');
    expect(problem()).toBe('That is more than is left to pick on this line, which is 2.');
    await save();
    expect(pick.action).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(box());
    await typeIn(box(), '2');
    expect(problem()).toBe('');
    await save();
    expect(sentQty()).toEqual(['2.000']);
  });

  it('refuses a part of a piece, too many decimals, nought and what is no number', async () => {
    await show(line({ qty: '10.000', unit: 'nos' }));
    await typeIn(box(), '7.5');
    expect(problem()).toBe(en.errors.stock_qty_whole);
    await save();
    await typeIn(box(), '0');
    await save();
    expect(problem()).toBe(words.qtyMissing);
    await typeIn(box(), 'five');
    await save();
    expect(box().value).toBe('five');
    expect(problem()).toBe(words.qtyMissing);
    expect(pick.action).not.toHaveBeenCalled();
    await unmount();
    await show(line({}));
    await typeIn(box(), '7.1234');
    expect(problem()).toBe(words.qtyDecimals);
    await save();
    expect(pick.action).not.toHaveBeenCalled();
  });

  it('asks for a point where a comma was typed for one, once it is to be saved', async () => {
    await show(line({ qty: '30.000' }));
    await typeIn(box(), '1,2');
    // On the way to 1,200 as far as anybody knows.
    expect(problem()).toBe('');
    await save();
    expect(box().value).toBe('1,2');
    expect(problem()).toBe('Write 1.2, with a point.');
    await typeIn(box(), '1,20,00');
    expect(problem()).toBe('');
    await save();
    expect(problem()).toBe('Write the number without commas.');
    expect(pick.action).not.toHaveBeenCalled();
    await typeIn(box(), '1.2');
    await save();
    expect(sentQty()).toEqual(['1.200']);
    await unmount();
    // Nobody is sent for a part of a piece.
    await show(line({ qty: '30.000', unit: 'nos' }));
    await typeIn(box(), '1,2');
    await save();
    expect(problem()).toBe('Write the number without commas.');
  });

  it('takes the odd part a line has left, though its item is counted in pieces', async () => {
    // Orders made before pieces were checked may hold one.
    await show(line({ qty: '2.500', unit: 'nos' }));
    expect(box().value).toBe('2.5');
    await save();
    expect(sentQty()).toEqual(['2.500']);
  });
});

describe('serial numbers scanned on a slow line', () => {
  it('keeps both when the second is scanned before the first is looked up', async () => {
    await show(line({ tracked: true, unit: 'nos', qty: '3.000' }));
    const add = async (code: string) => {
      await typeIn(boxOf('pick-serial'), code);
      await click(button(en.inventory.shelf.add));
    };
    await add('SN-1');
    await add('SN-2');
    await scan.answer(0, { ok: true, data: { verdict: 'known', value: 'SN-1', lineId: id(2) } });
    await settled();
    await scan.answer(1, { ok: true, data: { verdict: 'known', value: 'SN-2', lineId: id(2) } });
    await settled();
    const list = document.querySelector(`ul[aria-label="${en.inventory.shelf.scanned}"]`);
    expect(list?.textContent).toContain('SN-1');
    expect(list?.textContent).toContain('SN-2');
  });

  it('waits at Save for a code that is still being looked up, and saves it with the others', async () => {
    await show(line({ tracked: true, unit: 'nos', qty: '2.000' }));
    const add = async (code: string) => {
      await typeIn(boxOf('pick-serial'), code);
      await click(button(en.inventory.shelf.add));
    };
    await add('SN-1');
    await scan.answer(0, { ok: true, data: { verdict: 'known', value: 'SN-1', lineId: id(2) } });
    await settled();
    await add('SN-2');
    // Save what is there, while the second is on its way.
    await click(button('Save this one'));
    expect(pick.action).not.toHaveBeenCalled();
    await scan.answer(1, { ok: true, data: { verdict: 'known', value: 'SN-2', lineId: id(2) } });
    await settled();
    expect(pick.action.mock.calls[0]?.[0]).toMatchObject({ serialNos: ['SN-1', 'SN-2'] });
  });
});

describe('a code that no box takes', () => {
  const cable = line({ id: id(2), qty: '30.000' });
  const pump = line({ id: id(3), itemName: 'Pump 5 HP', tracked: true, unit: 'nos', qty: '1.000' });
  const panel = line({ id: id(4), itemName: 'Panel', tracked: true, unit: 'nos', qty: '2.000' });
  const known = (value: string, lineId: string) => ({
    ok: true,
    data: { verdict: 'known', value, lineId },
  });

  /** A handheld scanner: the keys in a burst into whatever holds the focus, then Enter. */
  const scanner = (code: string) =>
    acted(() => {
      const at = document.activeElement ?? document.body;
      for (const key of [...Array.from(code), 'Enter']) {
        at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        if (!(at instanceof HTMLInputElement) || key === 'Enter') continue;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          at,
          at.value + key,
        );
        at.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
  const inHand = () => document.querySelector('section[tabindex="-1"]')?.getAttribute('aria-label');
  const listed = () =>
    document.querySelector(`ul[aria-label="${en.inventory.shelf.scanned}"]`)?.textContent ?? '';
  const page = () => document.body.textContent;

  it('chooses the line it belongs to from a counted one, and is kept there', async () => {
    await show(cable, pump);
    await typeIn(box(), '7.5');
    await settled();
    // Some time between the person's typing and the scanner's.
    await new Promise((resolve) => setTimeout(resolve, 100));
    await scanner('SN-77');
    expect(scan.action.mock.calls[0]?.[0]).toMatchObject({ lineId: cable.id, code: 'SN-77' });
    await scan.answer(0, known('SN-77', pump.id));
    await settled();
    expect(inHand()).toBe('Pump 5 HP');
    expect(listed()).toContain('SN-77');
    expect(page()).toContain('SN-77 is one of Pump 5 HP, which is here now.');
    await click(button(words.saveNext));
    expect(pick.action.mock.calls[0]?.[0]).toMatchObject({
      lineId: pump.id,
      serialNos: ['SN-77'],
    });
  });

  it('that is not known leaves the count as it was, and is said', async () => {
    await show(cable, pump);
    await typeIn(box(), '7.5');
    await new Promise((resolve) => setTimeout(resolve, 100));
    await scanner('SN-78');
    await scan.answer(0, { ok: true, data: { verdict: 'unknown' } });
    await settled();
    expect(inHand()).toBe('Submersible cable');
    expect(box().value).toBe('7.5');
    expect(page()).toContain('SN-78 is not known here');
    expect(problem()).toBe('');
  });

  it('is taken with the card in hand, and by a line that is not the one in hand', async () => {
    await show(panel, pump);
    await acted(() => {
      document.querySelector<HTMLElement>('section[tabindex="-1"]')?.focus();
    });
    await scanner('PNL-1');
    await scan.answer(0, known('PNL-1', panel.id));
    await settled();
    expect(listed()).toContain('PNL-1');
    // Typed into the serial box as well: another line's number is not lost, nor called wrong.
    await typeIn(boxOf('pick-serial'), 'SN-1');
    await click(button(en.inventory.shelf.add));
    await scan.answer(1, known('SN-1', pump.id));
    await settled();
    expect(inHand()).toBe('Pump 5 HP');
    expect(listed()).toContain('SN-1');
    // What was scanned of the first is still there, and says so.
    expect(page()).toContain('Take 2. 1 is scanned and not saved.');
    const panels = [...document.querySelectorAll('button')].find((b) =>
      b.textContent.includes('scanned and not saved'),
    );
    if (panels === undefined) throw new Error('the panels are not among those to come');
    await click(panels);
    expect(listed()).toContain('PNL-1');
  });

  it('scanned while the last one of the line in hand is still looked up is not lost', async () => {
    await show({ ...panel, qty: '1.000' }, pump);
    await typeIn(boxOf('pick-serial'), 'PNL-1');
    await click(button(en.inventory.shelf.add));
    await typeIn(boxOf('pick-serial'), 'SN-1');
    await click(button(en.inventory.shelf.add));
    await scan.answer(0, known('PNL-1', panel.id));
    await settled();
    await scan.answer(1, known('SN-1', pump.id));
    await settled();
    expect(inHand()).toBe('Pump 5 HP');
    expect(listed()).toContain('SN-1');
  });

  it('of a line that needs no more is said to be, and nothing is taken', async () => {
    await show(cable, { ...pump, qtyPicked: '1.000' });
    await scanner('SN-9');
    await scan.answer(0, known('SN-9', pump.id));
    await settled();
    expect(inHand()).toBe('Submersible cable');
    expect(page()).toContain('SN-9 is one of Pump 5 HP, which is picked already.');
  });

  it('stands in the way of nothing a person types slowly', async () => {
    await show(cable, pump);
    await acted(() => {
      box().focus();
    });
    await scanner('12');
    expect(scan.action).not.toHaveBeenCalled();
  });
});

describe('leaving the page', () => {
  /** The link back to the dispatch; a page without it fails here, not with a press of nothing. */
  const back = () => {
    const link = document.querySelector<HTMLElement>(`a[href^="/inventory/dispatch/${id(1)}"]`);
    if (link === null) throw new Error('no way back to the dispatch');
    return link;
  };
  // The question's code comes on its own: here before the first press, however busy the machine.
  beforeAll(async () => {
    await import('../screens/leave-question');
  });

  it('asks while something scanned is not saved, and goes at once when nothing is', async () => {
    await show(line({ tracked: true, unit: 'nos', qty: '2.000' }));
    // Nothing is scanned: the link is the browser's to follow.
    const free = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.body.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
      },
      { once: true },
    );
    await acted(() => {
      back().dispatchEvent(free);
    });
    expect(document.body.textContent).not.toContain('Leave without saving');
    await typeIn(boxOf('pick-serial'), 'SN-1');
    await click(button(en.inventory.shelf.add));
    await scan.answer(0, { ok: true, data: { verdict: 'known', value: 'SN-1', lineId: id(2) } });
    await settled();
    await acted(() =>
      back().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    );
    // The question's code comes on its own, a moment after the press.
    await vi.waitFor(async () => {
      await settled();
      expect(document.body.textContent).toContain('Leave without saving what you scanned?');
    });
    expect(document.body.textContent).toContain('1 serial number is scanned and not saved.');
  });
});
