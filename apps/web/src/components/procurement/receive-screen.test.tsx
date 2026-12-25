// @vitest-environment jsdom
import type { ReceiveGoodsDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ReceiveScreen } from './receive-screen';

const server = vi.hoisted(() => ({ post: vi.fn(), read: vi.fn(), push: vi.fn() }));
// One router for good, as Next gives it: what depends on it must not begin again at each drawing.
vi.mock('next/navigation', () => {
  const router = { push: server.push, refresh: vi.fn() };
  return { useRouter: () => router };
});
vi.mock('../../actions/purchase-orders', () => ({
  postGoodsReceipt: server.post,
  getReceiveGoods: server.read,
}));

const words = en.procurement.receive;
const line = {
  id: 'cable',
  sku: 'CBL-4',
  itemName: 'Solar cable',
  purchaseUnit: 'metre',
  unitFactor: '1.000',
  qty: '100.000',
  qtyReceived: '40.000',
  isSerialTracked: false,
  serialPattern: null,
  isDcr: false,
};
const pipe = { ...line, id: 'pipe', itemName: 'Pipe', qty: '10.000', qtyReceived: '0.000' };
/** The order with this much cable in, and the receipts that brought it. */
const goods = (
  cable: string,
  over: { state?: string; receipts?: object[]; pipe?: string } = {},
): ReceiveGoodsDto =>
  ({
    order: {
      id: 'order',
      poNo: 'PO-1',
      state: over.state ?? 'partially_received',
      vendorName: 'Vikas Electricals',
      hubName: 'North godown',
      lines: [
        { ...line, qtyReceived: cable },
        { ...pipe, qtyReceived: over.pipe ?? '0.000' },
      ],
    },
    bins: [
      { id: 'bin', code: 'RCV-1', kind: 'receiving' },
      { id: 'held', code: 'Q-1', kind: 'quarantine' },
    ],
    received: [
      { poLineId: 'cable', qty: cable },
      { poLineId: 'pipe', qty: over.pipe ?? '0.000' },
    ],
    receipts: over.receipts ?? [],
  }) as unknown as ReceiveGoodsDto;
const mahendras = {
  id: 'grn',
  grnNo: 'SS/GRN/8',
  state: 'posted',
  byName: 'Mahendra',
  at: '2026-12-24T05:00:00.000Z',
  lines: [],
};

let root: Root;
let host: HTMLElement;
const wrapped = (data: ReceiveGoodsDto) => (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
    <ReceiveScreen data={data} />
  </NextIntlClientProvider>
);
const show = (data: ReceiveGoodsDto) => {
  act(() => {
    root.render(wrapped(data));
  });
};
const box = (id: string) => document.getElementById(id) as HTMLInputElement;
function set(control: HTMLInputElement | HTMLSelectElement, value: string): void {
  const kind = control instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(control, value);
    control.dispatchEvent(
      new Event(kind === HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    );
  });
}
async function press(name: string): Promise<void> {
  const button = [...document.querySelectorAll('button')].filter((b) => b.textContent === name);
  expect(button.length, name).toBeGreaterThan(0);
  await act(async () => {
    button.at(-1)?.click();
    await Promise.resolve();
  });
}
/** What the open question says; it draws once its own code is there. */
async function question(role = 'alertdialog'): Promise<string> {
  return vi.waitFor(async () => {
    await act(() => Promise.resolve());
    const open = document.querySelector(`[role="${role}"]`);
    expect(open).not.toBeNull();
    return open?.textContent ?? '';
  });
}
const closed = () =>
  vi.waitFor(async () => {
    await act(() => Promise.resolve());
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });
const refused = (error: string, asRead?: object) => ({ ok: false, error, asRead });
const changedSinceRead = refused('changed_since_read', { changed: ['received'] });
const saved = { ok: true, data: { grnNo: 'SS/GRN/9' } };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom scrolls nothing and measures nothing.
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  for (const mock of Object.values(server)) mock.mockReset();
  vi.unstubAllGlobals();
});

