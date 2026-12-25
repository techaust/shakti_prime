import {
  type DomainError,
  newId,
  type ExpenseClaimDecisionDto,
  type ExpenseClaimDto,
  type ExpenseClaimStep,
  type ExpenseReimbursementDto,
  type ExpensesToPayExportDto,
  type ExpenseReimbursementExportDto,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  inLetters,
  principalFor,
  tierId,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import {
  accountsApproveExpenseClaim,
  managerApproveExpenseClaim,
  rejectExpenseClaim,
} from '../../src/commands/finance/expense-approval';
import {
  exportExpenseReimbursement,
  exportExpensesToPay,
  reimburseExpenses,
} from '../../src/commands/finance/expense-reimburse';
import { createExpenseClaim, submitExpenseClaim } from '../../src/commands/finance/expenses';
import { claimsFingerprint } from '../../src/finance/claims-fingerprint';
import { istCalendarDate } from '../../src/numbering/financial-year';
import {
  countExpenseClaims,
  listExpenseClaims,
  previewExpenseReimbursement,
  readExpenseClaim,
} from '../../src/queries/finance/expense-approval';
import { getMyExpenses } from '../../src/queries/finance/expenses';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { heldCommand, meets } from '../held-command';

// FN5 (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07): a claim's manager step, Accounts'
// step by someone else, a rejection with its reason, the policy limit kept on each line at submit,
// the job cost entries of an approved claim's project lines, and the month's reimbursement with its
// file, each claim once. The people, project and claims are this file's own, in company 2 (company
// 1 is the wrong one). The reimbursed months are random months of a past century, so a run made
// by an earlier pass of this file never meets this one's.

const E = 2;
const OTHER = 1;
const SHA = 'c'.repeat(64);

interface Person {
  principal: Principal;
  employeeId: string;
}

let lead: Person;
let otherLead: Person;
let claimant: Person;
let engineer: Person;
let gm: Person;
let accounts: Person;
let accounts2: Person;
let otherCompany: Principal;
let project: string;

function run<T>(principal: Principal, command: AnyCommand, input: unknown, now?: Date): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, ...(now === undefined ? {} : { now }) }, input),
  ) as Promise<T>;
}

async function failure(principal: Principal, command: AnyCommand, input: unknown, now?: Date) {
  const error: unknown = await run(principal, command, input, now).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

/** A person of `role` in company 2 on its staff list, managed by `managerId` when given. */
async function person(role: RoleKey, name: string, managerId: string | null = null) {
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name });
  const employeeId = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, manager_id, created_by)
             values (${employeeId}, ${E}, ${user.id}, ${name}, '2030-01-01', ${managerId},
                     ${user.id})`,
  );
  return { principal: await createTestPrincipal(role, [E], { id: user.id }), employeeId };
}

async function upload(by: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, created_by)
             values (${id}, ${E}, 'expense_receipt', 'test', ${`fn5/${id}`}, 'receipt.jpg',
                     'image/jpeg', 1, ${SHA}, 'ready', ${by})`,
  );
  return id;
}

/** A confirmed order of a new customer and its project, in company 2, `assignee` on it. */
async function newProject(by: string, assignee: string): Promise<string> {
  const [account, site, order, id] = [newId(), newId(), newId(), newId()];
  const team = await createTestTeam(E, 'fn5 team');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'fn5 suite customer', ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${E}, ${by}, ${team}, ${by})`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'borewell', 'fn5 suite village', ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                 tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`FN5/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99', ${account},
                'farm', ${site}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0,
                0, now(), ${by}, ${by})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, created_by)
        values (${id}, ${E}, ${`FN5/PRJ/2098-99/${inLetters(id.slice(-6))}`}, '2098-99', ${order},
                ${account}, ${site}, 'farmer_pumps', 'none', 'standard', ${by})`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${id}, ${assignee}, ${by})`;
    }),
  );
  return id;
}

interface LineSpec {
  category?: string;
  amount?: string;
  projectId?: string | null;
}

/** A claim of `who`, made and submitted through F4's commands (at `now` when given). */
async function submitted(
  who: Person,
  specs: LineSpec[] = [{}],
  now?: Date,
): Promise<ExpenseClaimDto> {
  const lines = [];
  for (const spec of specs) {
    lines.push({
      id: newId(),
      category: spec.category ?? 'fuel',
      // The day it is made: none is claimed before it has come.
      spentOn: (now ?? new Date()).toISOString().slice(0, 10),
      amount: spec.amount ?? '120.00',
      description: 'Diesel for the site visit',
      receiptFileId: await upload(who.principal.id),
      projectId: spec.projectId ?? null,
    });
  }
  const id = newId();
  await run(who.principal, createExpenseClaim, { id, entityId: E, lines }, now);
  return run<ExpenseClaimDto>(who.principal, submitExpenseClaim, { id, entityId: E }, now);
}

const decide = (claim: { id: string }) => ({ id: claim.id, entityId: E });

/** Turning a claim down with a reason, at the step the person's page showed. */
const turnedDownAt = (
  claim: { id: string },
  reason: string,
  step: ExpenseClaimStep = 'submitted',
) => ({ ...decide(claim), step, reason });

/** A month to pay as the page shows it to `who` now: what the payment sends back. */
async function monthShown(who: Person, month: string) {
  const { fingerprint, claimCount, total } = await asPrincipal(who.principal, (context) =>
    previewExpenseReimbursement(context, { entityId: E, month }, new Date()),
  );
  return { entityId: E, month, shown: { fingerprint, claimCount, total } };
}

/** What a call refused by the domain says: its code, its reason and what changed. */
async function refusal(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await executeCommand(principal, { entityIds: [E] }, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const { code, details } = error as DomainError;
  return { code, reason: details?.reason, changed: details?.changed };
}

async function managerApproved(who: Person, by: Person, now?: Date) {
  const claim = await submitted(who, [{}], now);
  await run(by.principal, managerApproveExpenseClaim, decide(claim), now);
  return claim;
}

async function approved(who: Person, now?: Date) {
  const claim = await managerApproved(who, gm, now);
  await run(accounts.principal, accountsApproveExpenseClaim, decide(claim), now);
  return claim;
}

async function stateOf(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ state: string; reimbursement_id: string | null }[]>`
      select state, reimbursement_id from expense_claims where id = ${id}`,
  );
  return row;
}

async function auditOf(aggregateId: string, command: string) {
  return asMigrator(
    (m) => m<{ outcome: string; before: unknown; after: unknown }[]>`
      select outcome, before_json as before, after_json as after from audit_logs
       where aggregate_id = ${aggregateId} and command = ${command} order by created_at`,
  );
}

const label = (y: number, m: number) => `${String(y)}-${String(m).padStart(2, '0')}`;

const lastDayOf = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
    .toISOString()
    .slice(0, 10);

/**
 * A month (`YYYY-MM`) of the years given that no run of the company has paid, nor the month after
 * it: a month is paid once, and drawn blind it met one of an earlier run's, or of this file's, now
 * and then.
 */
async function unpaidMonth(from: number, years: number): Promise<string> {
  const taken = new Set(
    (
      await asMigrator(
        (m) => m<{ month: string }[]>`select to_char(month_end, 'YYYY-MM') as month
                                        from expense_reimbursements where entity_id = ${E}`,
      )
    ).map((r) => r.month),
  );
  const free = [];
  for (let year = from; year < from + years; year += 1) {
    for (let month = 1; month < 12; month += 1) {
      if (!taken.has(label(year, month)) && !taken.has(label(year, month + 1))) {
        free.push(label(year, month));
      }
    }
  }
  const picked = free[Math.floor(Math.random() * free.length)];
  if (picked === undefined) throw new Error('no month is free: this file needs a fresh database');
  return picked;
}

