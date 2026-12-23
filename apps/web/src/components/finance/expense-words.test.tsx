import type { ExpenseApprovalRowDto, ExpenseApprovalView } from '@shakti/contracts';
import { readFileSync } from 'node:fs';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ExpenseClaimsScreen } from './expense-claims-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));

// One claim is read by its person (My expenses and the phone app), by its approvers (Expense
// claims) and in the Activity log: one word for one state, and "Waiting for me" says whose step
// it is.
const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const row = (n: number, state: ExpenseApprovalRowDto['state']): ExpenseApprovalRowDto => ({
  id: id(n),
  entityId: 1,
  person: `Person ${String(n)}`,
  state,
  submittedAt: '2026-12-21T20:30:00.000Z',
  total: '640.50',
  categories: ['fuel'],
  overLimitLines: 0,
  withinLimits: false,
  mine: false,
});

const list = (view: ExpenseApprovalView, items: ExpenseApprovalRowDto[]) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ExpenseClaimsScreen
        entityId={1}
        view={view}
        page={{ items, nextCursor: null }}
        first
        companies={{ 1: 'Shakti Supreme' }}
        canPay={false}
      />
    </NextIntlClientProvider>,
  );

describe('the words for an expense claim', () => {
  const own = en.expenses.states;

  it('are the same for its person, its approvers and the Activity log', () => {
    expect(en.finance.expenses.states).toEqual(own);
    expect(en.activity.values.expenseClaimState).toEqual(own);
    const { waiting, ...views } = en.finance.expenses.viewNames;
    expect(waiting).toBe('Waiting for me');
    const { draft, ...sent } = own;
    expect(draft).toBe('Not sent yet');
    expect(views).toEqual(sent);
  });

  it('are the same in the phone app', () => {
    const field = JSON.parse(
      readFileSync(new URL('../../../../field/messages/en.json', import.meta.url), 'utf8'),
    ) as { expenses: { states: Record<string, string> } };
    expect(field.expenses.states).toEqual(own);
  });

  it('say whose step a claim waits for, in Waiting for me alone', () => {
    const items = [row(1, 'submitted'), row(2, 'manager_approved')];
    const waiting = list('waiting', items);
    expect(waiting).toContain('Waiting for approval');
    expect(waiting).toContain('Your turn, as the manager');
    expect(waiting).toContain('Your turn, for Accounts');
    expect(list('submitted', [row(1, 'submitted')])).not.toContain('Your turn');
  });
});
