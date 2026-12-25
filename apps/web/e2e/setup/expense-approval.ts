// FN5's journey fixtures (`e2e/expense-approval.spec.ts`), written by the seed on the host as the
// table owner, after the HR journeys put the team lead and the person he manages on company 1's
// staff list. Per project:
// - a claim of the person waiting for her manager, with a job line over the seed's own test limit
//   (the limit kept on the line, as `submit` keeps one) and an office line;
// - a second claim of hers, which Accounts reject;
// - a third, turned down through its command, whose second receipt of three the file checks refused;
// - a claim of the team lead himself, which he cannot approve.
// For desktop-light, which pays them: an approved claim of last month and one left over from two
// months before it, both months made payable again on every seed (a run of theirs, and its claims'
// payment, are taken back); and, for the downloads of every project, the month between them, paid.
// Every figure is a test value for these journeys alone.
import { newId } from '@shakti/contracts';
import { asMigrator, principalFor, tierId } from '@shakti/db/testing';
import { executeCommand, rejectExpenseClaim } from '@shakti/domain';
import { EXPENSE_APPROVAL_JOURNEY as J } from '../support/expense-approval';
import { PROJECTS } from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const COMPANY = J.entityId;
const SHA = 'e'.repeat(64);

// The job the claims' job line is for: a customer, a site, a confirmed order and its project of
// these journeys' own, made once and kept (J1's journey projects are made afresh each seed, and a
// claimed line or a job cost keeps its job).
const P = '01990000-0000-7000-8000-0000e2f5';
const fixed = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const JOB = {
  account: fixed(0x0001),
  link: fixed(0x0002),
  site: fixed(0x0003),
  order: fixed(0x0004),
  project: fixed(0x0005),
};

async function ensureJob(m: Sql, by: string): Promise<string> {
  await m`insert into accounts (id, type, name, created_by)
          values (${JOB.account}, 'farm', ${J.job.customer}, ${by}) on conflict (id) do nothing`;
  await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${JOB.link}, ${JOB.account}, ${COMPANY}, ${by}, ${by}) on conflict (id) do nothing`;
  await m`insert into customer_sites (id, account_id, type, village, district, created_by)
          values (${JOB.site}, ${JOB.account}, 'borewell', ${J.job.village}, 'Jaipur', ${by})
          on conflict (id) do nothing`;
  await m`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                                    tier_id, place_of_supply_state, supply_kind, state, subtotal,
                                    cgst, sgst, igst, tax_total, round_off, grand_total,
                                    confirmed_at, confirmed_by, created_by)
          values (${JOB.order}, ${COMPANY}, ${J.job.orderNo}, '2098-99', ${JOB.account}, 'farm',
                  ${JOB.site}, ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0,
                  0, now(), ${by}, ${by})
          on conflict (id) do nothing`;
  await m`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                                segment, scheme, flow, created_by)
          values (${JOB.project}, ${COMPANY}, ${J.job.projectNo}, '2098-99', ${JOB.order},
                  ${JOB.account}, ${JOB.site}, 'farmer_pumps', 'none', 'standard', ${by})
          on conflict (id) do nothing`;
  return JOB.project;
}

interface Line {
  category: string;
  amount: string;
  description: string;
  projectId: string | null;
  limit: string | null;
  /** Whether the file checks refused the receipt. */
  refused?: boolean;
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
                    'bill.png', 'image/png', 1, ${SHA},
                    ${line.refused === true ? 'rejected' : 'ready'}, ${spec.userId})`;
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

/** A claim of the person's that `by` turns down through the command, which lets its receipts go. */
async function ensureTurnedDown(
  m: Sql,
  spec: Omit<Parameters<typeof ensureClaim>[1], 'state'> & { by: string },
): Promise<void> {
  const [found] = await m`
    select 1 from expense_claims
     where entity_id = ${COMPANY} and employee_id = ${spec.employeeId} and total = ${spec.total}
       and state = 'rejected'`;
  if (found) return;
  const id = await ensureClaim(m, { ...spec, state: 'submitted' });
  await executeCommand(
    principalFor('executive', [COMPANY], { id: spec.by }),
    { entityIds: [COMPANY] },
    rejectExpenseClaim,
    { id, entityId: COMPANY, step: 'submitted', reason: J.rejectReason },
  );
}

