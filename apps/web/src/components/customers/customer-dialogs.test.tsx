// @vitest-environment jsdom
import type { Account360Dto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button, click, field, mount, settled, type, unmount } from '../../testing/mount';
import { CustomerDialog } from './customer-dialogs';

// A customer whose GSTIN was mistyped long ago can still be renamed: the form sends the GSTIN only
// when it was changed (docs/runs/phase7/vs-settings.md, N4).

const updateAccount = vi.hoisted(() => vi.fn());
vi.mock('../../actions/crm', () => ({ updateAccount }));
vi.mock('../../actions/quotes', () => ({}));

const id = '01990000-0000-7000-8000-000000000002';
const show = (gstin: string | null) =>
  mount(
    <CustomerDialog
      dialog={{ kind: 'account' }}
      view={
        {
          entityId: 1,
          canChangeDealer: false,
          account: { id, name: 'Meena Farm', type: 'farm', gstin, billingStateCode: '08' },
        } as unknown as Account360Dto
      }
      proofLimit={undefined}
      returnFocusTo={() => []}
      onDone={() => undefined}
      onCancel={() => undefined}
    />,
  );
const save = async () => {
  await click(button('Save'));
  await settled();
  // As it is sent: what is undefined is not there.
  return JSON.parse(JSON.stringify(updateAccount.mock.calls.at(-1)?.[0])) as unknown;
};

afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('a customer’s form', () => {
  it('leaves out a GSTIN nobody changed, so that a new name is saved beside an older mistyped one', async () => {
    updateAccount.mockResolvedValue({ ok: true, data: {} });
    await show('08ABCDE1243F1Z0');
    await type(field('account-name'), 'Meena Farm and Dairy');
    expect(await save()).toEqual({
      entityId: 1,
      accountId: id,
      name: 'Meena Farm and Dairy',
      type: 'farm',
      billingStateCode: '08',
    });
  });

  it('sends one that was changed, and says at its box what the save finds wrong with it', async () => {
    updateAccount.mockResolvedValue({ ok: false, error: 'gstin_invalid', field: 'gstin' });
    await show('08ABCDE1243F1Z0');
    await type(field('account-gstin'), '08ABCDE1324F1Z0');
    expect(await save()).toMatchObject({ gstin: '08ABCDE1324F1Z0' });
    await vi.waitFor(() => {
      expect(field('account-gstin').getAttribute('aria-invalid')).toBe('true');
    });
  });

  it('sends one that was emptied as none', async () => {
    updateAccount.mockResolvedValue({ ok: true, data: {} });
    await show('08ABCDE1243F1Z0');
    await type(field('account-gstin'), '');
    expect(await save()).toMatchObject({ gstin: null });
  });
});
