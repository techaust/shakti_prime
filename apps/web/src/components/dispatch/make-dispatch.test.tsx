// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { MakeDispatch } from './make-dispatch';

const { createDispatch, pressOutcome, push } = vi.hoisted(() => ({
  createDispatch: vi.fn(),
  pressOutcome: vi.fn(),
  push: vi.fn(),
}));
vi.mock('../../actions/dispatch', () => ({ createDispatch }));
vi.mock('../../actions/press', () => ({ pressOutcome }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const made = { dispatchId: '01990000-0000-7000-8000-0000000000c3', dispatchNo: 12 };
const said = () => document.querySelector('[role=alert]')?.textContent;

/** Presses *Deliver from here*, whose answer is lost, and lets the page look for it. */
async function deliver() {
  await mount(
    <MakeDispatch
      entityId={1}
      salesOrderId="01990000-0000-7000-8000-0000000000c1"
      hubs={[{ hubId: '01990000-0000-7000-8000-0000000000c2', hubName: 'Jaipur', lines: 1 }]}
    />,
  );
  await click(button(en.dispatch.order.makeDelivery));
  await looked();
}
async function looked() {
  for (let n = 0; n < 12; n += 1) await settled();
}

beforeEach(() => {
  createDispatch.mockReset().mockResolvedValue({ ok: false, error: 'connection_lost' });
  pressOutcome.mockReset();
  push.mockReset();
  // The looks wait a few seconds after each other.
  vi.stubGlobal('setTimeout', (then: () => void) => setImmediate(then));
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
});

describe('making a dispatch whose answer is lost', () => {
  it('says that it does not know, offers only to look, and opens the dispatch it finds', async () => {
    pressOutcome.mockResolvedValue({ ok: false, error: 'connection_lost' });
    await deliver();
    expect(said()).toBe(en.errors.answer_unknown);
    for (const name of [en.dispatch.order.makeDelivery, en.dispatch.order.makeCollection]) {
      expect(button(name).disabled).toBe(true);
    }
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'saved', answer: made } });
    await click(button(en.common.record.lookAgain));
    await looked();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0]?.[0]).toContain(made.dispatchId);
    // It was sent once.
    expect(createDispatch).toHaveBeenCalledTimes(1);
  });

  it('says that nothing was saved once it has looked, and sends the next press under the same key', async () => {
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'none' } });
    await deliver();
    expect(said()).toBe(en.errors.answer_not_saved);
    createDispatch.mockResolvedValue({ ok: true, data: made });
    await click(button(en.dispatch.order.makeDelivery));
    await looked();
    expect(push).toHaveBeenCalledTimes(1);
    const [first, second] = createDispatch.mock.calls;
    expect(second?.[1]).toBe(first?.[1]);
  });
});
