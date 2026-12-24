// @vitest-environment jsdom
import type { MoneyChangeDto } from '@shakti/contracts';
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import type { ErrorKey } from '../../i18n/error-words';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { MarkRemoved } from '../tally/mark-removed';
import { TurnDownClaim } from './claim-questions';
import { ListPlace } from './list-place';
import { DownloadToPay, PayMonth } from './month-payments';
import { MatchRecord } from './tally-record-questions';

// Every act on money is sent what the page showed, and when that is no longer so the question says
// what changed, in the server's own figures, and cannot send the old ones again.

const finance = vi.hoisted(() => ({
  reimburseExpenses: vi.fn(),
  exportExpensesToPay: vi.fn(),
  exportExpenseReimbursement: vi.fn(),
  rejectExpenseClaim: vi.fn(),
  managerApproveExpenseClaim: vi.fn(),
  accountsApproveExpenseClaim: vi.fn(),
}));
const matching = vi.hoisted(() => ({ linkVoucher: vi.fn(), unlinkVoucher: vi.fn() }));
const tally = vi.hoisted(() => ({ confirmTallySnapshot: vi.fn(), listHeldTallyVouchers: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const saveCsv = vi.hoisted(() => vi.fn());
vi.mock('../../actions/expense-approval', () => finance);
vi.mock('../../actions/reconciliation', () => matching);
vi.mock('../../actions/tally', () => tally);
vi.mock('./save-csv', () => ({ saveCsv }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const words = en.moneyChanged;
const id = '01990000-0000-7000-8000-000000000001';
const preview = {
  entityId: 1,
  month: '2026-11',
  claimCount: 3,
  total: '4380.00',
  fingerprint: 'abcdefghijkl',
};
const shown = { fingerprint: 'abcdefghijkl', claimCount: 3, total: '4380.00' };
const asked = () => document.querySelector<HTMLElement>('[role="alertdialog"], [role="dialog"]');

let held: ReturnType<typeof heldAction<ActionResult<unknown>>>;
beforeEach(() => {
  vi.clearAllMocks();
  held = heldAction();
  for (const action of [
    finance.reimburseExpenses,
    finance.exportExpensesToPay,
    finance.rejectExpenseClaim,
    matching.linkVoucher,
    tally.confirmTallySnapshot,
  ]) {
    action.mockImplementation(held.action);
  }
});
afterEach(unmount);

/** Opens the question, agrees, has it refused, and reads what it says then. */
async function refused(
  question: ReactNode,
  [open, agree]: [string, string],
  error: ErrorKey,
  changed?: MoneyChangeDto,
): Promise<string> {
  await mount(<ListPlace label="Here">{question}</ListPlace>);
  await click(button(open));
  await settled();
  await click(button(agree, asked() ?? document));
  await held.answer(0, { ok: false, error, ...(changed === undefined ? {} : { changed }) });
  await settled();
  return asked()?.textContent ?? '';
}

/** The one act left reads the page again, and nothing was sent a second time. */
async function onlySees(): Promise<void> {
  await click(button(words.see, asked() ?? document));
  await settled();
  expect(asked()).toBeNull();
  expect(held.action).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
}

describe('paying a month', () => {
  const pay = <PayMonth preview={preview} month="November 2026" />;

  it('is sent the claims, the number and the sum shown, and says the sum paid', async () => {
    await mount(pay);
    await click(button('Pay ₹4,380.00'));
    await settled();
    await click(button(en.finance.expenses.pay.confirmButton, asked() ?? document));
    expect(held.action.mock.calls[0]?.[0]).toEqual({ entityId: 1, month: '2026-11', shown });
    await held.answer(0, { ok: true, data: { total: '4380.00' } });
    await settled();
    expect(asked()).toBeNull();
  });

  it('says who paid what meanwhile, and does not offer to pay again', async () => {
    const said = await refused(
      pay,
      ['Pay ₹4,380.00', en.finance.expenses.pay.confirmButton],
      'expense_month_changed',
      { what: 'claims_paid', claims: 1, total: '5000.50', by: 'Lata Soni' },
    );
    expect(said).toContain(words.title);
    expect(said).toContain('1 claim of ₹5,000.50 was paid by Lata Soni. Nothing was paid now.');
    expect(said).not.toContain(en.finance.expenses.pay.confirmButton);
    await onlySees();
  });

  it('says only that the claims changed when no payment took them', async () => {
    const said = await refused(
      pay,
      ['Pay ₹4,380.00', en.finance.expenses.pay.confirmButton],
      'expense_month_changed',
    );
    expect(said).toContain(en.errors.expense_month_changed);
    await onlySees();
  });
});

describe('the list to pay from', () => {
  it('is of the claims shown, with their mark in its name', async () => {
    await mount(<DownloadToPay preview={preview} />);
    await click(button(en.finance.expenses.payments.downloadToPay));
    expect(held.action.mock.calls[0]?.[0]).toEqual({ entityId: 1, month: '2026-11', shown });
    await held.answer(0, { ok: true, data: { ...preview, rows: [] } });
    expect(saveCsv).toHaveBeenCalledWith(
      'expense-claims-to-pay-2026-11-abcdefghijkl.csv',
      expect.anything(),
    );
  });

  it('is not saved when the claims changed, and the page is read again', async () => {
    await mount(<DownloadToPay preview={preview} />);
    await click(button(en.finance.expenses.payments.downloadToPay));
    await held.answer(0, { ok: false, error: 'expense_month_changed' });
    expect(saveCsv).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('matching a record', () => {
  const match = (
    <MatchRecord
      input={{
        entityId: 1,
        voucherId: id,
        refType: 'sales_order',
        refId: id,
        shown: { version: 7, amount: '36000.00', owed: '36500.00' },
      }}
      open="Match"
      label="Match Receipt RCT-1"
      words={{ title: 'Match it?', detail: 'What follows.', confirm: 'Yes', done: 'Matched' }}
    />
  );
  it.each([
    [
      'reconciliation_record_changed',
      { what: 'record', amount: '40000.00' },
      'This record is now ₹40,000.00 in Tally. Nothing was matched.',
    ],
    [
      'reconciliation_order_changed',
      { what: 'order', owed: '500.00' },
      'This order now owes ₹500.00. Nothing was matched.',
    ],
    [
      'reconciliation_order_changed',
      { what: 'order', owed: '0.00' },
      'Nothing is owed on this order any more. Nothing was matched.',
    ],
  ] as const)('says %s with %o', async (error, changed, sentence) => {
    const said = await refused(match, ['Match', 'Yes'], error, changed);
    expect(said).toContain(sentence);
    expect(said).not.toContain('What follows.');
    await onlySees();
  });
});

describe('turning a claim down', () => {
  const turnDown = (
    <TurnDownClaim
      claim={{ id, entityId: 1, person: 'Harish', total: '1640.00' }}
      step="submitted"
    />
  );
  it.each([
    [
      { what: 'claim', state: 'manager_approved', by: 'Lata Soni' },
      'This claim was approved by Lata Soni, as its manager. Nothing was changed now.',
    ],
    [
      { what: 'claim', state: 'rejected', by: null },
      'This claim was turned down by a colleague. Nothing was changed now.',
    ],
    [
      { what: 'claim', state: 'reimbursed', by: null },
      'This claim is already paid. Nothing was changed now.',
    ],
  ] as const)('says how it stands now: %o', async (changed, sentence) => {
    const box = en.finance.expenses.turnDown;
    await mount(<ListPlace label="Here">{turnDown}</ListPlace>);
    await click(button(box.open));
    await settled();
    const reason = asked()?.querySelector('textarea');
    if (!reason) throw new Error('no reason asked for');
    await act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        reason,
        'Not clear',
      );
      reason.dispatchEvent(new Event('input', { bubbles: true }));
      return Promise.resolve();
    });
    await click(button(box.confirmButton, asked() ?? document));
    expect(held.action.mock.calls[0]?.[0]).toMatchObject({ step: 'submitted' });
    await held.answer(0, { ok: false, error: 'expense_claim_moved', changed });
    await settled();
    expect(asked()?.textContent).toContain(sentence);
    expect(asked()?.querySelector('textarea')).toBeNull();
    await onlySees();
  });
});

describe('marking a daily check’s records removed', () => {
  it('is sent the counts the question gives, and says the new ones when they moved', async () => {
    tally.listHeldTallyVouchers.mockResolvedValue({
      ok: true,
      data: { items: [], nextCursor: null, recordsMarked: 4, paymentsUndone: 1 },
    });
    await mount(
      <ListPlace label="Here">
        <MarkRemoved
          check={{ entityId: 1, snapshotId: id, tallyCompany: 'Books A' }}
          count={4}
          back="/tally-checks"
        />
      </ListPlace>,
    );
    await click(button('Mark 4 as removed'));
    await settled();
    await click(button(en.tallyChecks.confirmDialog.submit, asked() ?? document));
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      snapshotId: id,
      shown: { recordsMarked: 4, paymentsUndone: 1 },
    });
    await held.answer(0, {
      ok: false,
      error: 'tally_snapshot_changed',
      changed: { what: 'check', records: 3, payments: 2 },
    });
    await settled();
    expect(asked()?.textContent).toContain(
      'It would now mark 3 records as removed. 2 payments would come off their orders. Nothing was marked.',
    );
    await onlySees();
  });
});
