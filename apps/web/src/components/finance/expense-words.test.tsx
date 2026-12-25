import type { ExpenseApprovalRowDto } from '@shakti/contracts';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ClaimsPlace } from '../../screens/expense-approval';
import { pageMarkup } from '../../screens/render-page';
import { ExpenseClaimsList } from './expense-claims-list';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('next-intl/server', async () => (await import('../../screens/render-page')).serverWords);
// The renderer asks who is signed in, for the frame round the page: nobody here.
vi.mock('../../auth/current-principal', () => ({
  currentSession: () => Promise.resolve(undefined),
}));
vi.mock('../../actions/expense-approval', () => ({}));

// One claim is read by its person (My expenses and the phone app), by its approvers (Expense
// claims) and in the Activity log: one word for one state, and "Waits for you" says whose step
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

const list = async (place: ClaimsPlace, items: ExpenseApprovalRowDto[]) =>
  pageMarkup(
    await ExpenseClaimsList({
      rows: items,
      company: undefined,
      place,
      now: new Date('2026-12-23T06:00:00.000Z'),
    }),
  );

describe('the words for an expense claim', () => {
  const own = en.finance.expenses.states;

  it('are the same for its person, its approvers and the Activity log', () => {
    expect(en.activity.values.expenseClaimState).toEqual(own);
    expect(own.draft).toBe('Not sent yet');
  });

  it('are the same in the phone app', () => {
    const field = JSON.parse(
      readFileSync(new URL('../../../../field/messages/en.json', import.meta.url), 'utf8'),
    ) as { expenses: { states: Record<string, string> } };
    expect(field.expenses.states).toEqual(own);
  });

  it('stand on a claim of each state in the approvers’ list', async () => {
    const { draft, ...sent } = own;
    expect(draft).toBe('Not sent yet');
    for (const [state, words] of Object.entries(sent) as [
      ExpenseApprovalRowDto['state'],
      string,
    ][]) {
      expect(await list({ tab: 'others' }, [row(1, state)])).toContain(`>${words}</span>`);
    }
  });

  it('say whose step a claim waits for, in Waits for you alone', async () => {
    const items = [row(1, 'submitted'), row(2, 'manager_approved')];
    const waiting = await list({ tab: 'waiting' }, items);
    expect(waiting).toContain('Your turn, as the manager');
    expect(waiting).toContain('Your turn, for Accounts');
    const others = await list({ tab: 'others' }, items);
    expect(others).toContain('Waiting for approval');
    expect(others).not.toContain('Your turn');
  });
});
