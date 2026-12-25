// @vitest-environment jsdom
import type { ItemVendorDto, VendorDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  button,
  choose,
  click,
  field,
  mount,
  select,
  settled,
  type,
  unmount,
} from '../../testing/mount';
import { QuoteFormDialog } from './quote-form';

// A rate and a smallest order are for the pack the item is bought in, as the form says beside their
// boxes. When the catalogue has another pack by now, the form says so and both are written again.

const actions = vi.hoisted(() => ({ recordVendorQuote: vi.fn(), getItem: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('../../actions/procurement', () => ({ recordVendorQuote: actions.recordVendorQuote }));
vi.mock('../../actions/catalogue', () => ({ getItem: actions.getItem }));
vi.mock('../files/send-file', () => ({ sendFile: vi.fn() }));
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

const words = en.procurement.quoteForm;
const vendor = { id: 'v', name: 'Rajputana Cables', leadTimeDays: 7 } as VendorDto;
const item = (itemId: string, itemName: string) =>
  ({ itemId, itemName, unit: 'nos', unitFactor: '1.000' }) as ItemVendorDto;
const refusal = {
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: ['unit', 'factor'],
    by: { kind: 'person', name: 'Bina Rao' },
    at: '2026-12-24T05:00:00.000Z',
    now: { unit: 'set', factor: '6.000' },
  },
};

const show = (items: ItemVendorDto[]) =>
  mount(
    <QuoteFormDialog
      vendor={vendor}
      items={items}
      itemId={items[0]?.itemId}
      companies={[{ entityId: 1, name: 'Shakti Supreme' }]}
      uploadLimit={{ contentTypes: ['application/pdf'], maxBytes: 1_000_000 }}
      returnFocusTo={() => []}
      onClose={() => undefined}
      onDone={() => undefined}
    />,
  );
const write = async (rate: string) => {
  await type(field('quote-rate'), rate);
  await type(field('quote-moq'), '10');
};
const dates = async () => {
  await type(field('quote-valid-from'), '01-12-2026');
  await type(field('quote-valid-until'), '31-01-2027');
};
const save = async () => {
  await click(button(words.submit));
  await settled();
};
const sent = () => actions.recordVendorQuote.mock.calls.at(-1)?.[0] as Record<string, unknown>;

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('a vendor’s quote', () => {
  it('is saved for the pack its boxes name, and told when that is another by now', async () => {
    actions.recordVendorQuote.mockResolvedValue(refusal);
    await show([item('pump', 'Pump 5 HP'), item('panel', 'Panel')]);
    await write('900.50');
    await dates();
    await save();
    expect(sent()).toMatchObject({
      itemId: 'pump',
      rate: '900.50',
      moq: '10',
      seen: { unit: 'nos', factor: '1.000' },
    });
    const says = document.body.textContent;
    for (const word of ['Bina Rao', words.pack, 'pieces', 'sets', words.packHolds]) {
      expect(says).toContain(word);
    }
    // The rate of one is not the rate of six: nothing of it goes out again.
    expect([field('quote-rate').value, field('quote-moq').value]).toEqual(['', '']);
    await save();
    expect(actions.recordVendorQuote).toHaveBeenCalledOnce();

    actions.recordVendorQuote.mockResolvedValue({ ok: true, data: { itemName: 'Pump 5 HP' } });
    await write('5400');
    await save();
    expect(sent()).toMatchObject({ rate: '5400', seen: { unit: 'set', factor: '6.000' } });
  });

  it('sends nothing it was told of one item for another', async () => {
    actions.recordVendorQuote.mockResolvedValueOnce(refusal);
    await show([item('pump', 'Pump 5 HP'), item('panel', 'Panel')]);
    await write('900.50');
    await dates();
    await save();
    await choose(select('quote-item'), 'panel');
    await write('8000');
    actions.recordVendorQuote.mockResolvedValue({ ok: true, data: { itemName: 'Panel' } });
    await save();
    expect(sent()).toMatchObject({ itemId: 'panel', seen: { unit: 'nos', factor: '1.000' } });
  });

  it('reads the pack of an item found by the search, and saves no rate without it', async () => {
    actions.getItem.mockResolvedValueOnce({ ok: false, error: 'internal' });
    await show([]);
    await click(button('Find the cable'));
    await settled();
    await write('4100');
    await dates();
    actions.getItem.mockResolvedValueOnce({
      ok: true,
      data: { unit: 'metre', purchaseUnit: 'set', purchaseUnitFactor: '90.000' },
    });
    await save();
    expect(actions.recordVendorQuote).not.toHaveBeenCalled();
    // The unit stands beside what was typed, which is not taken away.
    expect(document.body.textContent).toContain('per set');
    expect([field('quote-rate').value, field('quote-moq').value]).toEqual(['4100', '10']);
    actions.recordVendorQuote.mockResolvedValue({ ok: true, data: { itemName: 'Cable' } });
    await save();
    expect(sent()).toMatchObject({
      itemId: 'cable',
      rate: '4100',
      seen: { unit: 'set', factor: '90.000' },
    });
  });
});
