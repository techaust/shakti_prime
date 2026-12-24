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
    rate,
    validUntil: '2027-01-31',
    status: 'live',
  }) as VendorQuoteDto;
const sheet = (...quotes: VendorQuoteDto[]) =>
  ({
    vendor: { id: 'v', name: 'Rajputana Cables', isActive: true },
    contacts: [],
    items: [
      { itemId: 'cable', itemName: 'Cable', sku: 'CAB', unit: 'metre', vendorItemCode: null },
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
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <OrderForm
          title={words.createTitle}
          back={{ href: '/procurement/orders', label: 'Purchase orders' }}
          entityId={1}
          hubs={[{ id: 'north', name: 'North godown' }]}
          canRate
          sheet={sheet(quote('old', '100.0000'))}
          itemId="cable"
        />
      </NextIntlClientProvider>,
    );
  });
  await vi.waitFor(async () => {
    await act(() => Promise.resolve());
    expect(box('qty')).not.toBeNull();
  });
  type('qty', '10');
});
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
