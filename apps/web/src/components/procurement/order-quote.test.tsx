// @vitest-environment jsdom
import type { VendorQuoteDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { OrderForm, type VendorSheet } from './order-form';

// The rate a person typed is the rate that is saved; the vendor's quote is a choice of its own, and
// goes by the quote it was read from.

const server = vi.hoisted(() => ({ create: vi.fn(), vendor: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: server.push }) }));
vi.mock('../../actions/procurement', () => ({ getVendor: server.vendor, listVendors: vi.fn() }));
vi.mock('../../actions/purchase-orders', () => ({
  createPurchaseOrder: server.create,
  updatePurchaseOrder: vi.fn(),
}));

const words = en.procurement.orderForm;
const quote = (id: string, rate: string) =>
  ({
    id,
    itemId: 'cable',
    entityId: 1,
    unit: 'metre',
    unitFactor: '1.000',
    rate,
    validUntil: '2027-01-31',
    status: 'live',
  }) as VendorQuoteDto;
const sheet = (...quotes: VendorQuoteDto[]) =>
  ({
    vendor: { id: 'v', name: 'Rajputana Cables', isActive: true },
    contacts: [],
    items: [
      {
        itemId: 'cable',
        itemName: 'Cable',
        sku: 'CAB',
        unit: 'metre',
        unitFactor: '1.000',
        vendorItemCode: null,
      },
    ],
    quotes,
  }) as unknown as VendorSheet;

let root: Root;
let host: HTMLElement;
const box = (kind: 'qty' | 'rate') =>
  document.getElementById(`line-${kind}-cable`) as HTMLInputElement;
function type(kind: 'qty' | 'rate', value: string): void {
  const input = box(kind);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const button = (name: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === name);
async function press(name: string): Promise<void> {
  await act(async () => {
    button(name)?.click();
    await Promise.resolve();
  });
}
/** The lines of the last order sent. */
const sent = () =>
  (server.create.mock.calls.at(-1)?.[0] as { lines: Record<string, unknown>[] }).lines[0];

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom measures nothing.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  // jsdom scrolls nothing.
  Element.prototype.scrollIntoView = () => undefined;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await opened(quote('old', '100.0000'));
  type('qty', '10');
});
/** The form with the item on it, once its lines are drawn. */
async function opened(offered: VendorQuoteDto): Promise<void> {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <OrderForm
          key={offered.id}
          title={words.createTitle}
          back={{ href: '/procurement/orders', label: 'Purchase orders' }}
          entityId={1}
          hubs={[{ id: 'north', name: 'North godown' }]}
          canRate
          sheet={sheet(offered)}
          itemId="cable"
        />
      </NextIntlClientProvider>,
    );
  });
  await vi.waitFor(async () => {
    await act(() => Promise.resolve());
    expect(box('qty')).not.toBeNull();
  });
}
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  for (const mock of Object.values(server)) mock.mockReset();
  vi.unstubAllGlobals();
});

