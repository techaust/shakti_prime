// @vitest-environment jsdom
import type { MoneyChangeDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import type { ErrorKey } from '../../i18n/types';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { MarkRemoved } from '../tally/mark-removed';
import { TurnDownClaim } from './claim-questions';
import { ListPlace } from './list-place';
import { DownloadToPay, PayMonth } from './month-payments';
import { MatchRecord, UndoMatch } from './tally-record-questions';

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
const tally = vi.hoisted(() => ({ confirmTallySnapshot: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const saveCsv = vi.hoisted(() => vi.fn());
vi.mock('../../actions/expense-approval', () => finance);
vi.mock('../../actions/reconciliation', () => matching);
vi.mock('../../actions/tally', () => tally);
vi.mock('./save-csv', () => ({ saveCsv }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
// The menu's own keys and focus are the kit's tests; here its item is a button.
vi.mock('@shakti/ui/more-menu', () => ({
  MoreMenu: ({ items }: { items: { id: string; label: string; onSelect: () => void }[] }) =>
    items.map((item) => (
      <button key={item.id} type="button" onClick={item.onSelect}>
        {item.label}
      </button>
    )),
}));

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
const told = vi.spyOn(toast, 'error');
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
    matching.unlinkVoucher,
    tally.confirmTallySnapshot,
  ]) {
    action.mockImplementation(held.action);
  }
});
afterEach(unmount);

/** The first question is fetched as it is asked, which takes a slow machine more than a moment. */
async function opened(): Promise<void> {
  for (let i = 0; i < 100 && asked() === null; i += 1) await settled();
}

/** Opens the question, agrees, has it refused, and reads what it says then. */
async function refused(
  question: ReactNode,
  [open, agree]: [string, string],
  error: ErrorKey,
  changed?: MoneyChangeDto,
): Promise<string> {
  await mount(<ListPlace label="Here">{question}</ListPlace>);
  await click(button(open));
  await opened();
  await click(button(agree, asked() ?? document));
  await held.answer(0, {
    ok: false,
    error,
    ...(changed === undefined ? {} : { moneyChanged: changed }),
  });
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
    await opened();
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
    expect(told).toHaveBeenLastCalledWith(en.errors.expense_month_changed);
  });

  it('says who paid what of it meanwhile, as the payment does', async () => {
    await mount(<DownloadToPay preview={preview} />);
    await click(button(en.finance.expenses.payments.downloadToPay));
    await held.answer(0, {
      ok: false,
      error: 'expense_month_changed',
      moneyChanged: { what: 'claims_paid', claims: 1, total: '5000.50', by: 'Lata Soni' },
    });
    expect(told).toHaveBeenLastCalledWith(
      '1 claim of ₹5,000.50 was paid by Lata Soni. Nothing was paid now.',
    );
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
      { what: 'record', amount: '40000.00', sameSum: false },
      'This record is now ₹40,000.00 in Tally. Nothing was matched.',
    ],
    [
      'reconciliation_record_changed',
      { what: 'record', amount: '36000.00', sameSum: true },
      'This record was changed in Tally, and still comes to ₹36,000.00. Nothing was matched.',
    ],
    [
      'reconciliation_record_matched',
      { what: 'record_matched', order: 'SO-1108', by: 'Lata Soni', automatic: false },
      'This record is already matched to SO-1108 by Lata Soni. Nothing was matched now.',
    ],
    [
      'reconciliation_record_matched',
      { what: 'record_matched', order: null, by: null, automatic: false },
      'This record is already matched to an order by a colleague. Nothing was matched now.',
    ],
    [
      'reconciliation_record_matched',
      { what: 'record_matched', order: 'SO-1108', by: null, automatic: true },
      'This record is already matched to SO-1108, by the order number or GSTIN it has in Tally. Nothing was matched now.',
    ],
    [
      'reconciliation_record_gone',
      { what: 'record_gone' },
      'This record is gone from Tally. Nothing was matched.',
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

describe('undoing a match', () => {
  it.each([
    [
      { what: 'match_undone', by: 'Lata Soni', automatic: false },
      'This match was already undone by Lata Soni. Nothing was undone now.',
    ],
    [
      { what: 'match_undone', by: null, automatic: true },
      'This match ended when the record changed in Tally. Nothing was undone now.',
    ],
    [
      { what: 'match_moved', order: 'SO-1108', by: 'Lata Soni', automatic: false },
      'This record is now matched to SO-1108 by Lata Soni. Nothing was undone.',
    ],
  ] as const)('says what became of it: %o', async (changed, sentence) => {
    await mount(
      <ListPlace label="Here">
        <UndoMatch
          input={{ entityId: 1, voucherId: id, linkId: id }}
          more="More about Receipt RCT-1"
          open="Undo this match"
          words={{ title: 'Undo it?', detail: 'What follows.', confirm: 'Yes', done: 'Undone' }}
        />
      </ListPlace>,
    );
    await click(button('Undo this match'));
    await settled();
    await click(button('Yes', asked() ?? document));
    await held.answer(0, {
      ok: false,
      error: 'reconciliation_link_changed',
      moneyChanged: changed,
    });
    await settled();
    expect(asked()?.textContent).toContain(sentence);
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
    await held.answer(0, { ok: false, error: 'expense_claim_moved', moneyChanged: changed });
    await settled();
    expect(asked()?.textContent).toContain(sentence);
    expect(asked()?.querySelector('textarea')).toBeNull();
    await onlySees();
  });
});

describe('the reason a claim is turned down for', () => {
  const box = en.finance.expenses.turnDown;
  const words = 'The bill is of another day';
  const field = () => {
    const found = asked()?.querySelector('textarea');
    if (!found) throw new Error('no reason asked for');
    return found;
  };
  const write = (text: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        field(),
        text,
      );
      field().dispatchEvent(new Event('input', { bubbles: true }));
      return Promise.resolve();
    });
  const claim = { id, entityId: 1, person: 'Harish', total: '1640.00' };
  const openIt = async () => {
    await click(button(box.open));
    await settled();
  };

  it('is still written when the question opens again after a refusal', async () => {
    await mount(<TurnDownClaim claim={claim} step="submitted" />);
    await openIt();
    await write(words);
    await click(button(box.confirmButton, asked() ?? document));
    await held.answer(0, {
      ok: false,
      error: 'expense_claim_moved',
      moneyChanged: { what: 'claim', state: 'manager_approved', by: 'Lata Soni' },
    });
    await settled();
    await click(button(en.moneyChanged.see, asked() ?? document));
    await settled();
    await openIt();
    expect(field().value).toBe(words);
    await click(button(box.confirmButton, asked() ?? document));
    expect(held.action.mock.calls[1]?.[0]).toMatchObject({ reason: words });
    await held.answer(1, { ok: true, data: {} });
  });

  it('is asked for when it is missing or says nothing, and nothing is sent', async () => {
    await mount(<TurnDownClaim claim={claim} step="submitted" />);
    await openIt();
    expect(asked()?.textContent).not.toContain(box.reasonMissing);
    for (const text of ['', ' a ']) {
      await write(text);
      await click(button(box.confirmButton, asked() ?? document));
      expect(asked()?.querySelector('[role="alert"]')?.textContent).toBe(box.reasonMissing);
    }
    expect(held.action).not.toHaveBeenCalled();
  });
});

describe('marking a daily check’s records removed', () => {
  const mark = 'k'.repeat(43);
  const check = { entityId: 1, snapshotId: id, tallyCompany: 'Books A', wouldRemove: 120 };
  const remove = (
    <MarkRemoved
      check={check}
      shown={{ recordsMarked: 4, paymentsUndone: 1, mark }}
      back="/tally-checks"
    />
  );
  const press: [string, string] = ['Mark 4 as removed', en.tallyChecks.confirmDialog.submit];

  it('is sent the records, orders and counts of the page, and says the new counts', async () => {
    const said = await refused(remove, press, 'tally_snapshot_changed', {
      what: 'check',
      records: 3,
      payments: 2,
      sameCounts: false,
    });
    expect(held.action.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      snapshotId: id,
      shown: { recordsMarked: 4, paymentsUndone: 1, mark },
    });
    expect(said).toContain(
      'It would now mark 3 records as removed. 2 payments would come off their orders. Nothing was marked.',
    );
    await onlySees();
  });

  it('says that the orders are others when the counts are as they were', async () => {
    const said = await refused(remove, press, 'tally_snapshot_changed', {
      what: 'check',
      records: 4,
      payments: 1,
      sameCounts: true,
    });
    expect(said).toContain(words.otherOrders);
    expect(said).not.toContain('It would now mark');
    await onlySees();
  });

  it('says who confirmed it before', async () => {
    const said = await refused(remove, press, 'tally_snapshot_not_held', {
      what: 'check_confirmed',
      by: 'Lata Soni',
    });
    expect(said).toContain(
      'This check was already confirmed by Lata Soni. Nothing was marked now.',
    );
    await onlySees();
  });

  it('says how many of its records the page lists when it does not list them all', async () => {
    const question = async (listed?: number) => {
      await mount(
        <MarkRemoved
          check={check}
          shown={{ recordsMarked: 120, paymentsUndone: 0, mark }}
          {...(listed === undefined ? {} : { listed })}
          back="/tally-checks"
        />,
      );
      await click(button('Mark 120 as removed'));
      await settled();
      const said = asked()?.textContent ?? '';
      await unmount();
      return said;
    };
    expect(await question(50)).toContain(
      '120 records will be marked removed. Only 50 of its 120 records are listed on this page.',
    );
    expect(await question()).not.toContain('listed on this page');
  });
});
