// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, press, settled, unmount } from '../../testing/mount';
import { ChangeAnswer } from './change-answer';
import { LeftoverStock } from './leftover-stock';
import { ReturnTasks, ReturnTaskButton, type ReturnFacts } from './return-tasks';

// A press on a return or on held leftovers is of what the page showed. Where a colleague changed
// that meanwhile nothing happens: the page says what is so now, and the next press is of that.

const writes = vi.hoisted(() => ({
  receiveReturn: vi.fn(),
  answerReturn: vi.fn(),
  sendReturn: vi.fn(),
  cancelReturn: vi.fn(),
  unholdSurplus: vi.fn(),
  reuseSurplus: vi.fn(),
}));
vi.mock('../../actions/returns', () => writes);
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn() }),
  usePathname: () => '/inventory/returns/r1',
}));
Element.prototype.scrollIntoView = () => undefined;
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

const ask = en.returns.ask;
const told = en.common.changed;
/** An item's answer, by the item's place in the question. */
const choice = (item: number, answer: 'again' | 'credited') => {
  const found = document
    .querySelectorAll('fieldset')
    [item]?.querySelector<HTMLElement>(`input[value="${answer}"]`);
  if (found === null || found === undefined) throw new Error(`no answer ${answer} to choose`);
  return found;
};
const page = () => document.body.textContent;
/** What the command answers of a page that is no longer true. */
const changedSince = (now: Record<string, unknown>) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: Object.keys(now),
    now,
    by: { kind: 'person', name: 'Meena Rathore' },
    at: '2026-12-01T05:30:00.000Z',
  },
});
const seenBy = (write: ReturnType<typeof vi.fn>, call: number) =>
  (write.mock.calls[call]?.[0] as { seen?: unknown } | undefined)?.seen;

const pump = { itemId: 'i1', qty: '2.000', binCode: null, serialNos: ['P-1', 'P-2'] };
const wire = { itemId: 'i2', qty: '40.500', binCode: 'A-01', serialNos: [] };
const ret = (over: Partial<ReturnFacts> = {}): ReturnFacts => ({
  id: 'r1',
  entityId: 1,
  returnNo: 14,
  kind: 'customer',
  party: 'Dudu Agro Centre',
  state: 'draft',
  lines: [
    {
      id: 'l1',
      itemId: 'i1',
      itemName: 'Pump 5 HP',
      qty: '2.000',
      binCode: null,
      serials: ['P-1', 'P-2'].map((serialNo) => ({ serialNo, decision: null })),
    },
    { id: 'l2', itemId: 'i2', itemName: 'Cable 4 mm', qty: '40.500', binCode: 'A-01', serials: [] },
  ],
  ...over,
});
const drawn = (task: 'receive' | 'send', facts: ReturnFacts) => (
  <ReturnTasks ret={facts} start={undefined}>
    <ReturnTaskButton task={task}>Start</ReturnTaskButton>
  </ReturnTasks>
);

beforeEach(() => {
  for (const write of Object.values(writes)) write.mockReset().mockResolvedValue({ ok: true });
  refresh.mockReset();
});
afterEach(async () => {
  await settled();
  await unmount();
});

describe.each([
  ['take in', 'receive', ask.receive, writes.receiveReturn, 'customer'],
  ['send', 'send', ask.send, writes.sendReturn, 'supplier'],
] as const)('to %s the goods of a return', (_name, task, confirm, write, kind) => {
  /** Taken in, each item is first sent again or credited; sent to the vendor, nothing is asked. */
  const answered = async () => {
    if (task === 'send') return;
    await click(choice(0, 'again'));
    await click(choice(1, 'credited'));
  };

  it('sends the goods the page showed', async () => {
    await mount(drawn(task, ret({ kind })));
    await click(button('Start'));
    await settled();
    await answered();
    await click(button(confirm));
    await settled();
    expect(seenBy(write, 0)).toEqual({ lines: [pump, wire] });
  });

  it('says what they are now, and only then goes on with those', async () => {
    const lines = [{ ...pump, qty: '1.000', serialNos: ['P-2'] }, wire];
    write.mockResolvedValueOnce(changedSince({ lines }));
    await mount(drawn(task, ret({ kind })));
    await click(button('Start'));
    await settled();
    await answered();
    await click(button(confirm));
    await settled();
    for (const words of [
      told.heading,
      'by Meena Rathore.',
      ask.goods,
      'Pump 5 HP, P-1, P-2',
      'Cable 4 mm, 40.5, from bin A-01',
    ]) {
      expect(page()).toContain(words);
    }
    const now = [...document.querySelectorAll('li')].map((each) => each.textContent);
    expect(now).toContain('Pump 5 HP, P-2');
    // The items to answer for are read again; what was sent to a vendor is not.
    if (task === 'send') expect(refresh).not.toHaveBeenCalled();
    await click(button(confirm));
    await settled();
    expect(seenBy(write, 1)).toEqual({ lines });
    expect(refresh).toHaveBeenCalled();
  });

  it('has the page opened again for an item it cannot name, and agrees to nothing', async () => {
    const lines = [pump, wire, { itemId: 'i9', qty: '3.000', binCode: null, serialNos: [] }];
    write.mockResolvedValue(changedSince({ lines }));
    await mount(drawn(task, ret({ kind })));
    await click(button('Start'));
    await settled();
    await answered();
    await click(button(confirm));
    await settled();
    expect(page()).toContain(told.nextOpenAgain);
    expect(button(told.openAgain)).toBeDefined();
    await click(button(confirm));
    await settled();
    expect(seenBy(write, 1)).toEqual({ lines: [pump, wire] });
    await press('Escape');
  });
});

