// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import en from '../../../messages/en.json';

// An item or a vendor an undone import took off its list comes back with the next file that names
// it. Its sheet says so, and lets a person keep it out, through the same command that takes one out.

const ID = '01990000-0000-7000-8000-00000000d001';
interface Server {
  item: Record<string, unknown>;
  vendor: Record<string, unknown>;
  archiveItem: Mock;
  archiveVendor: Mock;
}
const server = vi.hoisted((): Server => ({
  item: {},
  vendor: {},
  archiveItem: vi.fn(),
  archiveVendor: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../actions/catalogue', () => ({
  getItem: () => Promise.resolve({ ok: true, data: server.item }),
  archiveItem: server.archiveItem,
}));
vi.mock('../../actions/procurement', () => ({
  getVendor: () => Promise.resolve({ ok: true, data: server.vendor }),
  archiveVendor: server.archiveVendor,
  setItemVendor: vi.fn(),
  withdrawVendorQuote: vi.fn(),
}));

const { ItemSheet } = await import('../catalogue/item-sheet');
const { VendorSheet } = await import('../procurement/vendor-sheet');

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  server.item = {
    id: ID,
    sku: 'C-1',
    name: 'Cable',
    category: 'cable',
    hsn: '8544',
    unit: 'metre',
    isSerialTracked: false,
    isActive: false,
    isStocked: true,
    specs: {},
    warrantyMonths: null,
    supplierWarrantyMonths: null,
    barcode: null,
    purchaseUnit: null,
    purchaseUnitFactor: null,
    serialPattern: null,
    curve: [],
    takenOutByUndo: true,
  };
  server.vendor = {
    vendor: {
      id: ID,
      name: 'Balaji Pipes',
      gstin: null,
      pan: null,
      address: {},
      paymentTermsDays: null,
      leadTimeDays: null,
      notes: null,
      isActive: false,
    },
    takenOffByUndo: true,
    contacts: [],
    items: [],
  };
  server.archiveItem.mockResolvedValue({ ok: true, data: { id: ID, isActive: false } });
  server.archiveVendor.mockResolvedValue({ ok: true, data: { id: ID, isActive: false } });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.clearAllMocks();
});

async function show(sheet: ReactNode): Promise<void> {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {sheet}
      </NextIntlClientProvider>,
    );
    await Promise.resolve();
  });
}
const item = (canWrite: boolean) => (
  <ItemSheet
    itemId={ID}
    canWrite={canWrite}
    returnFocusTo={() => []}
    onClose={vi.fn()}
    onChanged={vi.fn()}
  />
);
const vendor = (canWrite: boolean) => (
  <VendorSheet
    vendorId={ID}
    powers={{ canWrite, canRecordQuotes: false, quoteCompanies: [], companyNames: {} }}
    uploadLimit={{ contentTypes: [], maxBytes: 0 }}
    returnFocusTo={() => []}
    onClose={vi.fn()}
    onChanged={vi.fn()}
  />
);

/** Presses the last button of this name: the dialog's, once it is open. */
async function press(name: string): Promise<void> {
  const button = [...document.querySelectorAll('button')].filter((b) => b.textContent === name);
  await act(async () => {
    button.at(-1)?.click();
    await Promise.resolve();
  });
}

describe('a record an undone import took off its list', () => {
  it('is kept out of sale from the item sheet', async () => {
    await show(item(true));
    expect(document.body.textContent).toContain(en.catalogue.item.undoneNote);
    await press('Keep out of sale');
    expect(document.body.textContent).toContain('Keep Cable out of sale?');
    await press('Keep out of sale');
    expect(server.archiveItem).toHaveBeenCalledOnce();
    expect(server.archiveItem.mock.calls[0]?.[0]).toEqual({ itemId: ID });
    // A person's word now: nothing more to say or to press.
    expect(document.body.textContent).not.toContain(en.catalogue.item.undoneNote);
  });

  it('is kept archived from the vendor sheet', async () => {
    await show(vendor(true));
    expect(document.body.textContent).toContain(en.procurement.sheet.undoneNote);
    await press('Keep archived');
    expect(document.body.textContent).toContain('Keep Balaji Pipes archived?');
    server.vendor = { ...server.vendor, takenOffByUndo: false };
    await press('Keep archived');
    expect(server.archiveVendor.mock.calls[0]?.[0]).toEqual({ vendorId: ID });
    expect(document.body.textContent).not.toContain(en.procurement.sheet.undoneNote);
  });

  it('says nothing of it to a reader, nor of a record a person took out', async () => {
    await show(item(false));
    expect(document.body.textContent).not.toContain(en.catalogue.item.undoneNote);
    server.item = { ...server.item, takenOutByUndo: false };
    server.vendor = { ...server.vendor, takenOffByUndo: false };
    await show(vendor(true));
    expect(document.body.textContent).not.toContain('Keep archived');
  });
});
