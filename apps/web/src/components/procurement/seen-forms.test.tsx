// @vitest-environment jsdom
import type { VendorDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { savedDraft } from '../../screens/order-moved';
import { OrderForm, type VendorSheet } from './order-form';
import { EndQuestion } from './order-questions';
import { VendorFormDialog } from './vendor-form';
import { ContactsDialog, ItemLinkDialog } from './vendor-links-form';
import { VendorMore, VendorTasks, SuppliesPlace } from './vendor-tasks';

// Each press sends what its page showed. When a colleague changed it meanwhile the form says what,
// keeps what was typed, and the next press is of what it has just said.

const server = vi.hoisted(() => ({
  updatePurchaseOrder: vi.fn(),
  cancelPurchaseOrder: vi.fn(),
  getPurchaseOrder: vi.fn(),
  getVendor: vi.fn(),
  other: vi.fn(),
  updateVendor: vi.fn(),
  setVendorContacts: vi.fn(),
  setItemVendor: vi.fn(),
  getItemVendorFacts: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: server.refresh }),
  usePathname: () => '/procurement',
}));
vi.mock('../../actions/purchase-orders', () => ({
  updatePurchaseOrder: server.updatePurchaseOrder,
  cancelPurchaseOrder: server.cancelPurchaseOrder,
  getPurchaseOrder: server.getPurchaseOrder,
  approvePurchaseOrder: server.other,
  closePurchaseOrder: server.other,
  createPurchaseOrder: server.other,
  reverseGoodsReceipt: server.other,
  sendPurchaseOrder: server.other,
}));
vi.mock('../../actions/procurement', () => ({
  createVendor: server.other,
  findVendorsNamed: server.other,
  getVendor: server.getVendor,
  updateVendor: server.updateVendor,
  setVendorContacts: server.setVendorContacts,
  setItemVendor: server.setItemVendor,
  getItemVendorFacts: server.getItemVendorFacts,
}));
vi.mock('./item-search', () => ({
  ItemSearch: ({ onItemChange }: { onItemChange: (item: object) => void }) => (
    <button
      type="button"
      onClick={() => {
        onItemChange({ id: 'cable', name: 'Cable 6 sq mm', sku: 'CAB-006' });
      }}
    >
      Find the cable
    </button>
  ),
}));
// The menu draws its lines when it opens; here each is a button.
vi.mock('@shakti/ui/more-menu', () => ({
  MoreMenu: ({ items }: { items: { id: string; label: string; onSelect: () => void }[] }) =>
    items.map((item) => (
      <button key={item.id} type="button" onClick={item.onSelect}>
        {item.label}
      </button>
    )),
}));

const at = '2026-12-24T05:00:00.000Z';
const refusal = (changed: string[], now: object) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: { changed, by: { kind: 'person', name: 'Bina Rao' }, at, now },
});
const saved = { ok: true, data: { id: 'order', poNo: 'SS/PO/7', name: 'Rajputana Cables' } };

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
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

const says = () => document.body.textContent;
const notice = () => document.querySelector('[role="group"][aria-labelledby$="-title"]');
const settled = (is: () => void) =>
  vi.waitFor(async () => {
    await act(() => Promise.resolve());
    is();
  });
function show(page: ReactElement): void {
  act(() => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {page}
      </NextIntlClientProvider>,
    );
  });
}
async function press(name: string): Promise<void> {
  await settled(() => {
    expect(
      [...document.querySelectorAll('button')].some((b) => b.textContent === name),
      name,
    ).toBe(true);
  });
  await act(async () => {
    [...document.querySelectorAll('button')].findLast((b) => b.textContent === name)?.click();
    await Promise.resolve();
  });
}
const box = (id: string) =>
  document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
