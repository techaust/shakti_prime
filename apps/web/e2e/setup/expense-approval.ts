// FN5's journey fixtures (`e2e/expense-approval.spec.ts`), written by the seed on the host as the
// table owner, after the HR journeys put the team lead and the person he manages on company 1's
// staff list. Per project:
// - a claim of the person waiting for her manager, with a job line over the seed's own test limit
//   (the limit kept on the line, as `submit` keeps one) and an office line;
// - a second claim of hers, which Accounts reject;
// - a claim of the team lead himself, which he cannot approve.
// For desktop-light, which pays it: an approved claim of last month, the month made payable again
// on every seed (a run of it, and its claims' payment, are taken back); and, for the downloads of
// every project, a month paid before it. Every figure is a test value for these journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { EXPENSE_APPROVAL_JOURNEY as J } from '../support/expense-approval';
import { PROJECT_JOURNEY, PROJECTS } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const COMPANY = J.entityId;
const SHA = 'e'.repeat(64);

interface Line {
  category: string;
  amount: string;
  description: string;
  projectId: string | null;
  limit: string | null;
}

/** The month before `month` (`YYYY-MM`). */
function before(month: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return m === 1 ? `${String(y - 1)}-12` : `${String(y)}-${String(m - 1).padStart(2, '0')}`;
}

