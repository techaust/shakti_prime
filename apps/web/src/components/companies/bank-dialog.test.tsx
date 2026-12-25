// @vitest-environment jsdom
import type { BankSeen, EntityBankDetailsDto, EntityDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { button, click, mount, settled, type, unmount } from '../../testing/mount';
import { BankDialog } from './bank-dialog';

const readCompanyBankDetails = vi.hoisted(() => vi.fn());
const updateEntity = vi.hoisted(() => vi.fn());
vi.mock('../../actions/org', () => ({ readCompanyBankDetails, updateEntity }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/settings/companies/3',
}));

const company = { id: 3, legalName: 'Agro Solar Hub' } as EntityDto;
const marks = (of: string): BankSeen => ({
  bankName: `bank-${of}`,
  accountNumber: `number-${of}`,
  ifsc: `ifsc-${of}`,
  branch: `branch-${of}`,
});
const FIRST = {
  bankName: 'State Bank of India',
  accountNumber: '301872645',
  ifsc: 'SBIN0011528',
  branch: 'Sitapura',
};
const NEWER = { ...FIRST, accountNumber: '501002138', ifsc: 'HDFC0001234', branch: 'Tonk road' };
const read = (bankDetails: EntityBankDetailsDto['bankDetails'], seen: BankSeen) => ({
  ok: true,
  data: { entityId: 3, bankDetails, seen },
});
const refused = {
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: ['accountNumber', 'ifsc', 'branch'],
    by: { kind: 'person', name: 'Ravi Sharma' },
    at: '2026-12-24T05:35:00.000Z',
    now: { ...marks('newer') },
  },
};

const box = (id: string) => {
  const input = document.getElementById(id);
  if (!(input instanceof HTMLInputElement)) throw new Error(`no box ${id}`);
  return input;
};
const text = () => document.body.textContent;
const onSaved = vi.fn();
const open = () =>
  mount(
    <BankDialog
      company={company}
      returnFocusTo={() => []}
      onSaved={onSaved}
      onClose={() => undefined}
    />,
  );
/** Corrects the branch and saves, and is refused for a newer account. */
async function refusal() {
  await open();
  await type(box('bank-branch'), 'Sitapura Industrial Area');
  await click(button('Save bank account'));
}

beforeEach(() => {
  readCompanyBankDetails.mockResolvedValueOnce(read(FIRST, marks('first')));
  updateEntity.mockResolvedValueOnce(refused);
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.resetAllMocks();
});

describe('a bank account with more than one box wrong (N3)', () => {
  it('marks each of them at the first try, with its own sentence', async () => {
    updateEntity.mockReset();
    updateEntity.mockResolvedValueOnce({
      ok: false,
      error: 'account_number_invalid',
      field: 'bankDetails.accountNumber',
      others: [{ error: 'ifsc_invalid', field: 'bankDetails.ifsc' }],
    });
    await open();
    await type(box('bank-account'), '12');
    await type(box('bank-ifsc'), 'SBIN');
    await click(button('Save bank account'));
    await vi.waitFor(() => {
      expect(box('bank-account').getAttribute('aria-invalid')).toBe('true');
    });
    expect(box('bank-ifsc').getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById('bank-ifsc-error')?.textContent).toContain('IFSC');
    expect(box('bank-branch').getAttribute('aria-invalid')).not.toBe('true');
    expect(document.activeElement?.id).toBe('bank-account');
  });
});

describe('a bank account that somebody changed while its form was open (H2)', () => {
  it('sends what the form showed with the change', async () => {
    await refusal();
    expect(updateEntity).toHaveBeenCalledWith(
      {
        entityId: 3,
        bankDetails: { ...FIRST, branch: 'Sitapura Industrial Area' },
        seen: marks('first'),
      },
      expect.any(String),
    );
  });

  it('says which parts changed, by whom and when, with no figure, and keeps what was typed', async () => {
    await refusal();
    const notice = document.querySelector('[role=group]');
    expect(notice?.textContent).toContain('Ravi Sharma');
    expect(notice?.textContent).toContain('Account number');
    expect(notice?.textContent).toContain('IFSC');
    expect(notice?.textContent).not.toMatch(/number-|501002138|301872645/);
    expect(box('bank-branch').value).toBe('Sitapura Industrial Area');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('opened again, takes the newer account, keeps the typed branch and says what it is now', async () => {
    await refusal();
    readCompanyBankDetails.mockResolvedValueOnce(read(NEWER, marks('newer')));
    await click(button('Open this page again'));
    expect(box('bank-account').value).toBe(NEWER.accountNumber);
    expect(box('bank-ifsc').value).toBe(NEWER.ifsc);
    expect(box('bank-branch').value).toBe('Sitapura Industrial Area');
    expect(text()).toContain('Saved now: Tonk road');
    expect(text()).not.toContain('Ravi Sharma');
    // The first box that changed has the focus, not the button that went.
    expect(document.activeElement).toBe(box('bank-account'));

    updateEntity.mockResolvedValueOnce({ ok: true, data: company });
    await click(button('Save bank account'));
    expect(updateEntity).toHaveBeenLastCalledWith(
      {
        entityId: 3,
        bankDetails: { ...NEWER, branch: 'Sitapura Industrial Area' },
        seen: marks('newer'),
      },
      expect.any(String),
    );
    expect(onSaved).toHaveBeenCalled();
  });

  it('still says what is recorded when it is read a third time', async () => {
    await refusal();
    readCompanyBankDetails.mockResolvedValueOnce(read(NEWER, marks('newer')));
    await click(button('Open this page again'));
    updateEntity.mockResolvedValueOnce({
      ...refused,
      asRead: { ...refused.asRead, changed: ['bankName'] },
    });
    await click(button('Save bank account'));
    const third = { ...NEWER, bankName: 'HDFC Bank' };
    readCompanyBankDetails.mockResolvedValueOnce(read(third, marks('third')));
    await click(button('Open this page again'));
    expect(box('bank-name').value).toBe('HDFC Bank');
    expect(box('bank-branch').value).toBe('Sitapura Industrial Area');
    expect(text()).toContain('Saved now: Tonk road');
  });

  it('puts the newer value in a box that was typed in and put back as it was', async () => {
    await open();
    await type(box('bank-account'), '999');
    await type(box('bank-account'), FIRST.accountNumber);
    await type(box('bank-branch'), 'Bassi');
    await click(button('Save bank account'));
    readCompanyBankDetails.mockResolvedValueOnce(read(NEWER, marks('newer')));
    await click(button('Open this page again'));
    expect(box('bank-account').value).toBe(NEWER.accountNumber);
  });

  it('says that it could not be opened again, and still keeps what was typed', async () => {
    await refusal();
    readCompanyBankDetails.mockResolvedValueOnce({ ok: false, error: 'integration_unavailable' });
    await click(button('Open this page again'));
    expect(document.querySelector('[role=alert]')).not.toBeNull();
    expect(box('bank-branch').value).toBe('Sitapura Industrial Area');
    expect(text()).toContain('Ravi Sharma');
  });
});
