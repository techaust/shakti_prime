import { DomainError, hasGrant, type HomeWaitingDto } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { readClaimants } from '../finance/expense-approval';
import { byId, oneCompany, readSet, waiting, waitingPage, type HomeCtx } from './waiting';

// The answers people wait for from the reader: leave to decide and expense claims to check. Each
// holds exactly what the page that decides them (`getLeaveScreen`, `listExpenseClaims`) asks of the
// same person, under the same row security: never the reader's own.

const leaveSql = (entityId: number, personId: string): SQL => sql`
  select r.id, r.created_at as at, e.name, r.from_date::text as from_date, r.to_date::text as to_date
    from leave_requests r
    join employees e on e.id = r.employee_id
   where r.entity_id = ${entityId} and r.state = 'requested'
     and e.user_id is distinct from ${personId}::uuid`;

/** The leave the person may decide, the longest waiting first; why it is asked for is never read. */
export async function homeLeaveToDecide(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.leave_to_decide');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'hr.leave.approve', 'team');
  const set = await readSet<{
    id: string;
    at: Date | string;
    name: string;
    from_date: string;
    to_date: string;
  }>(ctx, leaveSql(entityId, ctx.principal.id), page);
  return waiting('leave_to_decide', entityId, set, (r) => ({
    name: r.name,
    from: r.from_date,
    to: r.to_date,
  }));
}

/**
 * The claims the person may check: those sent in, for who approves a team's, and those a manager
 * approved, for who verifies them, unless they were that manager.
 */
const claimsSql = (
  entityId: number,
  personId: string,
  can: { manager: boolean; verify: boolean },
): SQL => sql`
  select c.id, c.submitted_at as at
    from expense_claims c
   where c.entity_id = ${entityId}
     and ((${can.manager} and c.state = 'submitted')
          or (${can.verify} and c.state = 'manager_approved'
              and c.manager_approved_by is distinct from ${personId}::uuid))
     and not exists (select 1 from employees e
                      where e.id = c.employee_id and e.user_id = ${personId}::uuid)`;

export async function homeClaimsToCheck(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.claims_to_check');
  const entityId = oneCompany(ctx);
  const { principal } = ctx;
  const can = {
    manager: hasGrant(principal.permissions, 'finance.expense.approve', 'team'),
    verify: hasGrant(principal.permissions, 'finance.expense.verify', 'entity'),
  };
  if (!can.manager && !can.verify) {
    throw new DomainError('forbidden', `${principal.roleKey} checks no expense claim`, {
      permission: 'finance.expense.approve',
      scope: 'team',
    });
  }
  const set = await readSet(ctx, claimsSql(entityId, principal.id, can), page);
  const ids = set.rows.map((r) => r.id);
  const people = await readClaimants(ctx.tx, ids);
  const totals = await byId<{ id: string; total: string }>(
    ctx,
    ids,
    (list) => sql`
      select c.id, c.total::numeric(14, 2)::text as total
        from expense_claims c where c.id = any(${list})`,
  );
  return waiting('claims_to_check', entityId, set, (r) => ({
    name: people.get(r.id)?.name ?? null,
    amount: totals.get(r.id)?.total ?? null,
  }));
}