/** A month's last day. */
function lastDay(month: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

async function employeeOf(m: Sql, userId: string): Promise<string> {
  const [row] = await m<{ id: string }[]>`
    select id from employees where entity_id = ${COMPANY} and user_id = ${userId} and active`;
  if (!row) throw new Error('the HR journeys put the expense journeys’ people on the staff list');
  return row.id;
}

/**
 * A claim of `employeeId` in `state` with its lines and their receipts, unless one of that person
 * with that total is already in that state. Answers the claim's id.
 */
async function ensureClaim(
  m: Sql,
  spec: {
    employeeId: string;
    userId: string;
    total: string;
    lines: readonly Line[];
    state: 'submitted' | 'approved' | 'reimbursed';
    at: string;
    managerBy?: string;
    approvedBy?: string;
    reimbursementId?: string;
  },
): Promise<string> {
  const [found] = await m<{ id: string }[]>`
    select id from expense_claims
     where entity_id = ${COMPANY} and employee_id = ${spec.employeeId} and total = ${spec.total}
       and state = ${spec.state}
     limit 1`;
  if (found) return found.id;
  const id = newId();
  const decided = spec.state !== 'submitted';
  await m`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                                      manager_approved_by, manager_approved_at, approved_by,
                                      approved_at, reimbursed_at, reimbursement_id, created_by)
          values (${id}, ${COMPANY}, ${spec.employeeId}, ${spec.state}, ${spec.total},
                  ${spec.at}::timestamptz,
                  ${decided ? (spec.managerBy ?? null) : null},
                  ${decided ? spec.at : null}::timestamptz,
                  ${decided ? (spec.approvedBy ?? null) : null},
                  ${decided ? spec.at : null}::timestamptz,
                  ${spec.state === 'reimbursed' ? spec.at : null}::timestamptz,
                  ${spec.reimbursementId ?? null}, ${spec.userId})`;
  for (const line of spec.lines) {
    const receipt = newId();
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                               status, created_by)
            values (${receipt}, ${COMPANY}, 'expense_receipt', 'journeys', ${`journeys/${receipt}`},
                    'bill.png', 'image/png', 1, ${SHA}, 'ready', ${spec.userId})`;
    const over = line.limit !== null && Number(line.amount) > Number(line.limit);
    await m`insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount,
                                       description, receipt_file_id, project_id, policy_limit,
                                       over_limit, created_by)
            values (${newId()}, ${COMPANY}, ${id}, ${line.category}, ${spec.at.slice(0, 10)}::date,
                    ${line.amount}, ${line.description}, ${receipt}, ${line.projectId},
                    ${line.limit}, ${over}, ${spec.userId})`;
  }
  return id;
}

export async function ensureExpenseApprovalJourneys(ids: {
  executive: string;
  teleCaller: string;
  teamLead: string;
}): Promise<void> {
  await asMigrator(async (m) => {
    const person = await employeeOf(m, ids.teleCaller);
    const lead = await employeeOf(m, ids.teamLead);
    const today = new Date(Date.now() + 330 * 60_000).toISOString();
    const day = today.slice(0, 10);
    for (const project of PROJECTS) {
      const approve = J.approve(project);
      await ensureClaim(m, {
        employeeId: person,
        userId: ids.teleCaller,
        total: approve.total,
        state: 'submitted',
        at: `${day}T04:30:00Z`,
        lines: [
          {
            category: 'site_purchase',
            amount: J.jobLine,
            description: 'Pipe fittings bought at the site',
            projectId: PROJECT_JOURNEY.ids.engineered[project],
            limit: J.testLimit,
          },
          {
            category: 'food',
            amount: approve.office,
            description: 'Lunch on the office trip',
            projectId: null,
            limit: null,
          },
        ],
      });
      await ensureClaim(m, {
        employeeId: person,
        userId: ids.teleCaller,
        total: J.reject(project).total,
        state: 'submitted',
        at: `${day}T04:40:00Z`,
        lines: [
          {
            category: 'fuel',
            amount: J.reject(project).total,
            description: 'Petrol for the weekend',
            projectId: null,
            limit: null,
          },
        ],
      });
      await ensureClaim(m, {
        employeeId: lead,
        userId: ids.teamLead,
        total: J.own(project).total,
        state: 'submitted',
        at: `${day}T04:50:00Z`,
        lines: [
          {
            category: 'travel',
            amount: J.own(project).total,
            description: 'Bus fare to the dealer meeting',
            projectId: null,
            limit: null,
          },
        ],
      });
    }

    // Last month, payable again: its run, if an earlier seed's journey paid it, is taken back.
    const last = before(today.slice(0, 7));
    const lastEnd = lastDay(last);
    const [run] = await m<{ id: string }[]>`
      select id from expense_reimbursements where entity_id = ${COMPANY} and month_end = ${lastEnd}`;
    if (run) {
      await m`alter table expense_claims disable trigger expense_claims_guard`;
      await m`update expense_claims set state = 'approved', reimbursed_at = null,
                                         reimbursement_id = null
               where reimbursement_id = ${run.id}`;
      await m`alter table expense_claims enable trigger expense_claims_guard`;
      await m`alter table expense_reimbursements disable trigger expense_reimbursements_append_only`;
      await m`delete from expense_reimbursements where id = ${run.id}`;
      await m`alter table expense_reimbursements enable trigger expense_reimbursements_append_only`;
    }
    await ensureClaim(m, {
      employeeId: person,
      userId: ids.teleCaller,
      total: J.lastMonth.total,
      state: 'approved',
      at: `${last}-15T06:00:00Z`,
      managerBy: ids.teamLead,
      approvedBy: ids.executive,
      lines: [
        {
          category: 'travel',
          amount: J.lastMonth.total,
          description: 'Train fare to the site',
          projectId: null,
          limit: null,
        },
      ],
    });

    // The month before it, paid once, for every project's download.
    const paid = before(last);
    const paidEnd = lastDay(paid);
    const [done] = await m<{ id: string }[]>`
      select id from expense_reimbursements where entity_id = ${COMPANY} and month_end = ${paidEnd}`;
    if (!done) {
      const runId = newId();
      await m`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total,
                                                  created_by)
              values (${runId}, ${COMPANY}, ${paidEnd}, 1, ${J.paidMonth.total}, ${ids.executive})`;
      await ensureClaim(m, {
        employeeId: person,
        userId: ids.teleCaller,
        total: J.paidMonth.total,
        state: 'reimbursed',
        at: `${paid}-10T06:00:00Z`,
        managerBy: ids.teamLead,
        approvedBy: ids.executive,
        reimbursementId: runId,
        lines: [
          {
            category: 'fuel',
            amount: J.paidMonth.total,
            description: 'Diesel for the site van',
            projectId: null,
            limit: null,
          },
        ],
      });
    }
  });
}