describe('what the customer gets for goods taken in', () => {
  it('is asked of every item, none chosen beforehand, and sent with the goods', async () => {
    await mount(drawn('receive', ret()));
    await click(button('Start'));
    await settled();
    expect(document.querySelectorAll('input[type="radio"]:checked')).toHaveLength(0);
    await click(choice(0, 'credited'));
    await click(button(ask.receive));
    await settled();
    expect(writes.receiveReturn).not.toHaveBeenCalled();
    expect(page().split(ask.answerMissing)).toHaveLength(2);
    await click(choice(1, 'again'));
    await click(button(ask.receive));
    await settled();
    expect(writes.receiveReturn.mock.calls[0]?.[0]).toMatchObject({
      answers: [
        { lineId: 'l1', answer: 'credited' },
        { lineId: 'l2', answer: 'again' },
      ],
    });
  });

  it('is put right with the answer the page showed, or the one it says now', async () => {
    writes.answerReturn.mockResolvedValueOnce(changedSince({ answer: 'credited' }));
    await mount(
      <ChangeAnswer entityId={1} returnId="r1" lineId="l1" item="Pump 5 HP" answer="again" />,
    );
    const { credited } = en.returns.answer.change;
    await click(button(credited.open));
    await settled();
    await click(button(credited.confirmButton));
    await settled();
    expect(writes.answerReturn.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      returnId: 'r1',
      lineId: 'l1',
      answer: 'credited',
      seen: { answer: 'again' },
    });
    // A colleague credited it meanwhile: pressed again, there is nothing left to change.
    expect(page()).toContain(told.heading);
    await click(button(credited.confirmButton));
    await settled();
    expect(writes.answerReturn).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalled();
  });
});

describe('leftovers held for a dispatch', () => {
  const putBackOf = (item: string) => {
    const found = document.querySelector<HTMLElement>(`[aria-label="Put back leftover ${item}"]`);
    if (found === null) throw new Error(`nothing of ${item} to put back`);
    return found;
  };
  const held = (
    <LeftoverStock
      entityId={1}
      dispatchId="d9"
      lines={[
        { id: 'l1', itemId: 'i1', itemName: 'Pipe 2 inch', open: 0 },
        { id: 'l2', itemId: 'i2', itemName: 'Cable 4 mm', open: 0 },
      ]}
      suggestions={{
        items: [],
        held: [
          { lineId: 'l1', qty: '6.000' },
          { lineId: 'l2', qty: '2.500' },
        ],
        dispatchHubId: 'h1',
      }}
      canUse
    />
  );

  it('are put back as many as the page said, or as many as it says now', async () => {
    writes.unholdSurplus.mockResolvedValueOnce(changedSince({ qty: '8.000' }));
    await mount(held);
    const putBack = putBackOf('Pipe 2 inch');
    await click(putBack);
    await settled();
    expect(writes.unholdSurplus.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      dispatchId: 'd9',
      lineId: 'l1',
      seen: { qty: '6.000' },
    });
    expect(page()).toContain(told.heading);
    expect(page()).toContain('6 taken for this dispatch');
    expect(page()).toContain('8 taken for this dispatch');
    // The other line says what it said.
    expect(page()).toContain('2.5 taken for this dispatch');
    expect(page()).not.toContain(en.returns.leftovers.putBackFailed);
    await click(putBack);
    await settled();
    expect(seenBy(writes.unholdSurplus, 1)).toEqual({ qty: '8.000' });
    expect(refresh).toHaveBeenCalled();
  });

  it('says that they could not be put back for another reason', async () => {
    writes.unholdSurplus.mockResolvedValue({ ok: false, error: 'internal', reference: 'R-1' });
    await mount(held);
    await click(putBackOf('Cable 4 mm'));
    await settled();
    expect(page()).toContain(en.returns.leftovers.putBackFailed);
    expect(page()).not.toContain(told.heading);
  });
});
