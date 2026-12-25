import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { text } from 'node:stream/consumers';
import { prerenderToNodeStream } from 'react-dom/static';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { OrderForm, type VendorSheet } from './order-form';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../actions/procurement', () => ({ getVendor: vi.fn(), listVendors: vi.fn() }));
vi.mock('../../actions/purchase-orders', () => ({
  createPurchaseOrder: vi.fn(),
  updatePurchaseOrder: vi.fn(),
}));

const words = en.procurement.orderForm;
const north = { id: 'north', name: 'North godown' };
const south = { id: 'south', name: 'South godown' };
const sheet = {
  vendor: { id: 'v', name: 'Rajputana Cables', isActive: true },
  contacts: [],
  items: [
    {
      itemId: 'cable',
      itemName: 'Cable 6 sq mm',
      sku: 'CAB-006',
      unit: 'metre',
      unitFactor: '1.000',
      vendorItemCode: null,
    },
  ],
} as unknown as VendorSheet;
const quotes = [
  {
    id: 'quote',
    itemId: 'cable',
    entityId: 1,
    unit: 'metre',
    unitFactor: '1.000',
    rate: '68.0000',
    validUntil: '2027-01-31',
    status: 'live',
  },
];

/** The form as the server sends it, with the parts whose code comes on its own. */
async function render(props: Partial<ComponentProps<typeof OrderForm>>): Promise<string> {
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <OrderForm
        title={words.createTitle}
        back={{ href: '/procurement/orders', label: 'Purchase orders' }}
        entityId={1}
        hubs={[north, south]}
        canRate
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return text(prelude);
}

/** The words of the option chosen among the hubs. */
function chosenHub(html: string): string | undefined {
  const select = /<select[^>]*name="hubId"[^>]*>(.*?)<\/select>/.exec(html)?.[1] ?? '';
  return /<option[^>]*selected=""[^>]*>([^<]*)</.exec(select)?.[1];
}

const draft = (hubId: string) => ({
  draft: {
    id: 'order',
    vendor: { id: 'v', name: 'Rajputana Cables' },
    hubId,
    hubName: 'South godown',
    seen: { deliverToWarehouseId: hubId, expectedAt: null, notes: null, lines: [] },
    expectedAt: null,
    notes: null,
    lines: [],
  },
});

describe('OrderForm', () => {
  it('chooses no hub for the person when there is more than one', async () => {
    expect(chosenHub(await render({}))).toBe(words.chooseHub);
  });

  it('takes the only hub there is, and keeps a draft’s own', async () => {
    expect(chosenHub(await render({ hubs: [north] }))).toBe('North godown');
    expect(chosenHub(await render(draft('south')))).toBe('South godown');
  });

  it('asks for the hub again when the draft’s own is no longer in use', async () => {
    expect(chosenHub(await render(draft('gone')))).toBe(words.chooseHub);
    expect(chosenHub(await render({ hubs: [north], ...draft('gone') }))).toBe(words.chooseHub);
  });

  it('asks which company when there are several, and not when there is one', async () => {
    const companies = [
      { id: 1, name: 'Company one', canRate: true },
      { id: 2, name: 'Company two', canRate: true },
    ];
    const chosen = (html: string) => /<input[^>]*checked=""[^>]*>/.exec(html)?.[0];
    expect(chosen(await render({ companies, entityId: undefined }))).toBeUndefined();
    expect(chosen(await render({ companies, entityId: 2 }))).toContain('value="2"');
    expect(await render({})).not.toContain(words.company);
  });

  it('starts with the vendor and the item it is given, with no quantity filled in', async () => {
    const html = await render({ sheet, itemId: 'cable' });
    expect(html).toContain('value="Rajputana Cables"');
    expect(html).toContain('Cable 6 sq mm');
    expect(/<input[^>]*id="line-qty-cable"[^>]*>/.exec(html)?.[0]).toContain('value=""');
    expect(await render({ sheet, itemId: 'other' })).not.toContain('line-qty');
  });

  it('says the vendor’s quote to whoever reads rates and leaves their box empty, and says nothing to others', async () => {
    const quoted = await render({ sheet: { ...sheet, quotes } as VendorSheet, itemId: 'cable' });
    expect(quoted.replaceAll(/<[^>]*>/g, '')).toContain(
      'The vendor quotes ₹68.00, valid until 31-01-2027.',
    );
    expect(/<input[^>]*id="line-rate-cable"[^>]*>/.exec(quoted)?.[0]).toContain('value=""');
    expect(quoted).toContain('aria-label="Take the quote for Cable 6 sq mm"');
    const none = await render({ sheet, itemId: 'cable', canRate: false });
    expect(none).toContain('Cable 6 sq mm');
    expect(none).not.toMatch(/rate|quote|amount/i);
  });

  it('says a quote of three or four decimals to the paisa, as Stock does', async () => {
    const rated = (rate: string) =>
      render({
        sheet: { ...sheet, quotes: quotes.map((q) => ({ ...q, rate })) } as VendorSheet,
        itemId: 'cable',
      });
    const words = async (rate: string) => (await rated(rate)).replaceAll(/<[^>]*>/g, '');
    expect(await words('41.3456')).toContain('The vendor quotes ₹41.35, valid until');
    expect(await words('0.4250')).toContain('The vendor quotes ₹0.43, valid until');
  });

  it('keeps a draft’s lines and vendor when what the vendor supplies could not be read', async () => {
    const line = {
      itemId: 'cable',
      name: 'Cable 6 sq mm',
      sku: 'CAB-006',
      unit: 'metre',
      factor: '1.000',
    } as const;
    const saved = draft('south').draft;
    const html = await render({ draft: { ...saved, lines: [{ ...line, qty: '40' }] } });
    expect(html).toContain('Cable 6 sq mm');
    expect(html).toContain(words.tryAgain);
    expect(html).not.toContain(words.vendorFirst);
    expect(html).not.toContain(words.readingItems);
  });
});