describe('ReceiveScreen', () => {
  it('starts with an empty count, and says beside the box what is still to come', () => {
    const html = renderToStaticMarkup(wrapped(goods('40.000')));
    const count = /<input[^>]*id="receive-qty-cable"[^>]*>/.exec(html)?.[0] ?? '';
    expect(count).toContain('value=""');
    expect(html).toContain(words.nothingYet);
    expect(html).toContain('60 metres still to come, of 100 ordered');
  });

  it('saves a receipt only from its question, with what was in when the count began', async () => {
    server.post.mockResolvedValue(saved);
    show(goods('40.000'));
    set(box('receive-qty-cable'), '1,000');
    expect(host.textContent).toContain('more than the order waits for');
    set(box('receive-qty-cable'), '25');
    await press(words.submit);
    expect(await question()).toContain('Into stock: 25 metres.');
    expect(server.post).not.toHaveBeenCalled();
    await press(words.submit);
    expect(server.post).toHaveBeenCalledOnce();
    expect(server.post.mock.calls[0]?.[0]).toMatchObject({
      purchaseOrderId: 'order',
      seen: { received: goods('40.000').received },
      lines: [{ poLineId: 'cable', qty: '25', binId: 'bin' }],
    });
    await vi.waitFor(() => {
      expect(server.push).toHaveBeenCalledWith('/procurement/orders/order');
    });
  });

  it.each([
    ['metre', 'Write 7.5, with a point.'],
    ['nos', en.common.number.noCommas],
  ])('says how to write 7,5 of something counted in %s', async (unit, says) => {
    const page = goods('40.000');
    const [cable, ...rest] = page.order.lines;
    const lines = [{ ...cable, purchaseUnit: unit }, ...rest];
    show({ ...page, order: { ...page.order, lines } } as ReceiveGoodsDto);
    set(box('receive-qty-cable'), '7,5');
    await press(words.submit);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(host.textContent).toContain(says);
  });

  it('asks before a count is left, and only once something was counted', async () => {
    show(goods('40.000'));
    const leave = async () => {
      const back = host.querySelector<HTMLAnchorElement>('a[href="/procurement/orders/order"]');
      expect(back).not.toBeNull();
      // Whether the page took the click for itself, before the link's own part hears it.
      let kept = false;
      back?.addEventListener(
        'click',
        (event) => {
          kept = event.defaultPrevented;
          event.preventDefault();
          event.stopPropagation();
        },
        { once: true },
      );
      await act(async () => {
        back?.click();
        await Promise.resolve();
      });
      return kept;
    };
    expect(await leave()).toBe(false);
    set(box('receive-qty-cable'), '25');
    expect(await leave()).toBe(true);
    expect(await question('dialog')).toContain(en.unsaved.title);
    expect(server.push).not.toHaveBeenCalled();
  });

  it('says of goods in a bin for checking that they are held, not in stock', async () => {
    show(goods('40.000'));
    set(box('receive-qty-cable'), '8');
    set(box('receive-qty-pipe'), '2');
    expect(host.textContent).not.toContain(words.heldNote);
    const bin = host.querySelector<HTMLSelectElement>('select[aria-label="Bin for Pipe"]');
    if (bin === null) throw new Error('no bin');
    set(bin, 'held');
    expect(host.textContent).toContain(words.heldNote);
    await press(words.submit);
    const asked = await question();
    expect(asked).toContain('Into stock: 8 metres.');
    expect(asked).toContain('Held for checking: 2 metres.');
  });

  it('says what a colleague received meanwhile, keeps the count, and asks before it counts twice', async () => {
    server.post.mockResolvedValueOnce(changedSinceRead).mockResolvedValueOnce(saved);
    server.read.mockResolvedValue({
      ok: true,
      data: goods('70.000', { receipts: [mahendras] }),
    });
    show(goods('40.000'));
    set(box('receive-qty-cable'), '30');
    await press(words.submit);
    await question();
    await press(words.submit);
    await closed();
    const said = document.querySelector('[role="group"][aria-describedby]');
    const notice = said?.textContent ?? '';
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(said);
    });
    expect(notice).toContain(words.moved.title);
    expect(notice).toContain('Mahendra saved SS/GRN/8 on 24-12-2026');
    expect(notice).toContain('Solar cable');
    expect(notice).toMatch(/40 metres.*70 metres/);
    expect(box('receive-qty-cable').value).toBe('30');
    expect(server.push).not.toHaveBeenCalled();

    await press(words.submit);
    expect(await question()).toContain(
      'Already in since you began to count: Solar cable: 30 metres.',
    );
    expect(server.post).toHaveBeenCalledOnce();
    await press(words.submitOthers);
    expect(server.post.mock.calls[1]?.[0]).toMatchObject({
      seen: { received: [{ poLineId: 'cable', qty: '70.000' }, { poLineId: 'pipe' }] },
    });
  });

  it('still says the whole difference when a second change follows the first', async () => {
    server.post.mockResolvedValue(changedSinceRead);
    server.read
      .mockResolvedValueOnce({ ok: true, data: goods('70.000', { receipts: [mahendras] }) })
      .mockResolvedValueOnce({
        ok: true,
        data: goods('80.000', {
          receipts: [{ ...mahendras, id: 'grn2', grnNo: 'SS/GRN/9', byName: 'Kavita' }, mahendras],
        }),
      });
    show(goods('40.000'));
    set(box('receive-qty-cable'), '20');
    await press(words.submit);
    await question();
    await press(words.submit);
    await closed();
    // Asked whether these are other goods, and refused for what came in while they looked.
    await press(words.submit);
    await question();
    await press(words.submitOthers);
    await closed();
    expect(server.post).toHaveBeenCalledTimes(2);
    const notice = document.querySelector('[role="group"][aria-describedby]')?.textContent ?? '';
    expect(notice).toContain('Mahendra saved SS/GRN/8');
    expect(notice).toContain('Kavita saved SS/GRN/9');
    expect(notice).toMatch(/40 metres.*80 metres/);
  });

  it('says it also when the page was read again beneath the count', async () => {
    server.post.mockResolvedValueOnce(changedSinceRead);
    const now = goods('70.000', { receipts: [mahendras] });
    server.read.mockResolvedValue({ ok: true, data: now });
    show(goods('40.000'));
    set(box('receive-qty-cable'), '30');
    show(now);
    await press(words.submit);
    await question();
    await press(words.submit);
    await closed();
    expect(server.post.mock.calls[0]?.[0]).toMatchObject({
      seen: { received: [{ poLineId: 'cable', qty: '40.000' }, { poLineId: 'pipe' }] },
    });
    const notice = document.querySelector('[role="group"][aria-describedby]')?.textContent ?? '';
    expect(notice).toContain('Mahendra saved SS/GRN/8 on 24-12-2026');
    expect(notice).toMatch(/40 metres.*70 metres/);
  });

  it('says so in its question when the order could not be read again', async () => {
    server.post.mockResolvedValueOnce(changedSinceRead);
    server.read.mockRejectedValue(new TypeError('Failed to fetch'));
    show(goods('40.000'));
    set(box('receive-qty-cable'), '30');
    await press(words.submit);
    await question();
    await press(words.submit);
    await vi.waitFor(async () => {
      expect(await question()).toContain(en.errors.connection_lost);
    });
    expect(box('receive-qty-cable').value).toBe('30');
  });

  it('keeps on the page a line that is all in by now, and says so under its count', async () => {
    server.post.mockResolvedValueOnce(changedSinceRead);
    server.read.mockResolvedValue({
      ok: true,
      data: goods('100.000', { receipts: [mahendras] }),
    });
    show(goods('40.000'));
    set(box('receive-qty-cable'), '60');
    await press(words.submit);
    await question();
    await press(words.submit);
    await closed();
    expect(box('receive-qty-cable').value).toBe('60');
    expect(host.textContent).toContain(words.allIn);
    await press(words.submit);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(server.post).toHaveBeenCalledOnce();
  });

  it.each([
    ['received', 'changed_since_read', words.moved.ended.received],
    ['cancelled', 'purchase_order_not_open', words.moved.ended.cancelled],
    ['closed', 'purchase_order_transition_not_allowed', words.moved.ended.closed],
  ])('leads to the order once it is %s and waits for nothing', async (state, error, title) => {
    server.post.mockResolvedValueOnce(refused(error));
    server.read.mockResolvedValue({ ok: true, data: goods('100.000', { state, pipe: '10.000' }) });
    show(goods('40.000'));
    set(box('receive-qty-cable'), '60');
    await press(words.submit);
    await question();
    await press(words.submit);
    await closed();
    expect(host.textContent).toContain(title);
    expect(host.textContent).toContain(words.moved.nothingWaits);
    const link = [...host.querySelectorAll('a')].find(
      (a) => a.textContent === words.moved.openOrder,
    );
    expect(link?.getAttribute('href')).toBe('/procurement/orders/order');
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).not.toContain(
      words.submit,
    );
  });
});