export async function ensureExpenseApprovalJourneys(ids: {
  executive: string;
  teleCaller: string;
  teamLead: string;
}): Promise<void> {
  await asMigrator(async (m) => {
    const person = await employeeOf(m, ids.teleCaller);
    const lead = await employeeOf(m, ids.teamLead);
    const job = await ensureJob(m, ids.executive);
    const today = new Date(Date.now() + 330 * 60_000).toISOString();
    const day = today.slice(0, 10);
    // Sent in the first seconds of today in India, so a decision the journeys take now is never
    // before the claim was sent (the guard refuses a stamp before the step it follows).
    for (const project of PROJECTS) {
      const approve = J.approve(project);
      await ensureClaim(m, {
        employeeId: person,
        userId: ids.teleCaller,
        total: approve.total,
        state: 'submitted',
        at: `${day}T00:00:01+05:30`,
        lines: [
          {
            category: 'site_purchase',
            amount: J.jobLine,
            description: 'Pipe fittings bought at the site',
            projectId: job,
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
        at: `${day}T00:00:02+05:30`,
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
      const unread = J.unread(project);
      await ensureTurnedDown(m, {
        employeeId: person,
        userId: ids.teleCaller,
        by: ids.executive,
        total: unread.total,
        at: `${day}T00:00:04+05:30`,
        lines: ['Bus to the dealer', 'Lunch at the dealer', 'Bus back to the office'].map(
          (description, i) => ({
            category: 'travel',
            amount: unread.lines[i] ?? '',
            description,
            projectId: null,
            limit: null,
            refused: i === 1,
          }),
        ),
      });
      await ensureClaim(m, {
        employeeId: lead,
        userId: ids.teamLead,
        total: J.own(project).total,
        state: 'submitted',
        at: `${day}T00:00:03+05:30`,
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

    // Last month and the one two before it, payable again: a run of theirs, if an earlier seed's
    // journey paid it, is taken back.
    const last = before(today.slice(0, 7));
    const leftOver = before(before(last));
    const runs = await m<{ id: string }[]>`
      select id from expense_reimbursements
       where entity_id = ${COMPANY} and month_end in (${lastDay(last)}, ${lastDay(leftOver)})`;
    if (runs.length > 0) {
      // In one transaction, so a failure part way never leaves a trigger switched off.
      await m.begin(async (tx) => {
        await tx`alter table expense_claims disable trigger expense_claims_guard`;
        await tx`alter table expense_reimbursements disable trigger expense_reimbursements_append_only`;
        for (const run of runs) {
          await tx`update expense_claims set state = 'approved', reimbursed_at = null,
                                              reimbursement_id = null
                    where reimbursement_id = ${run.id}`;
          await tx`delete from expense_reimbursements where id = ${run.id}`;
        }
        await tx`alter table expense_reimbursements enable trigger expense_reimbursements_append_only`;
        await tx`alter table expense_claims enable trigger expense_claims_guard`;
      });
    }
    for (const { month, total } of [
      { month: last, total: J.lastMonth.total },
      { month: leftOver, total: J.leftOver.total },
    ]) {
      await ensureClaim(m, {
        employeeId: person,
        userId: ids.teleCaller,
        total,
        state: 'approved',
        at: `${month}-15T06:00:00Z`,
        managerBy: ids.teamLead,
        approvedBy: ids.executive,
        lines: [
          {
            category: 'travel',
            amount: total,
            description: 'Train fare to the site',
            projectId: null,
            limit: null,
          },
        ],
      });
    }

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