beforeAll(async () => {
  gm = await person('general_manager', 'fn5 gm');
  lead = await person('sales_team_lead', 'fn5 lead', gm.employeeId);
  otherLead = await person('sales_team_lead', 'fn5 other lead');
  claimant = await person('field_engineer', 'fn5 claimant', lead.employeeId);
  engineer = await person('field_engineer', 'fn5 engineer', lead.employeeId);
  accounts = await person('accounts', 'fn5 accounts');
  accounts2 = await person('accounts', 'fn5 accounts two');
  const elsewhere = await createTestUser([{ entityId: OTHER, roleKey: 'accounts' }]);
  otherCompany = await createTestPrincipal('accounts', [OTHER], { id: elsewhere.id });
  project = await newProject(gm.principal.id, claimant.principal.id);
});

afterAll(closeDb);

describe('finance.expense.claim.manager_approve', () => {
  it('is refused to an agent and to a principal without finance.expense.approve', async () => {
    const claim = await submitted(claimant);
    const agent = principalFor('agent:orchestrator', [E]);
    for (const p of [agent, engineer.principal]) {
      expect(await failure(p, managerApproveExpenseClaim, decide(claim))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
  });

  it('is refused for a company outside the request, and to another company’s approver', async () => {
    const claim = await submitted(claimant);
    expect(
      await failure(gm.principal, managerApproveExpenseClaim, { id: claim.id, entityId: OTHER }),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
    expect(await failure(otherCompany, managerApproveExpenseClaim, decide(claim))).toMatchObject({
      code: 'forbidden',
      reason: 'config_company_scope',
    });
    expect(await stateOf(claim.id)).toMatchObject({ state: 'submitted' });
  });

  it('never lets a person approve their own claim', async () => {
    const leads = await submitted(lead);
    expect(await failure(lead.principal, managerApproveExpenseClaim, decide(leads))).toMatchObject({
      code: 'forbidden',
      reason: 'expense_self_approval',
    });
    const gms = await submitted(gm);
    expect(await failure(gm.principal, managerApproveExpenseClaim, decide(gms))).toMatchObject({
      code: 'forbidden',
      reason: 'expense_self_approval',
    });
  });

  it('lets a team approver decide only for the people they manage', async () => {
    const claim = await submitted(claimant);
    // The other lead manages nobody here: the claim is not even theirs to read.
    expect(
      await failure(otherLead.principal, managerApproveExpenseClaim, decide(claim)),
    ).toMatchObject({ code: 'not_found', reason: 'expense_claim_missing' });
    const done = await run<ExpenseClaimDecisionDto>(
      lead.principal,
      managerApproveExpenseClaim,
      decide(claim),
    );
    expect(done).toMatchObject({ state: 'manager_approved', approvedAt: null });
    expect(done.managerApprovedAt).not.toBeNull();
    const [row] = await auditOf(claim.id, 'finance.expense.claim.manager_approve');
    expect(row).toMatchObject({
      outcome: 'ok',
      before: { state: 'submitted', claimTotal: '120.00', rejectionReason: null },
      after: { state: 'manager_approved', claimTotal: '120.00', rejectionReason: null },
    });
  });

  it('lets the GM decide for anyone in the company, once', async () => {
    const claim = await submitted(otherLead);
    await run(gm.principal, managerApproveExpenseClaim, decide(claim));
    expect(await failure(gm.principal, managerApproveExpenseClaim, decide(claim))).toMatchObject({
      code: 'conflict',
      reason: 'expense_claim_moved',
    });
  });

  it('reaches no draft', async () => {
    const id = newId();
    await run(claimant.principal, createExpenseClaim, { id, entityId: E, lines: [] });
    for (const p of [lead, gm, accounts]) {
      expect(await failure(p.principal, managerApproveExpenseClaim, decide({ id }))).toMatchObject({
        code: 'not_found',
        reason: 'expense_claim_missing',
      });
    }
  });
});

describe('finance.expense.claim.accounts_approve', () => {
  it('is refused at the guard without finance.expense.verify', async () => {
    const claim = await managerApproved(claimant, lead);
    for (const p of [lead.principal, gm.principal, principalFor('agent:orchestrator', [E])]) {
      expect(await failure(p, accountsApproveExpenseClaim, decide(claim))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    // Another company's Accounts, and a request outside the claim's company.
    expect(await failure(otherCompany, accountsApproveExpenseClaim, decide(claim))).toMatchObject({
      code: 'forbidden',
      reason: 'config_company_scope',
    });
    expect(
      await failure(accounts2.principal, accountsApproveExpenseClaim, {
        id: claim.id,
        entityId: OTHER,
      }),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
  });

  it('is never taken by the manager approver, nor on one’s own claim', async () => {
    const claim = await managerApproved(claimant, accounts);
    expect(
      await failure(accounts.principal, accountsApproveExpenseClaim, decide(claim)),
    ).toMatchObject({ code: 'forbidden', reason: 'expense_accounts_step' });
    const own = await managerApproved(accounts, gm);
    expect(
      await failure(accounts.principal, accountsApproveExpenseClaim, decide(own)),
    ).toMatchObject({ code: 'forbidden', reason: 'expense_self_approval' });
    // Someone else in Accounts takes both.
    await run(accounts2.principal, accountsApproveExpenseClaim, decide(claim));
    await run(accounts2.principal, accountsApproveExpenseClaim, decide(own));
    expect(await stateOf(claim.id)).toMatchObject({ state: 'approved' });
    expect(await stateOf(own.id)).toMatchObject({ state: 'approved' });
  });

  it('is never taken before the manager step', async () => {
    const claim = await submitted(claimant);
    expect(
      await failure(accounts.principal, accountsApproveExpenseClaim, decide(claim)),
    ).toMatchObject({ code: 'conflict', reason: 'expense_claim_transition_not_allowed' });
  });

  it('writes one expense job cost entry per project line, none for overhead, once', async () => {
    const claim = await submitted(claimant, [
      { projectId: project, amount: '300.00', category: 'travel' },
      { projectId: project, amount: '45.50', category: 'food' },
      { projectId: null, amount: '80.00' },
    ]);
    await run(lead.principal, managerApproveExpenseClaim, decide(claim));
    const done = await run<ExpenseClaimDecisionDto>(
      accounts.principal,
      accountsApproveExpenseClaim,
      decide(claim),
    );
    expect(done).toMatchObject({ state: 'approved', total: '425.50' });
    const entries = () =>
      asMigrator(
        (m) => m<{ project_id: string; type: string; amount: string; ref_type: string }[]>`
          select j.project_id, j.type, j.amount::text as amount, j.ref_type
            from job_cost_entries j join expense_lines l on l.id = j.ref_id
           where l.claim_id = ${claim.id} order by j.amount`,
      );
    expect(await entries()).toEqual([
      { project_id: project, type: 'expense', amount: '45.50', ref_type: 'expense_line' },
      { project_id: project, type: 'expense', amount: '300.00', ref_type: 'expense_line' },
    ]);
    // A repeat, or two at once, write nothing twice.
    const again = () =>
      asPrincipal(accounts2.principal, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select app.expense_claim_cost_entries(${claim.id}::uuid) as n`,
        )) as unknown as { n: number }[];
        return rows[0]?.n;
      });
    expect(await Promise.all([again(), again()])).toEqual([0, 0]);
    expect(await entries()).toHaveLength(2);
    // No cost reaches the audit trail: the claim's state and total alone.
    const [row] = await auditOf(claim.id, 'finance.expense.claim.accounts_approve');
    expect(row?.after).toEqual({
      state: 'approved',
      claimTotal: '425.50',
      rejectionReason: null,
    });
  });
});

describe('finance.expense.claim.reject', () => {
  it('needs a reason, and is never the claimant’s', async () => {
    const claim = await submitted(lead);
    expect(
      await failure(gm.principal, rejectExpenseClaim, turnedDownAt(claim, ' x ')),
    ).toMatchObject({ code: 'validation_failed' });
    expect(
      await failure(lead.principal, rejectExpenseClaim, turnedDownAt(claim, 'Wrong bill')),
    ).toMatchObject({ code: 'forbidden', reason: 'expense_self_approval' });
    expect(
      await failure(engineer.principal, rejectExpenseClaim, turnedDownAt(claim, 'Wrong bill')),
    ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    // Another company's approver, and a request outside the claim's company.
    expect(
      await failure(otherCompany, rejectExpenseClaim, turnedDownAt(claim, 'Wrong bill')),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
    expect(
      await failure(gm.principal, rejectExpenseClaim, {
        ...turnedDownAt(claim, 'Wrong bill'),
        entityId: OTHER,
      }),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
  });

  it('rejects at either step with the reason, and a rejected claim is final', async () => {
    const first = await submitted(claimant);
    const rejected = await run<ExpenseClaimDecisionDto>(
      lead.principal,
      rejectExpenseClaim,
      turnedDownAt(first, '  The bill is for a personal trip  '),
    );
    expect(rejected).toMatchObject({
      state: 'rejected',
      rejectionReason: 'The bill is for a personal trip',
    });
    const second = await managerApproved(claimant, lead);
    await run(
      accounts.principal,
      rejectExpenseClaim,
      turnedDownAt(second, 'No receipt date', 'manager_approved'),
    );
    for (const claim of [first, second]) {
      for (const [p, command, input] of [
        [gm, managerApproveExpenseClaim, decide(claim)],
        [accounts2, accountsApproveExpenseClaim, decide(claim)],
        [gm, rejectExpenseClaim, turnedDownAt(claim, 'Once more')],
      ] as const) {
        expect(await failure(p.principal, command, input)).toMatchObject({
          code: 'conflict',
          reason: 'expense_claim_moved',
        });
      }
      expect(await stateOf(claim.id)).toMatchObject({ state: 'rejected' });
    }
    const [row] = await auditOf(first.id, 'finance.expense.claim.reject');
    expect(row?.after).toEqual({
      state: 'rejected',
      claimTotal: '120.00',
      rejectionReason: 'The bill is for a personal trip',
    });
  });
});

describe('a claim turned down, made again with its receipts', () => {
  /** The claim's lines as the web copies them into a new claim: new lines, the same receipts. */
  const copyOf = (claim: ExpenseClaimDto) => ({
    id: newId(),
    entityId: E,
    lines: claim.lines.map((l) => ({
      id: newId(),
      category: l.category,
      spentOn: l.spentOn,
      amount: l.amount,
      description: l.description,
      receiptFileId: l.receiptFileId,
      projectId: l.projectId,
    })),
  });
  const turnDown = (claim: { id: string }) =>
    run(gm.principal, rejectExpenseClaim, turnedDownAt(claim, 'The wrong job was named'));

  it('takes the receipts again, and the claim turned down still shows them', async () => {
    const first = await submitted(claimant, [{ amount: '410.00', projectId: project }, {}]);
    await turnDown(first);
    const copy = copyOf(first);
    const again = await run<ExpenseClaimDto>(claimant.principal, createExpenseClaim, copy);
    expect(again).toMatchObject({ state: 'draft', total: '530.00' });
    expect(again.lines.map((l) => l.receiptFileId).sort()).toEqual(
      first.lines.map((l) => l.receiptFileId).sort(),
    );
    const sent = await run<ExpenseClaimDto>(claimant.principal, submitExpenseClaim, decide(copy));
    expect(sent.state).toBe('submitted');
    // The one turned down stays as it was sent, for its person and its approvers.
    const mine = await asPrincipal(claimant.principal, (context) => getMyExpenses(context));
    const old = mine.claims.find((c) => c.id === first.id);
    expect(old).toMatchObject({ state: 'rejected', total: '530.00' });
    expect(old?.lines).toEqual(first.lines);
    expect(mine.progress.find((p) => p.claimId === first.id)?.rejectionReason).toBe(
      'The wrong job was named',
    );
    const seen = await asPrincipal(gm.principal, (context) =>
      readExpenseClaim(context, decide(first)),
    );
    expect(seen.lines.map((l) => l.receiptFileId).sort()).toEqual(
      first.lines.map((l) => l.receiptFileId).sort(),
    );
  });

  it('never puts a receipt on two claims that could both be paid', async () => {
    const first = await submitted(claimant);
    // Waiting, approved by the manager, approved for payment: the receipt stays with its claim.
    for (const step of [
      () => Promise.resolve(),
      () => run(gm.principal, managerApproveExpenseClaim, decide(first)),
      () => run(accounts.principal, accountsApproveExpenseClaim, decide(first)),
    ]) {
      await step();
      expect(await failure(claimant.principal, createExpenseClaim, copyOf(first))).toMatchObject({
        code: 'conflict',
        reason: 'expense_receipt_used',
      });
    }

    const second = await submitted(claimant);
    await turnDown(second);
    // Copied twice at once (two windows): one copy has the receipt, the other is refused.
    const copies = await Promise.allSettled([
      run(claimant.principal, createExpenseClaim, copyOf(second)),
      run(claimant.principal, createExpenseClaim, copyOf(second)),
    ]);
    expect(copies.filter((c) => c.status === 'fulfilled')).toHaveLength(1);
    expect(await failure(claimant.principal, createExpenseClaim, copyOf(second))).toMatchObject({
      code: 'conflict',
      reason: 'expense_receipt_used',
    });
  });

  it('copies once when the same copy is sent twice', async () => {
    const first = await submitted(claimant);
    await turnDown(first);
    const copy = copyOf(first);
    const [a, b] = [
      await run<ExpenseClaimDto>(claimant.principal, createExpenseClaim, copy),
      await run<ExpenseClaimDto>(claimant.principal, createExpenseClaim, copy),
    ];
    expect(b).toEqual(a);
  });

  it('is only the person’s own: a colleague cannot claim the receipt', async () => {
    const first = await submitted(claimant);
    await turnDown(first);
    for (const who of [engineer, gm]) {
      expect(await failure(who.principal, createExpenseClaim, copyOf(first))).toMatchObject({
        code: 'not_found',
        reason: 'expense_receipt_missing',
      });
    }
  });
});

describe('My expenses', () => {
  it('lists only the caller’s own claims, an approver’s and the Executive’s included', async () => {
    const claim = await submitted(claimant);
    const executive = await person('executive', 'fn5 executive');
    for (const who of [gm, accounts, executive, engineer]) {
      const mine = await asPrincipal(who.principal, (context) => getMyExpenses(context));
      expect(mine.claims.map((c) => c.id)).not.toContain(claim.id);
      expect(mine.progress.map((p) => p.claimId)).not.toContain(claim.id);
    }
    const own = await asPrincipal(claimant.principal, (context) => getMyExpenses(context));
    expect(own.claims.map((c) => c.id)).toContain(claim.id);
  });

  it('adds up what is approved and not paid yet, and tells the person who took each step', async () => {
    const someone = await person('store_manager', 'fn5 to be paid');
    const own = () => asPrincipal(someone.principal, (context) => getMyExpenses(context));
    expect((await own()).toPay).toEqual({ claims: 0, total: '0.00' });
    const first = await submitted(someone);
    const second = await submitted(someone);
    await run(gm.principal, managerApproveExpenseClaim, decide(first));
    await run(accounts.principal, accountsApproveExpenseClaim, decide(first));
    await run(gm.principal, rejectExpenseClaim, turnedDownAt(second, 'The bill cannot be read'));
    expect((await own()).toPay).toEqual({ claims: 1, total: first.total });
    const mine = (claim: ExpenseClaimDto) =>
      asPrincipal(someone.principal, (context) => readExpenseClaim(context, decide(claim)));
    const approved = await mine(first);
    expect(approved).toMatchObject({ mine: true, state: 'approved' });
    expect(approved.managerApproval?.by).toMatch(/\S/);
    expect(approved.can).toEqual({ managerApprove: false, accountsApprove: false, reject: false });
    expect((await mine(second)).rejection?.by).toMatch(/\S/);
  });

  it('names the job of an old claim once the job is over', async () => {
    const over = await newProject(gm.principal.id, engineer.principal.id);
    await submitted(engineer, [{ projectId: over }]);
    // The project's own commands are not this suite's: its state is set past its guard.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set state = 'cancelled', cancel_reason = 'fn5 suite'
                  where id = ${over}`;
      }),
    );
    const mine = await asPrincipal(engineer.principal, (context) => getMyExpenses(context));
    expect(mine.projects.map((p) => p.id)).not.toContain(over);
    expect(mine.claimedProjects.find((p) => p.id === over)?.projectNo).toMatch(/^FN5\/PRJ/);
  });
});

describe('the decisions’ stamps', () => {
  it('are never before the step they follow, nor ahead of the database clock', async () => {
    const day = (d: number, hour = 6) =>
      new Date(`2025-05-${String(d).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00Z`);
    const ahead = new Date(Date.now() + 24 * 3_600_000);
    const claim = await submitted(claimant, [{}], day(10));
    for (const now of [day(9), ahead]) {
      expect(
        await failure(lead.principal, managerApproveExpenseClaim, decide(claim), now),
      ).toMatchObject({ code: 'forbidden' });
      expect(
        await failure(lead.principal, rejectExpenseClaim, turnedDownAt(claim, 'Not ours'), now),
      ).toMatchObject({ code: 'forbidden' });
    }
    await run(lead.principal, managerApproveExpenseClaim, decide(claim), day(11));
    for (const now of [day(10, 12), ahead]) {
      expect(
        await failure(accounts.principal, accountsApproveExpenseClaim, decide(claim), now),
      ).toMatchObject({ code: 'forbidden' });
    }
    expect(await stateOf(claim.id)).toMatchObject({ state: 'manager_approved' });
    await run(accounts.principal, accountsApproveExpenseClaim, decide(claim), day(12));
    expect(await stateOf(claim.id)).toMatchObject({ state: 'approved' });
  });
});

describe('policy limits at submit (HR-3)', () => {
  interface Limits {
    categoryLimits: Record<string, string | null>;
    roleLimits: Record<string, Record<string, string>>;
  }
  const limits = WORKSHOP_DEFAULTS.expenses as unknown as Limits;

  async function linesOf(id: string) {
    return asMigrator(
      (m) => m<
        { category: string; amount: string; policy_limit: string | null; over_limit: boolean }[]
      >`
        select category, amount::text as amount, policy_limit::text as policy_limit, over_limit
          from expense_lines where claim_id = ${id} order by category, amount`,
    );
  }

  it('flags a line over the limit its person had, keeps that limit, and never refuses it', async () => {
    const [category, role] = [{ ...limits.categoryLimits }, { ...limits.roleLimits }];
    let claim: ExpenseClaimDto;
    try {
      limits.categoryLimits = { ...category, fuel: '500.00', travel: '1000.00' };
      limits.roleLimits = { field_engineer: { travel: '300.00' } };
      claim = await submitted(claimant, [
        { category: 'fuel', amount: '500.01' },
        { category: 'fuel', amount: '500.00' },
        { category: 'travel', amount: '300.50' },
        { category: 'food', amount: '9999.00' },
      ]);
      expect(claim.state).toBe('submitted');
      expect(claim.lines.filter((l) => l.overLimit)).toHaveLength(2);
    } finally {
      limits.categoryLimits = category;
      limits.roleLimits = role;
    }
    // The limits are gone again; the line keeps the one it was submitted with.
    expect(await linesOf(claim.id)).toEqual([
      { category: 'food', amount: '9999.00', policy_limit: null, over_limit: false },
      { category: 'fuel', amount: '500.00', policy_limit: '500.00', over_limit: false },
      { category: 'fuel', amount: '500.01', policy_limit: '500.00', over_limit: true },
      { category: 'travel', amount: '300.50', policy_limit: '300.00', over_limit: true },
    ]);
  });

  it('flags nothing with no limit', async () => {
    const claim = await submitted(claimant, [{ category: 'fuel', amount: '999999.00' }]);
    expect(await linesOf(claim.id)).toEqual([
      { category: 'fuel', amount: '999999.00', policy_limit: null, over_limit: false },
    ]);
  });
});

describe('finance.expense.reimburse and its file', () => {
  /** A random month of a past century, and the one after it. */
  let first: string;
  let second: string;
  beforeAll(async () => {
    first = await unpaidMonth(1100, 880);
    second = label(Number(first.slice(0, 4)), Number(first.slice(5)) + 1);
  });
  const inMonth = (m: string, day: number) =>
    new Date(`${m}-${String(day).padStart(2, '0')}T06:00:00Z`);

  /** A month nobody was shown a claim of. */
  const unshown = (m: string) => ({
    entityId: E,
    month: m,
    shown: { fingerprint: claimsFingerprint([]), claimCount: 0, total: '0.00' },
  });

  it('is refused at the guard without finance.payment.write, and outside the request', async () => {
    for (const p of [gm.principal, lead.principal, principalFor('agent:orchestrator', [E])]) {
      expect(await failure(p, reimburseExpenses, unshown(first))).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    expect(await failure(otherCompany, reimburseExpenses, unshown(first))).toMatchObject({
      code: 'forbidden',
      reason: 'config_company_scope',
    });
  });

  it('refuses a month not yet over in India, and a month with nothing to pay records nothing', async () => {
    const running = istCalendarDate(new Date()).slice(0, 7);
    expect(await failure(accounts.principal, reimburseExpenses, unshown(running))).toMatchObject({
      code: 'validation_failed',
      reason: 'expense_month_open',
    });
    const empty = label(1000 + Math.floor(Math.random() * 90), 1 + Math.floor(Math.random() * 12));
    expect(await failure(accounts.principal, reimburseExpenses, unshown(empty))).toMatchObject({
      code: 'conflict',
      reason: 'expense_reimburse_none',
    });
    const runs = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from expense_reimbursements
                                  where entity_id = ${E} and to_char(month_end, 'YYYY-MM') = ${empty}`,
    );
    expect(runs[0]?.n).toBe(0);
  });

  it('pays each approved claim once, a late one in the next month, never an undecided one', async () => {
    const early = await approved(claimant, inMonth(first, 10));
    const waiting = await submitted(claimant, [{}], inMonth(first, 11));
    const halfway = await managerApproved(claimant, lead, inMonth(first, 12));
    const refused = await submitted(claimant, [{}], inMonth(first, 13));
    await run(
      gm.principal,
      rejectExpenseClaim,
      turnedDownAt(refused, 'Not ours'),
      inMonth(first, 14),
    );

    // Two runs of the first month at once give one.
    const shown = await monthShown(accounts, first);
    const both = await Promise.allSettled([
      run<ExpenseReimbursementDto>(accounts.principal, reimburseExpenses, shown),
      run<ExpenseReimbursementDto>(accounts2.principal, reimburseExpenses, shown),
    ]);
    const made = both.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    expect(made).toHaveLength(1);
    const lost = both.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    expect(lost).toHaveLength(1);
    expect(lost[0]).toMatchObject({
      code: 'conflict',
      details: { reason: 'expense_month_reimbursed' },
    });
    const [run1] = made;
    if (run1 === undefined) throw new Error('expected one run');
    expect(run1.monthEnd.slice(0, 7)).toBe(first);
    expect(await stateOf(early.id)).toEqual({ state: 'reimbursed', reimbursement_id: run1.id });
    for (const claim of [waiting, halfway, refused]) {
      expect((await stateOf(claim.id))?.reimbursement_id).toBeNull();
    }

    // Approved in the first month, after its run: it goes into the second month's.
    const late = await approved(claimant, inMonth(first, 25));
    expect(
      await failure(accounts.principal, reimburseExpenses, await monthShown(accounts, first)),
    ).toMatchObject({
      code: 'conflict',
      reason: 'expense_month_reimbursed',
    });
    const run2 = await run<ExpenseReimbursementDto>(
      accounts2.principal,
      reimburseExpenses,
      await monthShown(accounts2, second),
    );
    expect(await stateOf(late.id)).toEqual({ state: 'reimbursed', reimbursement_id: run2.id });
    expect(await stateOf(early.id)).toEqual({ state: 'reimbursed', reimbursement_id: run1.id });
    for (const claim of [waiting, halfway, refused]) {
      expect((await stateOf(claim.id))?.reimbursement_id).toBeNull();
    }

    // Each run's file lists each of its claims once.
    for (const [r, claim] of [
      [run1, early],
      [run2, late],
    ] as const) {
      const file = await run<ExpenseReimbursementExportDto>(
        accounts.principal,
        exportExpenseReimbursement,
        { id: r.id, entityId: E },
      );
      const ids = file.rows.map((row) => row.claimId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(r.claimCount);
      expect(file.rows.find((row) => row.claimId === claim.id)).toMatchObject({
        person: 'fn5 claimant',
        total: '120.00',
        categories: ['fuel'],
      });
    }
    // The download is audited with the company, the month and the row count, never an amount.
    const rows = await asMigrator(
      (m) => m<{ entity_id: number; after: unknown }[]>`
        select entity_id, after_json as after from audit_logs
         where command = 'finance.expense.reimbursement.export' and actor_principal_id = ${accounts.principal.id}
         order by created_at`,
    );
    expect(rows.map((r) => r.after)).toEqual([
      { monthEnd: run1.monthEnd, rowCount: run1.claimCount },
      { monthEnd: run2.monthEnd, rowCount: run2.claimCount },
    ]);
    expect(rows.every((r) => r.entity_id === E)).toBe(true);
  });

  it('pays the payer’s own approved claim with the rest of its month', async () => {
    // A month of its own, never one a run of an earlier pass took.
    const mine = await unpaidMonth(1981, 19);
    // Accounts' own claim, approved by the GM and by the other Accounts person; and another's.
    const own = await submitted(accounts, [{}], inMonth(mine, 5));
    await run(gm.principal, managerApproveExpenseClaim, decide(own), inMonth(mine, 6));
    await run(accounts2.principal, accountsApproveExpenseClaim, decide(own), inMonth(mine, 7));
    const theirs = await approved(claimant, inMonth(mine, 8));
    const preview = await asPrincipal(accounts.principal, (context) =>
      previewExpenseReimbursement(context, { entityId: E, month: mine }, new Date()),
    );
    expect(preview.claims.map((c) => c.id)).toEqual(expect.arrayContaining([own.id, theirs.id]));
    const paid = await run<ExpenseReimbursementDto>(
      accounts.principal,
      reimburseExpenses,
      await monthShown(accounts, mine),
    );
    expect(paid.claimCount).toBe(preview.claimCount);
    expect(await stateOf(own.id)).toEqual({ state: 'reimbursed', reimbursement_id: paid.id });
    expect(await stateOf(theirs.id)).toEqual({ state: 'reimbursed', reimbursement_id: paid.id });
  });

  it('exports only with finance.payment.write, in the run’s company', async () => {
    const [r] = await asMigrator(
      (m) =>
        m<{ id: string }[]>`select id from expense_reimbursements where entity_id = ${E} limit 1`,
    );
    const input = { id: r?.id, entityId: E };
    for (const p of [gm.principal, lead.principal]) {
      expect(await failure(p, exportExpenseReimbursement, input)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    // Another company's payer, and a request outside the run's company.
    expect(await failure(otherCompany, exportExpenseReimbursement, input)).toMatchObject({
      code: 'forbidden',
      reason: 'config_company_scope',
    });
    expect(
      await failure(accounts.principal, exportExpenseReimbursement, { ...input, entityId: OTHER }),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
  });
});

describe('a month is paid as the page showed it, or not at all', () => {
  /** Two months of a past century, one after the other, that no run has taken. */
  async function freeMonths(): Promise<[string, string]> {
    const taken = new Set(
      (
        await asMigrator(
          (m) => m<{ month: string }[]>`select to_char(month_end, 'YYYY-MM') as month
                                          from expense_reimbursements where entity_id = ${E}`,
        )
      ).map((r) => r.month),
    );
    for (;;) {
      const year = 1100 + Math.floor(Math.random() * 880);
      const month = 1 + Math.floor(Math.random() * 11);
      const [a, b] = [month, month + 1].map(
        (m) => `${String(year)}-${String(m).padStart(2, '0')}`,
      ) as [string, string];
      if (!taken.has(a) && !taken.has(b)) return [a, b];
    }
  }

  /** Every claim approved so far is paid, so a month holds only what its test puts in it. */
  async function settle(before: string): Promise<void> {
    const shown = await monthShown(accounts, before);
    if (shown.shown.claimCount > 0) await run(accounts.principal, reimburseExpenses, shown);
  }

  async function approvedOf(amount: string, now: Date): Promise<ExpenseClaimDto> {
    const claim = await submitted(claimant, [{ amount }], now);
    await run(gm.principal, managerApproveExpenseClaim, decide(claim), now);
    await run(accounts.principal, accountsApproveExpenseClaim, decide(claim), now);
    return claim;
  }

  const on = (month: string, day: number) =>
    new Date(`${month}-${String(day).padStart(2, '0')}T06:00:00Z`);

  const auditedLast = async (who: Person, command: string) => {
    const [row] = await asMigrator(
      (m) => m<{ outcome: string; error_code: string | null }[]>`
        select outcome, error_code from audit_logs
         where actor_principal_id = ${who.principal.id} and command = ${command}
         order by created_at desc limit 1`,
    );
    return row;
  };

  it('says who paid the month, and what, to the second of two at the same instant', async () => {
    const [october] = await freeMonths();
    await settle(`${String(Number(october.slice(0, 4)) - 1).padStart(4, '0')}-12`);
    await approvedOf('700.25', on(october, 10));
    const page = await monthShown(accounts, october);
    const held = await heldCommand<ExpenseReimbursementDto>(
      accounts2.principal,
      reimburseExpenses,
      page,
      { entityIds: [E] },
    );
    let said: unknown;
    const met = await meets(held, async () => {
      said = await refusal(accounts.principal, reimburseExpenses, page);
    });
    expect(met.waited).toBe(true);
    const paid = {
      code: 'conflict',
      reason: 'expense_month_reimbursed',
      changed: { what: 'claims_paid', claims: 1, total: '700.25', by: 'fn5 accounts two' },
    };
    expect(said).toEqual(paid);
    // As the one who presses after it is told.
    expect(await refusal(accounts.principal, reimburseExpenses, page)).toEqual(paid);
  });

  it('pays nothing when a colleague paid one of its claims while the question stood open', async () => {
    const [october, november] = await freeMonths();
    const settled = `${String(Number(october.slice(0, 4)) - 1).padStart(4, '0')}-12`;
    await settle(settled);
    const old = await approvedOf('5000.50', on(october, 10));
    const late = await approvedOf('1234.25', on(november, 10));
    const page = await monthShown(accounts, november);
    expect(page.shown).toMatchObject({ claimCount: 2, total: '6234.75' });

    // The colleague's payment of October is done and not yet committed as the first one presses.
    const held = await heldCommand<ExpenseReimbursementDto>(
      accounts2.principal,
      reimburseExpenses,
      await monthShown(accounts2, october),
      { entityIds: [E] },
    );
    let said: unknown;
    const met = await meets(held, async () => {
      said = await refusal(accounts.principal, reimburseExpenses, page);
    });
    expect(met.waited).toBe(true);
    expect(met.held).toMatchObject({ claimCount: 1, total: '5000.50' });
    expect(said).toEqual({
      code: 'conflict',
      reason: 'expense_month_changed',
      changed: { what: 'claims_paid', claims: 1, total: '5000.50', by: 'fn5 accounts two' },
    });
    expect(await stateOf(old.id)).toMatchObject({ reimbursement_id: met.held.id });
    expect(await stateOf(late.id)).toEqual({ state: 'approved', reimbursement_id: null });
    const [none] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from expense_reimbursements
         where entity_id = ${E} and to_char(month_end, 'YYYY-MM') = ${november}`,
    );
    expect(none?.n).toBe(0);
    // Refused because it came second, not because it may not: a failed call on the trail.
    expect(await auditedLast(accounts, 'finance.expense.reimburse')).toEqual({
      outcome: 'failed',
      error_code: 'conflict',
    });

    // The new list is what is paid, and the run keeps the fingerprint that was confirmed.
    const again = await monthShown(accounts, november);
    expect(again.shown).toMatchObject({ claimCount: 1, total: '1234.25' });
    const list = await run<ExpensesToPayExportDto>(accounts.principal, exportExpensesToPay, again);
    expect(list.rows.map((r) => [r.claimId, r.total])).toEqual([[late.id, '1234.25']]);
    const paid = await run<ExpenseReimbursementDto>(accounts.principal, reimburseExpenses, again);
    expect(paid).toMatchObject({ claimCount: 1, total: '1234.25' });
    const file = await run<ExpenseReimbursementExportDto>(
      accounts.principal,
      exportExpenseReimbursement,
      { id: paid.id, entityId: E },
    );
    expect([list.fingerprint, file.fingerprint]).toEqual([
      again.shown.fingerprint,
      again.shown.fingerprint,
    ]);
    const [kept] = await auditOf(paid.id, 'finance.expense.reimburse');
    expect(kept?.after).toMatchObject({
      claimCount: 1,
      reimbursementTotal: '1234.25',
      claimsFingerprint: again.shown.fingerprint,
    });

    // A page still open on the month once it is paid: nothing, and what was paid by whom.
    expect(await refusal(accounts2.principal, reimburseExpenses, again)).toEqual({
      code: 'conflict',
      reason: 'expense_month_reimbursed',
      changed: { what: 'claims_paid', claims: 1, total: '1234.25', by: 'fn5 accounts' },
    });
    // The list of the older page is refused as the payment was.
    expect(await refusal(accounts.principal, exportExpensesToPay, page)).toMatchObject({
      code: 'conflict',
      reason: 'expense_month_changed',
    });
  });

  it('pays nothing when a claim joined it, or when any one of the three figures is another', async () => {
    const [month] = await freeMonths();
    await settle(`${String(Number(month.slice(0, 4)) - 1).padStart(4, '0')}-12`);
    await approvedOf('100.00', on(month, 5));
    const page = await monthShown(accounts, month);
    const joined = await approvedOf('40.00', on(month, 6));
    expect(await refusal(accounts.principal, reimburseExpenses, page)).toEqual({
      code: 'conflict',
      reason: 'expense_month_changed',
      changed: undefined,
    });
    const now = await monthShown(accounts, month);
    for (const other of [
      { fingerprint: page.shown.fingerprint },
      { claimCount: now.shown.claimCount + 1 },
      { total: '140.01' },
    ]) {
      expect(
        await refusal(accounts.principal, reimburseExpenses, {
          ...now,
          shown: { ...now.shown, ...other },
        }),
      ).toMatchObject({ code: 'conflict', reason: 'expense_month_changed' });
    }
    expect(await stateOf(joined.id)).toEqual({ state: 'approved', reimbursement_id: null });
    expect(await run(accounts.principal, reimburseExpenses, now)).toMatchObject({
      total: '140.00',
    });
  });

  it('sent twice with one key, pays once and answers the same', async () => {
    const [month] = await freeMonths();
    await settle(`${String(Number(month.slice(0, 4)) - 1).padStart(4, '0')}-12`);
    await approvedOf('75.00', on(month, 5));
    const page = await monthShown(accounts, month);
    const idempotencyKey = newId();
    const pay = () =>
      executeCommand(accounts.principal, { entityIds: [E] }, reimburseExpenses, page, {
        idempotencyKey,
      });
    const first = await pay();
    expect(first).toMatchObject({ claimCount: 1, total: '75.00' });
    expect(await pay()).toEqual(first);
  });

  it('gives the list to pay from to no other company, and not one figure of it', async () => {
    const [month] = await freeMonths();
    await settle(`${String(Number(month.slice(0, 4)) - 1).padStart(4, '0')}-12`);
    await approvedOf('812.50', on(month, 5));
    const page = await monthShown(accounts, month);
    expect(page.shown).toMatchObject({ claimCount: 1, total: '812.50' });
    const asked = (principal: Principal, companies: number[], input: unknown) =>
      executeCommand(principal, { entityIds: companies }, exportExpensesToPay, input).then(
        (given: unknown) => ({ given }),
        (e: unknown) => ({ code: (e as DomainError).code, details: (e as DomainError).details }),
      );
    // The Accounts of another company ask in their own request, with this page's own figures.
    expect(await asked(otherCompany, [OTHER], page)).toEqual({
      code: 'forbidden',
      details: { reason: 'config_company_scope' },
    });
    // And one of this company, for the other's.
    expect(await asked(accounts.principal, [E], { ...page, entityId: OTHER })).toEqual({
      code: 'forbidden',
      details: { reason: 'config_company_scope' },
    });
    // The same page of the company's own Accounts does give the list.
    expect(await asked(accounts.principal, [E], page)).toMatchObject({
      given: { claimCount: 1, total: '812.50' },
    });
    await settle(month);
  });

  it('lists what is to be paid only with finance.payment.write, once the month is over', async () => {
    const [month] = await freeMonths();
    const page = await monthShown(accounts, month);
    for (const p of [gm.principal, lead.principal, principalFor('agent:orchestrator', [E])]) {
      expect(await failure(p, exportExpensesToPay, page)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
    const running = istCalendarDate(new Date()).slice(0, 7);
    expect(
      await failure(accounts.principal, exportExpensesToPay, { ...page, month: running }),
    ).toMatchObject({ code: 'validation_failed', reason: 'expense_month_open' });
    await settle(month);
    const paidUp = await monthShown(accounts, (await freeMonths())[0]);
    if (paidUp.shown.claimCount === 0) {
      expect(await failure(accounts.principal, exportExpensesToPay, paidUp)).toMatchObject({
        code: 'conflict',
        reason: 'expense_reimburse_none',
      });
    }
  });
});

describe('two people deciding one claim', () => {
  const outcomes = async (claim: { id: string }) =>
    asMigrator(
      (m) => m<{ outcome: string; error_code: string | null }[]>`
        select outcome, error_code from audit_logs
         where command like 'finance.expense.claim.%' and outcome <> 'ok'
           and input_json ->> 'id' = ${claim.id}
         order by created_at`,
    );

  it('tells the second what the first did, and never that they may not', async () => {
    const claim = await submitted(claimant);
    // The lead's approval is done and not yet committed as the General Manager presses his.
    const held = await heldCommand<ExpenseClaimDecisionDto>(
      lead.principal,
      managerApproveExpenseClaim,
      decide(claim),
      { entityIds: [E] },
    );
    let said: unknown;
    const met = await meets(held, async () => {
      said = await refusal(gm.principal, managerApproveExpenseClaim, decide(claim));
    });
    expect(met.waited).toBe(true);
    expect(said).toEqual({
      code: 'conflict',
      reason: 'expense_claim_moved',
      changed: { what: 'claim', state: 'manager_approved', by: 'fn5 lead' },
    });
    expect(await outcomes(claim)).toEqual([{ outcome: 'failed', error_code: 'conflict' }]);

    // Two of Accounts at the next step, the second turning it down: past every decision by then.
    const second = await heldCommand<ExpenseClaimDecisionDto>(
      accounts.principal,
      accountsApproveExpenseClaim,
      decide(claim),
      { entityIds: [E] },
    );
    const then = await meets(second, async () => {
      said = await refusal(
        accounts2.principal,
        rejectExpenseClaim,
        turnedDownAt(claim, 'No receipt date', 'manager_approved'),
      );
    });
    expect(then.waited).toBe(true);
    expect(said).toEqual({
      code: 'conflict',
      reason: 'expense_claim_moved',
      changed: { what: 'claim', state: 'approved', by: 'fn5 accounts' },
    });
    expect(await stateOf(claim.id)).toMatchObject({ state: 'approved' });
  });

  it('never turns down from an older page a claim approved since', async () => {
    const claim = await submitted(claimant);
    // The lead's page shows the claim waiting for them; the General Manager is approving it.
    const held = await heldCommand<ExpenseClaimDecisionDto>(
      gm.principal,
      managerApproveExpenseClaim,
      decide(claim),
      { entityIds: [E] },
    );
    let said: unknown;
    const met = await meets(held, async () => {
      said = await refusal(lead.principal, rejectExpenseClaim, turnedDownAt(claim, 'Wrong bill'));
    });
    expect(met.waited).toBe(true);
    const moved = {
      code: 'conflict',
      reason: 'expense_claim_moved',
      changed: { what: 'claim', state: 'manager_approved', by: 'fn5 gm' },
    };
    expect(said).toEqual(moved);
    expect(
      await refusal(lead.principal, rejectExpenseClaim, turnedDownAt(claim, 'Wrong bill')),
    ).toEqual(moved);
    expect(await stateOf(claim.id)).toMatchObject({ state: 'manager_approved' });
    // Read again, it is theirs to turn down at the step it stands at.
    await run(
      lead.principal,
      rejectExpenseClaim,
      turnedDownAt(claim, 'Wrong bill', 'manager_approved'),
    );
    expect(await stateOf(claim.id)).toMatchObject({ state: 'rejected' });
  });

  it('still says a denied call is denied, and keeps it so on the trail', async () => {
    // Their own claim, past the step their page would show: denied, not merely late.
    const own = await submitted(lead);
    await run(gm.principal, managerApproveExpenseClaim, decide(own));
    expect(
      await refusal(lead.principal, rejectExpenseClaim, turnedDownAt(own, 'Wrong bill')),
    ).toMatchObject({ code: 'forbidden', reason: 'expense_self_approval' });
    const [row] = await outcomes(own);
    expect(row).toEqual({ outcome: 'denied', error_code: 'forbidden' });
    // Accounts read every claim and decide only for the people they manage at the manager's step.
    const theirs = await submitted(claimant);
    expect(
      await refusal(otherLead.principal, managerApproveExpenseClaim, decide(theirs)),
    ).toMatchObject({ code: 'not_found' });
  });
});

describe('the approvers’ screens', () => {
  /** Every claim of a view, page after page, as the screen pages it. */
  const ids = async (p: Principal, view: string) => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 500; page++) {
      const answer = await asPrincipal(p, (context) =>
        listExpenseClaims(context, { entityId: E, view: view as 'waiting', cursor }),
      );
      seen.push(...answer.items.map((r) => r.id));
      cursor = answer.nextCursor;
      if (cursor === null) break;
    }
    return seen;
  };
  const claimAs = (p: Principal, id: string) =>
    asPrincipal(p, (context) => readExpenseClaim(context, { id, entityId: E }));

  it('waits on each approver for the claims they may decide, never their own', async () => {
    const managed = await submitted(claimant);
    const unmanaged = await submitted(otherLead);
    const own = await submitted(lead);
    const leadWaiting = await ids(lead.principal, 'waiting');
    expect(leadWaiting).toContain(managed.id);
    expect(leadWaiting).not.toContain(unmanaged.id);
    expect(leadWaiting).not.toContain(own.id);
    // Accounts' step waits for someone other than the manager approver.
    const byGm = await managerApproved(claimant, gm);
    const byAccounts = await managerApproved(claimant, accounts);
    const ownAccounts = await submitted(accounts);
    const accountsWaiting = await ids(accounts.principal, 'waiting');
    expect(accountsWaiting).toEqual(expect.arrayContaining([byGm.id, managed.id, unmanaged.id]));
    expect(accountsWaiting).not.toContain(byAccounts.id);
    expect(accountsWaiting).not.toContain(ownAccounts.id);
    expect(await ids(accounts2.principal, 'waiting')).toContain(byAccounts.id);
    // A state's view lists the company's claims in it; a draft is never listed.
    expect(await ids(gm.principal, 'manager_approved')).toEqual(
      expect.arrayContaining([byGm.id, byAccounts.id]),
    );
  });

  it('lists with others what waits for somebody else, a team lead’s people alone', async () => {
    const managed = await submitted(claimant);
    const managedNext = await managerApproved(claimant, lead);
    const unmanaged = await submitted(otherLead);
    const unmanagedNext = await managerApproved(otherLead, gm);
    const own = await submitted(lead);
    const others = await ids(lead.principal, 'others');
    // Accounts' step on a claim of theirs, and their own claim; what waits for them is not here.
    expect(others).toEqual(expect.arrayContaining([managedNext.id, own.id]));
    expect(others).not.toContain(managed.id);
    // Never a claim of someone they do not manage, in either state.
    expect(others).not.toContain(unmanaged.id);
    expect(others).not.toContain(unmanagedNext.id);
    const people = new Set([lead.employeeId, claimant.employeeId, engineer.employeeId]);
    const whose = await asMigrator(
      (m) => m<{ employee_id: string }[]>`
        select distinct employee_id from expense_claims where id = any (${others})`,
    );
    expect(whose.filter((w) => !people.has(w.employee_id))).toEqual([]);
    // A lead who manages nobody sees nobody's.
    expect(await ids(otherLead.principal, 'others')).toEqual(
      expect.arrayContaining([unmanaged.id, unmanagedNext.id]),
    );
    expect(await ids(otherLead.principal, 'others')).not.toContain(managed.id);
    // The GM decides the manager step, so Accounts' step is with others.
    const gmOthers = await ids(gm.principal, 'others');
    expect(gmOthers).toEqual(expect.arrayContaining([managedNext.id, unmanagedNext.id]));
    expect(gmOthers).not.toContain(unmanaged.id);
    // Oldest first.
    const sent = await asMigrator(
      (m) => m<{ id: string }[]>`select id from expense_claims where id = any (${gmOthers})
                                  order by submitted_at, id`,
    );
    expect(gmOthers).toEqual(sent.map((r) => r.id));
  });

  it('counts each tab as the claims it lists, and what they come to', async () => {
    await approved(claimant);
    for (const who of [lead, otherLead, gm, accounts, accounts2]) {
      const counts = await asPrincipal(who.principal, (context) =>
        countExpenseClaims(context, { entityId: E }),
      );
      const lists = {
        waiting: await ids(who.principal, 'waiting'),
        others: await ids(who.principal, 'others'),
        toPay: await ids(who.principal, 'approved'),
      };
      for (const [tab, listed] of Object.entries(lists)) {
        const [sum] = await asMigrator(
          (m) => m<{ total: string }[]>`
            select coalesce(sum(total), 0)::numeric(14, 2)::text as total from expense_claims
             where id = any (${listed})`,
        );
        expect({ tab, ...counts[tab as keyof typeof lists] }).toEqual({
          tab,
          claims: listed.length,
          total: sum?.total,
        });
      }
      // Nothing undecided is in both tabs, and none is missing for a company-wide reader.
      expect(lists.waiting.filter((id) => lists.others.includes(id))).toEqual([]);
      if (who === accounts) {
        const [open] = await asMigrator(
          (m) => m<{ n: number }[]>`select count(*)::int as n from expense_claims
            where entity_id = ${E} and state in ('submitted', 'manager_approved')`,
        );
        expect(lists.waiting.length + lists.others.length).toBe(open?.n);
      }
    }
  });

  it('finds the claims by part of a person’s name, among those the reader reads', async () => {
    const tag = testTag(8);
    const mine = await person('field_engineer', `fn5 Meena ${tag}`, lead.employeeId);
    const theirs = await person('field_engineer', `fn5 Meena_${tag}`, otherLead.employeeId);
    const waits = await submitted(mine);
    const next = await managerApproved(mine, lead);
    const paidNext = await approved(mine);
    const other = await submitted(theirs);
    const found = async (who: Person, view: 'waiting' | 'others' | 'approved', q: string) =>
      (
        await asPrincipal(who.principal, (context) =>
          listExpenseClaims(context, { entityId: E, view, q }),
        )
      ).items.map((r) => r.id);
    const counted = (who: Person, q: string) =>
      asPrincipal(who.principal, (context) => countExpenseClaims(context, { entityId: E, q }));
    const by = (n: number) => ({ claims: n, total: `${String(n * 120)}.00` }) as const;

    // A company-wide reader finds both people, whatever the case of the letters.
    expect((await found(gm, 'waiting', tag.toLowerCase())).sort()).toEqual(
      [waits.id, other.id].sort(),
    );
    expect(await found(gm, 'others', tag)).toEqual([next.id]);
    expect(await found(gm, 'approved', tag)).toEqual([paidNext.id]);
    expect(await counted(gm, tag)).toEqual({
      entityId: E,
      waiting: by(2),
      others: by(1),
      toPay: { claims: 1, total: '120.00' },
    });
    // A team lead finds the people they manage and nobody else’s, nor their number.
    expect(await found(lead, 'waiting', tag)).toEqual([waits.id]);
    expect(await found(otherLead, 'waiting', tag)).toEqual([other.id]);
    expect(await counted(otherLead, tag)).toMatchObject({
      waiting: by(1),
      others: { claims: 0, total: '0.00' },
      toPay: { claims: 0, total: '0.00' },
    });
    // An underscore stands for itself, and nobody is found by a name nobody has.
    expect(await found(gm, 'waiting', `Meena_${tag}`)).toEqual([other.id]);
    expect(await found(gm, 'waiting', `nobody ${tag}`)).toEqual([]);
    await expect(
      asPrincipal(otherCompany, (context) => countExpenseClaims(context, { entityId: E, q: tag })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('refuses the counts in another company, and answers nothing to a person who reads no claim', async () => {
    await expect(
      asPrincipal(otherCompany, (context) => countExpenseClaims(context, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const store = await createTestPrincipal('store_manager', [E]);
    const none = { claims: 0, total: '0.00' };
    expect(
      await asPrincipal(store, (context) => countExpenseClaims(context, { entityId: E })),
    ).toEqual({ entityId: E, waiting: none, others: none, toPay: none });
  });

  it('says what a claim is for, and whether every spend has a limit and is within it', async () => {
    const claim = await submitted(claimant, [
      { category: 'travel' },
      { category: 'fuel' },
      { category: 'fuel', amount: '900.00' },
    ]);
    const row = async () => {
      let cursor: string | null = null;
      for (;;) {
        const page = await asPrincipal(gm.principal, (context) =>
          listExpenseClaims(context, { entityId: E, view: 'submitted', cursor }),
        );
        const found = page.items.find((r) => r.id === claim.id);
        if (found !== undefined || page.nextCursor === null) return found;
        cursor = page.nextCursor;
      }
    };
    const limit = (each: string) =>
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update expense_lines set policy_limit = ${each}, over_limit = amount > ${each}
                    where claim_id = ${claim.id}`;
        }),
      );
    // No limit is set today: nothing is over, and nothing is within one.
    expect(await row()).toMatchObject({
      categories: ['travel', 'fuel'],
      overLimitLines: 0,
      withinLimits: false,
    });
    await limit('1000.00');
    expect(await row()).toMatchObject({ overLimitLines: 0, withinLimits: true });
    await limit('500.00');
    expect(await row()).toMatchObject({ overLimitLines: 1, withinLimits: false });
  });

  it('pages the waiting list by its cursor, each claim once', async () => {
    for (let i = 0; i < 3; i++) await submitted(claimant);
    const seen = await ids(accounts.principal, 'waiting');
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('pages claims sent in the same microsecond across a page boundary, each once', async () => {
    // More claims than a page, all sent at one instant with microseconds a millisecond cannot
    // hold, so a page ends inside the group in either direction.
    const at = '2030-06-01T04:30:00.123456Z';
    const made = Array.from({ length: 60 }, () => newId());
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const id of made) {
          await tx`insert into expense_claims (id, entity_id, employee_id, state, total,
                                               submitted_at, created_by)
                   values (${id}, ${E}, ${claimant.employeeId}, 'submitted', 120,
                           ${at}::timestamptz, ${claimant.principal.id})`;
        }
      }),
    );
    try {
      for (const [p, view] of [
        [accounts.principal, 'waiting'],
        [gm.principal, 'submitted'],
      ] as const) {
        const seen = await ids(p, view);
        expect(new Set(seen).size).toBe(seen.length);
        expect(seen.filter((id) => made.includes(id))).toHaveLength(made.length);
      }
    } finally {
      await asMigrator((m) => m`delete from expense_claims where id = any(${made}::uuid[])`);
    }
  });

  it('shows the claim with each over-limit line, who decided, and the steps the caller may take', async () => {
    const claim = await submitted(claimant, [{ amount: '120.00' }]);
    await asMigrator(
      (m) => m`update expense_lines set policy_limit = 100, over_limit = true
                where claim_id = ${claim.id}`,
    );
    const asLead = await claimAs(lead.principal, claim.id);
    expect(asLead).toMatchObject({
      person: 'fn5 claimant',
      mine: false,
      can: { managerApprove: true, accountsApprove: false, reject: true },
    });
    expect(asLead.lines[0]).toMatchObject({
      overLimit: true,
      policyLimit: '100.00',
      overBy: '20.00',
      project: null,
    });
    await run(accounts.principal, managerApproveExpenseClaim, decide(claim));
    expect((await claimAs(accounts.principal, claim.id)).can).toEqual({
      managerApprove: false,
      accountsApprove: false,
      reject: true,
    });
    const asOther = await claimAs(accounts2.principal, claim.id);
    expect(asOther.can.accountsApprove).toBe(true);
    expect(asOther.managerApproval?.by).toBe('fn5 accounts');
    // The person's own claim offers them nothing.
    expect((await claimAs(claimant.principal, claim.id)).can).toEqual({
      managerApprove: false,
      accountsApprove: false,
      reject: false,
    });
  });

  it('never shows a draft to an approver', async () => {
    const id = newId();
    await run(claimant.principal, createExpenseClaim, { id, entityId: E, lines: [] });
    await expect(claimAs(gm.principal, id)).rejects.toMatchObject({
      code: 'not_found',
      details: { reason: 'expense_claim_missing' },
    });
  });

  it('previews a month as the run would take it', async () => {
    const month = await unpaidMonth(1100, 880);
    const claim = await approved(claimant, new Date(`${month}-20T06:00:00Z`));
    const preview = await asPrincipal(accounts.principal, (context) =>
      previewExpenseReimbursement(context, { entityId: E, month }, new Date()),
    );
    expect(preview).toMatchObject({ open: false, paid: false, monthEnd: lastDayOf(month) });
    expect(preview.claims.map((c) => c.id)).toContain(claim.id);
    const paid = await run<ExpenseReimbursementDto>(
      accounts.principal,
      reimburseExpenses,
      await monthShown(accounts, month),
    );
    expect(paid.claimCount).toBe(preview.claimCount);
    expect(paid.total).toBe(preview.total);
    const after = await asPrincipal(accounts.principal, (context) =>
      previewExpenseReimbursement(context, { entityId: E, month }, new Date()),
    );
    expect(after).toMatchObject({ paid: true, claimCount: 0 });
  });
});
