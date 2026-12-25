// @vitest-environment jsdom
import type { ReturnLineDto, ReturnSourceDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { DecideItems } from './decide-item';
import { SourceForm } from './source-form';
import { UseLeftoversDialog } from './use-leftovers-dialog';
import { WriteOffQuestion } from './write-off-question';

// What stands in a number box is what is sent, a part of a metre too; what cannot be is said beside
// the box, stays as it was typed, and nothing is sent.

const writes = vi.hoisted(() => ({
  createReturn: vi.fn(),
  logSurplus: vi.fn(),
  disposeReturn: vi.fn(),
  scrapSurplus: vi.fn(),
  reuseSurplus: vi.fn(),
  releaseSurplus: vi.fn(),
}));
vi.mock('../../actions/returns', () => writes);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/inventory/returns',
}));

// jsdom has neither; a form asks for both.
Element.prototype.scrollIntoView = vi.fn();
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const words = en.returns;

const page = () => document.body.textContent;
const box = (id: string): HTMLInputElement => {
  const found = document.getElementById(id);
  if (!(found instanceof HTMLInputElement)) throw new Error(`no box ${id}`);
  return found;
};
/** Types into a box as a person does: React hears of the value through its own setter. */
const type = (element: HTMLInputElement | HTMLTextAreaElement, text: string) =>
  acted(() => {
    const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value');
    set?.set?.call(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });

/** Where a return's reason is written. */
const reasonBox = () => {
  const found = document.getElementById('return-source-reason');
  if (found instanceof HTMLTextAreaElement || found instanceof HTMLInputElement) return found;
  throw new Error('no box for the reason');
};

/** What a box may hold, and what is sent for it; nothing for what cannot be. */
const TYPED = [
  ['12.5', '12.5'],
  ['0.125', '0.125'],
  [' 7 ', '7'],
  ['7.', undefined],
  ['1,200', '1200'],
  ['1,5', undefined],
  ['1,2,3', undefined],
  ['2.5555', undefined],
  ['minus 3', undefined],
  ['1,300', undefined],
] as const;

const source: ReturnSourceDto = {
  entityId: 1,
  kind: 'customer',
  sourceId: 'd1',
  sourceNo: '944',
  party: 'Dudu Agro Centre',
  hubName: 'Jaipur godown',
  open: true,
  lines: [
    {
      sourceLineId: 'sl1',
      itemId: 'i1',
      sku: 'CBL-4',
      itemName: 'Cable 4 mm',
      tracked: false,
      available: '1240.500',
      serials: [],
      binId: null,
    },
  ],
  bins: [],
};

const line: ReturnLineDto = {
  id: 'l1',
  position: 1,
  itemId: 'i1',
  sku: 'CBL-4',
  itemName: 'Cable 4 mm',
  tracked: false,
  qty: '1240.500',
  binCode: null,
  serials: [],
  qtyToStorage: '0.000',
  qtyToSurplus: '0.000',
  qtyScrapped: '0.000',
  answer: null,
};

/** The one call an action got, or undefined for none. */
const sent = (action: ReturnType<typeof vi.fn>): unknown => action.mock.calls[0]?.[0];

beforeEach(() => {
  for (const action of Object.values(writes)) {
    action.mockReset().mockResolvedValue({ ok: false, error: 'internal', reference: 'R-1' });
  }
});
afterEach(unmount);

describe('a number box of a return', () => {
  it.each(TYPED)('records a return of “%s”', async (typed, qty) => {
    await mount(
      <SourceForm source={source} purpose="customer" back={{ href: '/', label: 'Back' }} />,
    );
    await type(box('return-source-qty-sl1'), typed);
    await type(reasonBox(), 'Too long for the bore');
    await acted(() => document.querySelector('form')?.requestSubmit());
    await settled();
    expect(box('return-source-qty-sl1').value).toBe(typed);
    if (qty === undefined) {
      expect(writes.createReturn).not.toHaveBeenCalled();
      expect(box('return-source-qty-sl1').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(box('return-source-qty-sl1'));
    } else {
      expect(sent(writes.createReturn)).toMatchObject({ lines: [{ sourceLineId: 'sl1', qty }] });
    }
  });

  it.each(TYPED)('logs a leftover of “%s”', async (typed, qty) => {
    await mount(
      <SourceForm source={source} purpose="leftovers" back={{ href: '/', label: 'Back' }} />,
    );
    await type(box('return-source-qty-i1'), typed);
    await acted(() => document.querySelector('form')?.requestSubmit());
    await settled();
    expect(box('return-source-qty-i1').value).toBe(typed);
    if (qty === undefined) expect(writes.logSurplus).not.toHaveBeenCalled();
    else expect(sent(writes.logSurplus)).toMatchObject({ lines: [{ itemId: 'i1', qty }] });
  });

  it.each(TYPED)('decides “%s” of an item', async (typed, qty) => {
    await mount(
      <DecideItems
        entityId={1}
        returnId="r1"
        items={[{ line, usualBin: 'b1', waits: undefined }]}
        all={1}
        bins={[{ id: 'b1', code: 'A-01' }]}
      />,
    );
    // All of it stands there to begin with, the half metre too.
    expect(box('decide-qty').value).toBe('1240.5');
    await type(box('decide-qty'), typed);
    await acted(() => document.querySelector('form')?.requestSubmit());
    await settled();
    expect(box('decide-qty').value).toBe(typed);
    if (qty === undefined) {
      expect(writes.disposeReturn).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(box('decide-qty'));
    } else expect(sent(writes.disposeReturn)).toMatchObject({ lineId: 'l1', qty, binId: 'b1' });
  });

  it('says that a number has too many decimals, and which number is asked for', async () => {
    await mount(
      <SourceForm source={source} purpose="customer" back={{ href: '/', label: 'Back' }} />,
    );
    for (const [typed, words] of [
      ['2.5555', 'Write a number with up to three decimals.'],
      ['1,300', 'Only 1240.5 '],
    ] as const) {
      await type(box('return-source-qty-sl1'), typed);
      await acted(() => document.querySelector('form')?.requestSubmit());
      await settled();
      expect(page()).toContain(words);
    }
  });

  it.each([
    ['customer', 'sl1', 'sl2', writes.createReturn],
    ['supplier', 'sl1', 'sl2', writes.createReturn],
    ['leftovers', 'i1', 'i2', writes.logSurplus],
  ] as const)(
    'names the item whose quantity cannot be read, and saves nothing without it: %s',
    async (purpose, first, second, save) => {
      const two = {
        ...source,
        lines: source.lines.flatMap((each) => [
          each,
          { ...each, sourceLineId: 'sl2', itemId: 'i2', sku: 'PIPE-2', itemName: 'Pipe 2 inch' },
        ]),
      };
      await mount(
        <SourceForm source={two} purpose={purpose} back={{ href: '/', label: 'Back' }} />,
      );
      const unread = box(`return-source-qty-${second}`);
      const press = async () => {
        await acted(() => document.querySelector('form')?.requestSubmit());
        await settled();
      };
      await type(box(`return-source-qty-${first}`), '3');
      await type(reasonBox(), 'Too long for the bore');
      for (const typed of ['1,5', 'two', '7.']) {
        await type(unread, typed);
        await press();
        const told = document.getElementById(unread.getAttribute('aria-describedby') ?? '');
        expect(told?.textContent ?? page(), typed).toContain(
          'Write the quantity of Pipe 2 inch in digits, with a point for a part, like 2.5, or leave it empty.',
        );
        expect(page(), typed).not.toContain('quantity of Cable 4 mm in digits');
        expect(document.activeElement, typed).toBe(unread);
        expect(save, typed).not.toHaveBeenCalled();
      }
      // Written as it says, it goes with the other one.
      await type(unread, '1.5');
      await press();
      expect(page()).not.toContain('in digits');
      expect(sent(save)).toMatchObject({ lines: [{ qty: '3' }, { qty: '1.5' }] });
    },
  );

  it.each(TYPED)('writes “%s” of a leftover off', async (typed, qty) => {
    await mount(
      <WriteOffQuestion
        lot={{ id: 'x1', entityId: 1, itemName: 'Cable 4 mm', qty: '1240.500', single: false }}
        returnFocusTo={() => []}
        onClose={vi.fn()}
      />,
    );
    await settled();
    const amount = document.querySelector<HTMLInputElement>('input[inputmode="decimal"]');
    const why = document.querySelector('textarea');
    if (amount === null || why === null) throw new Error('the question has two boxes');
    expect(amount.value).toBe('1240.5');
    await type(amount, typed);
    await type(why, 'Cut in many places');
    await click(button(words.leftoverList.writeOff));
    await settled();
    expect(amount.value).toBe(typed);
    if (qty === undefined) expect(writes.scrapSurplus).not.toHaveBeenCalled();
    else expect(sent(writes.scrapSurplus)).toMatchObject({ lotId: 'x1', qty });
  });

  const leftovers = (
    <UseLeftoversDialog
      entityId={1}
      dispatchId="d9"
      line={{ id: 'dl1', itemId: 'i1', itemName: 'Cable 4 mm', open: 1300 }}
      lots={[
        { lotId: 'x1', qty: '1240.500', serialNo: null },
        { lotId: 'x2', qty: '12.000', serialNo: null },
      ]}
      returnFocusTo={() => []}
      onClose={vi.fn()}
    />
  );

  it.each(TYPED)('uses “%s” of a leftover, and never the rest without it', async (typed, qty) => {
    await mount(leftovers);
    await type(box('leftover-lot-x1'), typed);
    await type(box('leftover-lot-x2'), '3');
    await click(button(words.leftovers.useConfirm));
    await settled();
    expect(box('leftover-lot-x1').value).toBe(typed);
    if (qty === undefined) {
      expect(writes.reuseSurplus).not.toHaveBeenCalled();
      expect(box('leftover-lot-x1').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(box('leftover-lot-x1'));
    } else {
      expect(sent(writes.reuseSurplus)).toMatchObject({
        lots: [
          { lotId: 'x1', qty },
          { lotId: 'x2', qty: '3' },
        ],
      });
    }
  });

  it('asks how much of a leftover when nothing is written', async () => {
    await mount(leftovers);
    await click(button(words.leftovers.useConfirm));
    await settled();
    expect(writes.reuseSurplus).not.toHaveBeenCalled();
    expect(page()).toContain('Write how much to use of at least one lot.');
    expect(document.activeElement).toBe(box('leftover-lot-x1'));
  });
});
