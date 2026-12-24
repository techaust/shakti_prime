import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
      vendorItemCode: null,
    },
  ],
} as unknown as VendorSheet;
const quotes = [
  {
    itemId: 'cable',
    entityId: 1,
    rate: '68.0000',
    validUntil: '2027-01-31',
    status: 'live',
  },
];

function render(props: Partial<ComponentProps<typeof OrderForm>>): string {
  return renderToStaticMarkup(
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
}

/** The words of the option chosen among the hubs. */
function chosenHub(html: string): string | undefined {
  const select = /<select[^>]*name="hubId"[^>]*>(.*?)<\/select>/.exec(html)?.[1] ?? '';
  return /<option[^>]*selected=""[^>]*>([^<]*)</.exec(select)?.[1];
}

const draft = (hubId: string) => ({
  draft: { id: 'order', hubId, expectedAt: null, notes: null, lines: [] },
});

describe('OrderForm', () => {
  it('chooses no hub for the person when there is more than one', () => {
    expect(chosenHub(render({}))).toBe(words.chooseHub);
  });

  it('takes the only hub there is, and keeps a draft’s own', () => {
    expect(chosenHub(render({ hubs: [north] }))).toBe('North godown');
    expect(chosenHub(render(draft('south')))).toBe('South godown');
  });

  it('asks for the hub again when the draft’s own is no longer in use', () => {
    expect(chosenHub(render(draft('gone')))).toBe(words.chooseHub);
    expect(chosenHub(render({ hubs: [north], ...draft('gone') }))).toBe(words.chooseHub);
  });

  it('asks which company when there are several, and not when there is one', () => {
    const companies = [
      { id: 1, name: 'Company one', canRate: true },
      { id: 2, name: 'Company two', canRate: true },
    ];
    const chosen = (html: string) => /<input[^>]*checked=""[^>]*>/.exec(html)?.[0];
    expect(chosen(render({ companies, entityId: undefined }))).toBeUndefined();
    expect(chosen(render({ companies, entityId: 2 }))).toContain('value="2"');
    expect(render({})).not.toContain(words.company);
  });

  it('starts with the vendor and the item it is given, with no quantity filled in', () => {
    const html = render({ sheet, itemId: 'cable' });
    expect(html).toContain('value="Rajputana Cables"');
    expect(html).toContain('Cable 6 sq mm');
    expect(/<input[^>]*id="line-qty-cable"[^>]*>/.exec(html)?.[0]).toContain('value=""');
    expect(render({ sheet, itemId: 'other' })).not.toContain('line-qty');
  });

  it('puts the vendor’s quote by the rate for whoever reads rates, and says nothing to others', () => {
    const quoted = render({ sheet: { ...sheet, quotes } as VendorSheet, itemId: 'cable' });
    expect(quoted.replaceAll(/<[^>]*>/g, '')).toContain(
      'The quote is ₹68.00, valid until 31-01-2027.',
    );
    expect(/<input[^>]*id="line-rate-cable"[^>]*>/.exec(quoted)?.[0]).toContain('value="68"');
    const none = render({ sheet, itemId: 'cable', canRate: false });
    expect(none).not.toMatch(/rate|quote|amount/i);
  });
});
