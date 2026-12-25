// @vitest-environment jsdom
import type { VendorDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, field, mount, settled, type, unmount } from '../../testing/mount';
import { VendorFormDialog } from './vendor-form';

// A supplier whose GSTIN was mistyped long ago can still be renamed: the form sends the GSTIN only
// when it was changed (docs/runs/phase7/vs-settings.md, N4).

const actions = vi.hoisted(() => ({
  createVendor: vi.fn(),
  findVendorsNamed: vi.fn(),
  updateVendor: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('../../actions/procurement', () => actions);

const id = '01990000-0000-7000-8000-000000000001';
const vendor: VendorDto = {
  id,
  name: 'Meena Pipes',
  gstin: '08ABCDE1243F1Z0',
  stateCode: '08',
  pan: 'ABCDE1243F',
  address: {},
  paymentTermsDays: null,
  leadTimeDays: null,
  kind: 'supplier',
  isActive: true,
  notes: null,
  updatedAt: '2026-12-01T05:30:00.000Z',
};
const show = (of: VendorDto = vendor) =>
  mount(
    <VendorFormDialog
      vendor={of}
      returnFocusTo={() => []}
      onClose={() => undefined}
      onDone={() => undefined}
    />,
  );
const save = async () => {
  await click(button('Save vendor'));
  await settled();
  return actions.updateVendor.mock.calls.at(-1)?.[0] as Record<string, unknown>;
};

afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('a supplier’s form', () => {
  it('leaves out a GSTIN nobody changed, with the PAN it holds, so that a new name is saved', async () => {
    actions.updateVendor.mockResolvedValue({ ok: true, data: vendor });
    await show();
    await type(field('vendor-name'), 'Meena Pipes and Fittings');
    const sent = await save();
    expect(sent).toMatchObject({ vendorId: id, name: 'Meena Pipes and Fittings' });
    expect(sent).not.toHaveProperty('gstin');
    expect(sent).not.toHaveProperty('pan');
  });

  it('sends one that was changed, and says at its box what the save finds wrong with it', async () => {
    actions.updateVendor.mockResolvedValue({ ok: false, error: 'gstin_invalid', field: 'gstin' });
    await show();
    await type(field('vendor-gstin'), '08ABCDE1324F1Z0');
    expect(await save()).toMatchObject({ gstin: '08ABCDE1324F1Z0', pan: null });
    await vi.waitFor(() => {
      expect(field('vendor-gstin').getAttribute('aria-invalid')).toBe('true');
    });
    expect(document.getElementById('vendor-gstin-error')?.textContent).toContain('GSTIN');
  });

  it('sends one that was emptied as none, with the PAN typed in its place', async () => {
    actions.updateVendor.mockResolvedValue({ ok: true, data: vendor });
    await show();
    await type(field('vendor-gstin'), '');
    await type(field('vendor-pan'), 'ABCDE1234F');
    expect(await save()).toMatchObject({ gstin: null, pan: 'ABCDE1234F' });
  });

  it('sends the first GSTIN again when it is typed back over a colleague’s, and leaves theirs out when it stays', async () => {
    const theirs = '08AAACR5055K1Z7';
    const now = { ...vendor, gstin: theirs, pan: 'AAACR5055K' };
    actions.updateVendor.mockResolvedValue({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['gstin'],
        by: { kind: 'person', name: 'Bina Rao' },
        at: vendor.updatedAt,
        now,
      },
    });
    await show();
    await type(field('vendor-name'), 'Meena Pipes and Fittings');
    await save();
    expect(field('vendor-gstin').value).toBe(theirs);
    expect(await save()).not.toHaveProperty('gstin');
    await type(field('vendor-gstin'), vendor.gstin ?? '');
    expect(await save()).toMatchObject({ gstin: vendor.gstin, seen: { gstin: theirs } });
  });

  it('drops no PAN typed here beside a GSTIN a colleague gave: it asks first', async () => {
    const theirs = '08AAACR5055K1Z7';
    const now = { ...vendor, gstin: theirs, pan: 'AAACR5055K' };
    const none = { ...vendor, gstin: null, pan: null };
    actions.updateVendor.mockResolvedValue({
      ok: false,
      error: 'changed_since_read',
      asRead: { changed: ['gstin'], by: null, at: null, now },
    });
    await show(none);
    await type(field('vendor-pan'), 'ABCDE1234F');
    await save();
    expect(field('vendor-gstin').value).toBe(theirs);
    expect(field('vendor-pan').value).toBe('ABCDE1234F');
    await save();
    expect(actions.updateVendor).toHaveBeenCalledTimes(1);
    expect(document.getElementById('vendor-pan-error')?.textContent).toBe(
      en.procurement.vendorForm.panOther,
    );
    // Cleared, or the one inside the GSTIN, it is no other PAN.
    await type(field('vendor-pan'), 'aaacr5055k');
    expect(await save()).toMatchObject({ vendorId: id });
    expect(actions.updateVendor).toHaveBeenCalledTimes(2);
  });

  it('sends the PAN of a supplier without a GSTIN as it stands', async () => {
    actions.updateVendor.mockResolvedValue({ ok: true, data: vendor });
    await show({ ...vendor, gstin: null, pan: 'ABCDE1234F' });
    await type(field('vendor-name'), 'Meena Pipes and Fittings');
    expect(await save()).toMatchObject({ gstin: null, pan: 'ABCDE1234F' });
  });
});
