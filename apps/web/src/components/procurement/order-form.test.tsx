import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { OrderForm } from './order-form';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('../../actions/procurement', () => ({ getVendor: vi.fn() }));
vi.mock('../../actions/purchase-orders', () => ({
  createPurchaseOrder: vi.fn(),
  updatePurchaseOrder: vi.fn(),
}));

const north = { id: 'north', name: 'North godown' };
const south = { id: 'south', name: 'South godown' };

function render(props: Partial<ComponentProps<typeof OrderForm>>): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <OrderForm entityId={1} vendors={[]} hubs={[north, south]} canRate {...props} />
    </NextIntlClientProvider>,
  );
}

/** The words of the option chosen in the select named `name`. */
function chosen(html: string, name: string): string | undefined {
  const select = new RegExp(`<select[^>]*name="${name}"[^>]*>(.*?)</select>`).exec(html)?.[1] ?? '';
  return /<option[^>]*selected=""[^>]*>([^<]*)</.exec(select)?.[1];
}

const draft = (hubId: string) => ({
  orderId: 'order',
  initial: { vendorId: 'v', hubId, expectedAt: null, notes: null, lines: [] },
});

describe('OrderForm', () => {
  it('chooses no hub for the person when there is more than one', () => {
    expect(chosen(render({}), 'hubId')).toBe(en.procurement.orderForm.chooseHub);
  });

  it('takes the only hub there is, and keeps a draft’s own', () => {
    expect(chosen(render({ hubs: [north] }), 'hubId')).toBe('North godown');
    expect(chosen(render(draft('south')), 'hubId')).toBe('South godown');
  });

  it('asks for the hub again when the draft’s own is no longer in use', () => {
    expect(chosen(render(draft('gone')), 'hubId')).toBe(en.procurement.orderForm.chooseHub);
    expect(chosen(render({ hubs: [north], ...draft('gone') }), 'hubId')).toBe(
      en.procurement.orderForm.chooseHub,
    );
  });

  it('asks which company when the top bar shows several, and not when it shows one', () => {
    const companies = [
      { id: 1, name: 'Company one', canRate: true },
      { id: 2, name: 'Company two', canRate: true },
    ];
    const several = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <OrderForm companies={companies} vendors={[]} hubs={[north]} canRate={false} />
      </NextIntlClientProvider>,
    );
    expect(chosen(several, 'entityId')).toBe(en.procurement.orderForm.chooseCompany);
    expect(chosen(render({ companies, entityId: 2 }), 'entityId')).toBe('Company two');
    expect(render({})).not.toContain('name="entityId"');
  });
});