describe('the rate of a line', () => {
  it('is saved as it was typed, also when it is the quote’s', async () => {
    server.create.mockResolvedValue({ ok: true, data: { id: 'order', poNo: 'PO-1' } });
    expect(box('rate').value).toBe('');
    type('rate', '100');
    await press(words.createSubmit);
    expect(sent()).toEqual({ itemId: 'cable', qty: '10', rate: '100' });
  });

  it('comes from the quote once that is taken, and typing puts the quote away', async () => {
    server.create.mockResolvedValue({ ok: false, error: 'internal' });
    await press(words.takeQuote);
    expect(box('rate').value).toBe('100');
    expect(document.activeElement).toBe(box('rate'));
    expect(host.textContent).toContain('Taken from the vendor’s quote, valid until 31-01-2027.');
    expect(button(words.takeQuote)).toBeUndefined();
    await press(words.createSubmit);
    expect(sent()).toEqual({ itemId: 'cable', qty: '10', quoteId: 'old' });
    type('rate', '95');
    expect(button(words.takeQuote)).toBeDefined();
    await press(words.createSubmit);
    expect(sent()).toEqual({ itemId: 'cable', qty: '10', rate: '95' });
  });

  it('says when the vendor’s quote ended, also beside a rate that was typed', async () => {
    const ended = { ...quote('ended', '90.0000'), status: 'expired', validUntil: '2026-11-30' };
    await opened(ended as VendorQuoteDto);
    const says = 'The quote ended on 30-11-2026. Check the rate.';
    expect(host.textContent).toContain(says);
    expect(host.textContent).not.toContain(words.noQuote);
    type('rate', '95');
    expect(host.textContent).toContain(says);
  });

  it('is never read from a comma that groups no thousands, and says what to write', async () => {
    server.create.mockResolvedValue({ ok: false, error: 'internal' });
    type('qty', '7,5');
    type('rate', '1,2');
    await press(words.createSubmit);
    expect(server.create).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Write 7.5, with a point.');
    expect(host.textContent).toContain('Write 1.2, with a point.');
    type('qty', '1,000');
    type('rate', '1,25,000');
    await press(words.createSubmit);
    expect(sent()).toEqual({ itemId: 'cable', qty: '1000', rate: '125000' });
  });

  it('is not another quote’s when the one taken has gone: the line says so and shows the new one', async () => {
    server.create.mockResolvedValueOnce({ ok: false, error: 'po_quote_missing' });
    server.vendor.mockResolvedValue({ ok: true, data: sheet(quote('new', '130.0000')) });
    await press(words.takeQuote);
    await press(words.createSubmit);
    await vi.waitFor(async () => {
      await act(() => Promise.resolve());
      expect(host.textContent).toContain(words.quoteGone);
    });
    expect(host.textContent).toContain('The vendor quotes ₹130.00');
    expect(box('rate').value).toBe('100');
    // Pressed again as it stands, nothing goes out.
    await press(words.createSubmit);
    expect(server.create).toHaveBeenCalledOnce();
    await press(words.takeQuote);
    expect(host.textContent).not.toContain(words.quoteGone);
    server.create.mockResolvedValue({ ok: true, data: { id: 'order', poNo: 'PO-1' } });
    await press(words.createSubmit);
    expect(sent()).toEqual({ itemId: 'cable', qty: '10', quoteId: 'new' });
  });
});

describe('the pack an item is bought in', () => {
  const seen = () => (server.create.mock.calls.at(-1)?.[0] as { seen: unknown }).seen;

  it('is told on a new order when it moved, and its boxes are written again', async () => {
    await press(words.takeQuote);
    const set = { itemId: 'cable', unit: 'set', factor: '6.000' };
    server.create.mockResolvedValueOnce({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['packs'],
        by: { kind: 'person', name: 'Bina Rao' },
        at: '2026-12-24T05:00:00.000Z',
        now: { packs: [set] },
      },
    });
    const old = quote('old', '100.0000');
    const anew = { ...quote('sets', '590.0000'), unit: 'set', unitFactor: '6.000' };
    server.vendor.mockResolvedValue({
      ok: true,
      data: sheet({ ...old, packInUse: false }, anew as VendorQuoteDto),
    });
    await press(words.createSubmit);
    expect(seen()).toEqual({ packs: [{ itemId: 'cable', unit: 'metre', factor: '1.000' }] });
    await vi.waitFor(async () => {
      await act(() => Promise.resolve());
      expect(host.textContent).toContain('The vendor quotes ₹590.00');
    });
    const says = host.textContent;
    for (const word of ['Bina Rao', 'Bought in metres', 'Bought in sets, 6 in each']) {
      expect(says).toContain(word);
    }
    expect(says).toContain(
      'Was 10 metres. Now bought in sets, 6 in each, so enter how many again.',
    );
    expect(says).toContain('Was ₹100.00 per metre. Enter the rate again.');
    expect([box('qty').value, box('rate').value]).toEqual(['', '']);

    // Ten metres are not ten sets: nothing goes out until the quantity is written again.
    await press(words.createSubmit);
    expect(server.create).toHaveBeenCalledOnce();
    type('qty', '2');
    await press(words.takeQuote);
    server.create.mockResolvedValue({ ok: true, data: { id: 'order', poNo: 'PO-1' } });
    await press(words.createSubmit);
    expect(sent()).toEqual({ itemId: 'cable', qty: '2', quoteId: 'sets' });
    expect(seen()).toEqual({ packs: [set] });
  });
});