function type(id: string, value: string): void {
  const to = box(id);
  const kind = to instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(to, value);
    to?.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
/** What the last press sent. */
const sent = (action: keyof typeof server) =>
  server[action].mock.calls.at(-1)?.[0] as Record<string, unknown>;
const opened = { returnFocusTo: () => [], onClose: vi.fn(), onDone: vi.fn() };

/** The notice has the keyboard, names who changed it, and shows what was and what is. */
function toldOf(...words: string[]): void {
  expect(document.activeElement).toBe(notice());
  const { textContent } = notice() ?? {};
  for (const word of ['Bina Rao', ...words]) expect(textContent).toContain(word);
  expect(says()).not.toContain(en.errors.changed_since_read);
}

describe('a purchase order', () => {
  const line = (itemId: string, name: string, qty: string, unitRate: string | null) => ({
    itemId,
    itemName: name,
    sku: itemId,
    purchaseUnit: 'metre',
    qty,
    unitRate,
  });
  const order = (over: object = {}) =>
    ({
      id: 'order',
      vendorId: 'v',
      vendorName: 'Rajputana Cables',
      deliverToWarehouseId: 'north',
      hubName: 'North godown',
      expectedAt: '2026-12-30',
      notes: null,
      lines: [line('cable', 'Cable 6 sq mm', '10.000', '68.0000')],
      totals: null,
      ...over,
    }) as never;
  const sheet = { vendor: { id: 'v', name: 'Rajputana Cables' }, contacts: [], items: [] };
  const words = en.procurement.orderForm;
  const form = (canRate = true, over: object = {}) => {
    show(
      <OrderForm
        title="Change SS/PO/7"
        back={{ href: '/procurement/orders', label: 'Purchase orders' }}
        entityId={1}
        hubs={[
          { id: 'north', name: 'North godown' },
          { id: 'south', name: 'South godown' },
        ]}
        canRate={canRate}
        sheet={sheet as unknown as VendorSheet}
        draft={savedDraft(order(over))}
      />,
    );
    return settled(() => {
      expect(box('line-qty-cable')).not.toBeNull();
    });
  };

  it('is saved over nobody: what changed is told, what was typed stays, the rest follows', async () => {
    await form();
    type('order-notes', 'Call before unloading');
    const now = order({
      expectedAt: '2027-01-05',
      lines: [
        line('cable', 'Cable 6 sq mm', '25.000', '70.0000'),
        line('clamp', 'Clamp', '4.000', null),
      ],
    });
    server.updatePurchaseOrder.mockResolvedValueOnce(refusal(['expectedAt', 'lines'], {}));
    server.getPurchaseOrder.mockResolvedValue({ ok: true, data: now });
    await press(words.saveSubmit);
    expect(sent('updatePurchaseOrder').seen).toEqual({
      deliverToWarehouseId: 'north',
      expectedAt: '2026-12-30',
      notes: null,
      lines: [{ itemId: 'cable', qty: '10.000', unitRate: '68.0000' }],
    });
    await settled(() => {
      toldOf('30-12-2026', '05-01-2027', '10 metres at ₹68.00', '25 metres at ₹70.00', 'Clamp');
    });
    expect(notice()?.textContent).toContain(words.movedNoLine);
    expect(box('order-notes')?.value).toBe('Call before unloading');
    expect(box('order-expected')?.value).toBe('05-01-2027');
    expect(box('line-qty-cable')?.value).toBe('25');

    server.updatePurchaseOrder.mockResolvedValueOnce(saved);
    await press(words.saveSubmit);
    expect(sent('updatePurchaseOrder')).toMatchObject({
      expectedAt: '2027-01-05',
      notes: 'Call before unloading',
      lines: [
        { itemId: 'cable', qty: '25' },
        { itemId: 'clamp', qty: '4' },
      ],
      seen: { expectedAt: '2027-01-05', notes: null },
    });
  });

  it('says the refusal itself when the order could not be read again, and keeps the boxes', async () => {
    await form();
    type('line-qty-cable', '12');
    server.updatePurchaseOrder.mockResolvedValueOnce(refusal(['notes'], {}));
    server.getPurchaseOrder.mockResolvedValue({ ok: false, error: 'internal', reference: 'r' });
    await press(words.saveSubmit);
    await settled(() => {
      expect(says()).toContain(en.errors.changed_since_read);
    });
    expect(notice()).toBeNull();
    expect(box('line-qty-cable')?.value).toBe('12');
  });

  it('says no word of a rate to whoever reads none', async () => {
    const plain = (over: object = {}) =>
      Object.fromEntries(Object.entries(order(over)).filter(([field]) => field !== 'totals'));
    const bare = [{ ...line('cable', 'Cable 6 sq mm', '10.000', null), unitRate: undefined }];
    await form(false, { totals: undefined, lines: bare });
    server.updatePurchaseOrder.mockResolvedValueOnce(refusal(['notes'], {}));
    server.getPurchaseOrder.mockResolvedValue({
      ok: true,
      data: plain({ notes: 'Unload at the back', lines: bare }),
    });
    await press(words.saveSubmit);
    await settled(() => {
      toldOf('Unload at the back');
    });
    expect(says()).not.toMatch(/₹|rate/i);
  });

  it('is cancelled only as it stood when the question opened, and the reason stays', async () => {
    const ask = en.procurement.orderActions;
    const { states } = en.buying.order;
    show(
      <EndQuestion
        {...opened}
        kind="cancel"
        orderId="order"
        poNo="SS/PO/7"
        state="draft"
        states={states}
      />,
    );
    await settled(() => {
      expect(document.querySelector('textarea')).not.toBeNull();
    });
    const { id } = document.querySelector('textarea') ?? {};
    type(id ?? '', 'Bought elsewhere');
    server.cancelPurchaseOrder.mockResolvedValueOnce(refusal(['state'], { state: 'approved' }));
    await press(ask.cancelConfirm);
    expect(sent('cancelPurchaseOrder').seen).toEqual({ state: 'draft' });
    await settled(() => {
      toldOf(states.draft, states.approved);
    });
    server.cancelPurchaseOrder.mockResolvedValueOnce(saved);
    await press(ask.cancelConfirm);
    expect(sent('cancelPurchaseOrder')).toEqual({
      purchaseOrderId: 'order',
      reason: 'Bought elsewhere',
      seen: { state: 'approved' },
    });
  });
});

describe('a vendor', () => {
  const vendor = {
    id: 'v',
    name: 'Rajputana Cables',
    gstin: null,
    stateCode: null,
    pan: 'ABCDE1234F',
    address: { city: 'Jaipur' },
    paymentTermsDays: 30,
    leadTimeDays: null,
    kind: 'supplier',
    notes: null,
  } as unknown as VendorDto;
  const facts = Object.fromEntries(Object.entries(vendor).filter(([field]) => field !== 'id'));
  const people = en.procurement.peopleForm;
  const items = en.procurement.itemForm;

  it('is saved with what was typed, and with a colleague’s change in the other boxes', async () => {
    show(<VendorFormDialog {...opened} vendor={vendor} />);
    await settled(() => {
      expect(box('vendor-name')).not.toBeNull();
    });
    type('vendor-notes', 'Closed on Monday');
    server.updateVendor.mockResolvedValueOnce(
      refusal(['address', 'paymentTermsDays'], {
        ...facts,
        address: { line1: 'Plot 4', city: 'Jaipur' },
        paymentTermsDays: 45,
      }),
    );
    await press(en.procurement.vendorForm.submit);
    expect(sent('updateVendor').seen).toEqual(facts);
    await settled(() => {
      toldOf('Plot 4, Jaipur', '30', '45');
    });
    expect(box('vendor-line1')?.value).toBe('Plot 4');
    server.updateVendor.mockResolvedValueOnce(saved);
    await press(en.procurement.vendorForm.submit);
    expect(sent('updateVendor')).toMatchObject({
      address: { line1: 'Plot 4', city: 'Jaipur' },
      paymentTermsDays: 45,
      notes: 'Closed on Monday',
      seen: { paymentTermsDays: 45 },
    });
  });

  it('keeps the people a colleague added beside those written here', async () => {
    const anil = { name: 'Anil Mehta', role: null, phone: null, email: null };
    const chetan = { name: 'Chetan Jain', role: 'Sales', phone: null, email: null };
    show(
      <ContactsDialog
        {...opened}
        vendorId="v"
        vendorName="Rajputana Cables"
        contacts={[{ id: 'one', ...anil } as never]}
      />,
    );
    await settled(() => {
      expect(box('person-role-one')).not.toBeNull();
    });
    type('person-role-one', 'Owner');
    server.setVendorContacts.mockResolvedValueOnce(
      refusal(['contacts'], { contacts: [anil, chetan] }),
    );
    await press(people.submit);
    expect(sent('setVendorContacts').seen).toEqual({ contacts: [anil] });
    await settled(() => {
      toldOf('Chetan Jain, Sales');
    });
    server.setVendorContacts.mockResolvedValueOnce(saved);
    await press(people.submit);
    expect(sent('setVendorContacts')).toEqual({
      vendorId: 'v',
      contacts: [{ ...anil, role: 'Owner' }, chetan],
      seen: { contacts: [anil, chetan] },
    });
  });

  it('says from whom the first place is taken before it is, and again when that moved', async () => {
    const holder = (name: string) => ({ id: name.toLowerCase(), name });
    const blank = { supplies: false, vendorItemCode: null, isPreferred: false };
    server.getItemVendorFacts.mockResolvedValue({
      ok: true,
      data: { ...blank, preferredVendor: holder('Alpha') },
    });
    show(<ItemLinkDialog {...opened} vendorId="v" vendorName="Rajputana Cables" exclude={[]} />);
    await press('Find the cable');
    await settled(() => {
      expect(says()).toContain('Alpha is the first choice for it now.');
    });
    act(() => {
      document.querySelector<HTMLInputElement>('input[name="isPreferred"]')?.click();
    });
    server.setItemVendor.mockResolvedValueOnce(
      refusal(['preferredVendor'], { ...blank, preferredVendor: holder('Beta') }),
    );
    await press(items.submit);
    expect(sent('setItemVendor')).toMatchObject({
      isPreferred: true,
      seen: { ...blank, preferredVendor: holder('Alpha') },
    });
    await settled(() => {
      toldOf('Alpha', 'Beta');
    });
    expect(says()).toContain('Beta is the first choice for it now.');
    server.setItemVendor.mockResolvedValueOnce(saved);
    await press(items.submit);
    expect(sent('setItemVendor').seen).toEqual({ ...blank, preferredVendor: holder('Beta') });
  });

  it('takes no first place while nobody could read who has it', async () => {
    server.getItemVendorFacts.mockResolvedValueOnce({ ok: false, error: 'internal' });
    show(<ItemLinkDialog {...opened} vendorId="v" vendorName="Rajputana Cables" exclude={[]} />);
    await press('Find the cable');
    act(() => {
      document.querySelector<HTMLInputElement>('input[name="isPreferred"]')?.click();
    });
    server.getItemVendorFacts.mockResolvedValueOnce({
      ok: true,
      data: { supplies: false, vendorItemCode: null, isPreferred: false, preferredVendor: null },
    });
    await press(items.submit);
    expect(server.setItemVendor).not.toHaveBeenCalled();
    await settled(() => {
      expect(says()).toContain(items.firstNobody);
    });
    server.setItemVendor.mockResolvedValueOnce(saved);
    await press(items.submit);
    expect(sent('setItemVendor').seen).toMatchObject({ preferredVendor: null });
  });

  it('adds an item only a quote names, or takes one off, only as the page shows it', async () => {
    const task = { itemId: 'cable', itemName: 'Cable 6 sq mm' };
    show(
      <VendorTasks
        vendor={vendor}
        contacts={[]}
        items={[{ itemId: 'clamp', vendorItemCode: 'C-9', isPreferred: true } as never]}
        quoteCompanies={[]}
        uploadLimit={{ contentTypes: [], maxBytes: 0 }}
        openOrders={undefined as never}
      >
        <SuppliesPlace label="Supplies">
          <VendorMore
            label="More"
            items={[
              { id: 'add', label: 'Add it', task: { do: 'addToList', ...task } },
              {
                id: 'off',
                label: 'Take it off',
                task: { do: 'takeOff', itemId: 'clamp', itemName: 'Clamp' },
              },
            ]}
          />
        </SuppliesPlace>
      </VendorTasks>,
    );
    server.setItemVendor.mockResolvedValueOnce(
      refusal(['supplies', 'vendorItemCode'], {
        supplies: true,
        vendorItemCode: 'RC-1',
        isPreferred: false,
      }),
    );
    await press('Add it');
    expect(sent('setItemVendor')).toEqual({
      vendorId: 'v',
      itemId: 'cable',
      supplies: true,
      seen: { supplies: false, vendorItemCode: null, isPreferred: false },
    });
    await settled(() => {
      toldOf('Cable 6 sq mm', 'RC-1');
    });
    expect(server.refresh).toHaveBeenCalledTimes(1);
    server.setItemVendor.mockResolvedValueOnce(saved);
    await press('Take it off');
    expect(sent('setItemVendor')).toEqual({
      vendorId: 'v',
      itemId: 'clamp',
      supplies: false,
      seen: { supplies: true, vendorItemCode: 'C-9', isPreferred: true },
    });
    await settled(() => {
      expect(notice()).toBeNull();
    });
  });
});
