import { newId, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  inLetters,
  tierId,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * FN5 (docs/03-roadmap-appendix/phase5.md §8.1, SECURITY §3.2): what the database holds whatever
 * writes a claim, beside the commands. A draft reaches no approver; a submitted claim reaches the
 * company's deciders and payers and the claimant's own manager at team scope, with its lines and
 * receipts; a hand-written update as `app_user` takes only the step the caller may take, never on
 * their own claim, Accounts' never by the manager approver, each stamp in its own step, and nothing
 * once rejected or reimbursed. Job cost entries are read only with finance.cost.read and written by
 * no request role; a month's reimbursement only by its definer. The people and rows are this
 * file's own, in company 2.
 */

const E = 2;
const SHA = 'd'.repeat(64);

interface Person {
  p: Principal;
  employee: string;
}

let gm: Person;
let lead: Person;
let otherLead: Person;
let claimant: Person;
let accounts: Person;
let accounts2: Person;
let executive: Person;
let hr: Principal;
let otherCompany: Principal;

async function failure(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const code = (cause as { code?: unknown }).code;
    return {
      ...(typeof code === 'string' ? { code } : {}),
      message: cause instanceof Error ? cause.message : String(cause),
    };
  }
  throw new Error('expected the statement to fail');
}

async function person(
  role: Parameters<typeof createTestPrincipal>[0],
  manager: string | null = null,
) {
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name: `fn5 ${role}` });
  const employee = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, manager_id, created_by)
             values (${employee}, ${E}, ${user.id}, ${`fn5 security ${role}`}, '2030-01-01',
                     ${manager}, ${user.id})`,
  );
  return { p: await createTestPrincipal(role, [E], { id: user.id }), employee };
}

async function upload(by: string): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, created_by)
             values (${id}, ${E}, 'expense_receipt', 'security', ${`security/${id}`}, 'bill.jpg',
                     'image/jpeg', 1, ${SHA}, 'ready', ${by})`,
  );
  return id;
}

interface Claim {
  id: string;
  line: string;
  receipt: string;
}

/**
 * A claim of `who` with one line and its receipt, written by them, submitted (at `at` when given)
 * unless a draft.
 */
async function claimOf(
  who: Person,
  submit = true,
  amount = '150.00',
  project: string | null = null,
  at: string | null = null,
): Promise<Claim> {
  const [id, line] = [newId(), newId()];
  const receipt = await upload(who.p.id);
  await asPrincipal(who.p, async ({ tx }) => {
    await tx.execute(sql`insert into expense_claims (id, entity_id, employee_id, state, total,
                           created_by)
                         values (${id}, ${E}, ${who.employee}, 'draft', 0, ${who.p.id})`);
    await tx.execute(sql`insert into expense_lines (id, entity_id, claim_id, category, spent_on,
                           amount, description, receipt_file_id, project_id, created_by)
                         values (${line}, ${E}, ${id}, 'fuel', '2032-02-05', ${amount},
                                 'security fuel', ${receipt}, ${project}, ${who.p.id})`);
    if (submit) {
      await tx.execute(sql`update expense_claims
                              set state = 'submitted', total = ${amount},
                                  submitted_at = coalesce(${at}::timestamptz, now()),
                                  updated_by = ${who.p.id}
                            where id = ${id}`);
    }
  });
  return { id, line, receipt };
}

/** A confirmed order of a new customer and its project in company 2, `assignee` on it. */
async function newProject(by: string, assignee: string): Promise<string> {
  const [account, site, order, id] = [newId(), newId(), newId(), newId()];
  const team = await createTestTeam(E, 'fn5 security team');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'fn5 security customer', ${by})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${E}, ${by}, ${team}, ${by})`;
      await tx`insert into customer_sites (id, account_id, type, village, created_by)
        values (${site}, ${account}, 'borewell', 'fn5 security village', ${by})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                 tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`FN5S/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99',
                ${account}, 'farm', ${site}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0,
                0, 0, 0, 0, 0, now(), ${by}, ${by})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, created_by)
        values (${id}, ${E}, ${`FN5S/PRJ/2098-99/${inLetters(id.slice(-6))}`}, '2098-99', ${order},
                ${account}, ${site}, 'farmer_pumps', 'none', 'standard', ${by})`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${id}, ${assignee}, ${by})`;
    }),
  );
  return id;
}

/** A hand-written update as `p`; answers the ids it changed. */
async function update(p: Principal, id: string, set: ReturnType<typeof sql>): Promise<string[]> {
  return asPrincipal(p, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`update expense_claims set ${set}, updated_by = ${p.id} where id = ${id} returning id::text as id`,
    )) as unknown as { id: string }[];
    return rows.map((r) => r.id);
  });
}

const NOW = sql`now()`;
/** An instant as SQL: `2025-03-10T06:00:00Z`. */
const at = (instant: string) => sql`${instant}::timestamptz`;

const managerStep = (p: Principal, id: string, when = NOW) =>
  update(
    p,
    id,
    sql`state = 'manager_approved', manager_approved_by = ${p.id}, manager_approved_at = ${when}`,
  );
const accountsStep = (p: Principal, id: string, when = NOW) =>
  update(p, id, sql`state = 'approved', approved_by = ${p.id}, approved_at = ${when}`);
const rejectStep = (p: Principal, id: string, reason = 'Not a business spend', when = NOW) =>
  update(
    p,
    id,
    sql`state = 'rejected', rejected_by = ${p.id}, rejected_at = ${when}, rejection_reason = ${reason}`,
  );

/** A month (`YYYY-MM`) of company 2 with no run yet, from `from` for `span` years. */
async function freeMonth(from: number, span: number): Promise<string> {
  const taken = new Set(
    (
      await asMigrator(
        (m) => m<{ month: string }[]>`select to_char(month_end, 'YYYY-MM') as month
                                        from expense_reimbursements where entity_id = ${E}`,
      )
    ).map((r) => r.month),
  );
  for (;;) {
    const year = from + Math.floor(Math.random() * span);
    const month = `${String(year).padStart(4, '0')}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}`;
    if (!taken.has(month)) return month;
  }
}

async function stateOf(id: string): Promise<string | undefined> {
  const [row] = await asMigrator(
    (m) => m<{ state: string }[]>`select state from expense_claims where id = ${id}`,
  );
  return row?.state;
}

async function visible(
  p: Principal,
  table: string,
  ids: string[],
  reader: boolean,
): Promise<string[]> {
  return withRequestContext(
    p,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select id::text as id from ${sql.identifier(table)}
             where id::text = any(string_to_array(${ids.join(',')}, ','))`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id).sort();
    },
    { reader },
  );
}

async function claimantNames(p: Principal, ids: string[], reader: boolean): Promise<string[]> {
  return withRequestContext(
    p,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select claim_id::text as id from app.expense_claimants(string_to_array(${ids.join(',')}, ',')::uuid[])`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id).sort();
    },
    { reader },
  );
}

beforeAll(async () => {
  gm = await person('general_manager');
  lead = await person('sales_team_lead', gm.employee);
  otherLead = await person('sales_team_lead');
  claimant = await person('field_engineer', lead.employee);
  accounts = await person('accounts');
  accounts2 = await person('accounts');
  executive = await person('executive');
  const hrUser = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }]);
  hr = await createTestPrincipal('hr_admin', [E], { id: hrUser.id });
  const elsewhere = await createTestUser([{ entityId: 1, roleKey: 'accounts' }]);
  otherCompany = await createTestPrincipal('accounts', [1], { id: elsewhere.id });
});

describe('FN5 reads', () => {
  it('fail closed with no request context', async () => {
    for (const table of ['job_cost_entries', 'expense_reimbursements']) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });

  it('a draft, its lines and its receipt reach no approver, on either pool', async () => {
    const draft = await claimOf(claimant, false);
    for (const reader of [false, true]) {
      for (const who of [gm, lead, accounts, accounts2]) {
        expect(await visible(who.p, 'expense_claims', [draft.id], reader)).toEqual([]);
        expect(await visible(who.p, 'expense_lines', [draft.line], reader)).toEqual([]);
        expect(await visible(who.p, 'files', [draft.receipt], reader)).toEqual([]);
        expect(await claimantNames(who.p, [draft.id], reader)).toEqual([]);
      }
      expect(await visible(claimant.p, 'expense_claims', [draft.id], reader)).toEqual([draft.id]);
    }
  });

  it('a submitted claim reaches its deciders, its payers and its person’s manager, nobody else', async () => {
    const claim = await claimOf(claimant);
    for (const reader of [false, true]) {
      for (const who of [gm.p, lead.p, accounts.p, executive.p, claimant.p]) {
        expect(await visible(who, 'expense_claims', [claim.id], reader)).toEqual([claim.id]);
        expect(await visible(who, 'expense_lines', [claim.line], reader)).toEqual([claim.line]);
        expect(await visible(who, 'files', [claim.receipt], reader)).toEqual([claim.receipt]);
        expect(await claimantNames(who, [claim.id], reader)).toEqual([claim.id]);
      }
      for (const who of [otherLead.p, hr, otherCompany]) {
        expect(await visible(who, 'expense_claims', [claim.id], reader)).toEqual([]);
        expect(await visible(who, 'expense_lines', [claim.line], reader)).toEqual([]);
        expect(await visible(who, 'files', [claim.receipt], reader)).toEqual([]);
        expect(await claimantNames(who, [claim.id], reader)).toEqual([]);
      }
    }
  });
});

describe('FN5 hand-written decisions as app_user', () => {
  it('nobody takes a step on their own claim', async () => {
    // A team approver manages nobody in their own place: their own claim is not theirs to decide.
    const leads = await claimOf(lead);
    expect(await managerStep(lead.p, leads.id)).toEqual([]);
    expect(await rejectStep(lead.p, leads.id)).toEqual([]);
    // A company-wide approver reaches their own claim, and the guard refuses every step.
    const gms = await claimOf(gm);
    expect((await failure(managerStep(gm.p, gms.id))).code).toBe('42501');
    expect((await failure(rejectStep(gm.p, gms.id))).code).toBe('42501');
    const own = await claimOf(accounts);
    expect((await failure(managerStep(accounts.p, own.id))).code).toBe('42501');
    expect(await managerStep(gm.p, own.id)).toEqual([own.id]);
    expect((await failure(accountsStep(accounts.p, own.id))).code).toBe('42501');
    expect((await failure(rejectStep(accounts.p, own.id))).code).toBe('42501');
    expect(await stateOf(own.id)).toBe('manager_approved');
  });

  it('the Accounts step is never the manager approver’s', async () => {
    const claim = await claimOf(claimant);
    expect(await managerStep(accounts.p, claim.id)).toEqual([claim.id]);
    expect((await failure(accountsStep(accounts.p, claim.id))).code).toBe('42501');
    expect(await accountsStep(accounts2.p, claim.id)).toEqual([claim.id]);
    expect(await stateOf(claim.id)).toBe('approved');
  });

  it('a team approver decides only for the people they manage; another company’s never', async () => {
    const claim = await claimOf(claimant);
    expect(await managerStep(otherLead.p, claim.id)).toEqual([]);
    expect(await rejectStep(otherLead.p, claim.id)).toEqual([]);
    expect(await managerStep(otherCompany, claim.id)).toEqual([]);
    expect(await accountsStep(otherCompany, claim.id)).toEqual([]);
    expect(await stateOf(claim.id)).toBe('submitted');
    expect(await managerStep(lead.p, claim.id)).toEqual([claim.id]);
  });

  it('a team approver who has left manages nobody', async () => {
    const claim = await claimOf(claimant);
    await asMigrator(
      (m) =>
        m`update employees set active = false, joined_on = '2020-01-01', left_on = '2025-01-01'
             where id = ${lead.employee}`,
    );
    try {
      expect(await managerStep(lead.p, claim.id)).toEqual([]);
    } finally {
      await asMigrator(
        (m) => m`update employees set active = true, left_on = null where id = ${lead.employee}`,
      );
    }
  });

  it('takes no step out of order, and writes each stamp only in its own step', async () => {
    const claim = await claimOf(claimant);
    // Accounts' step before the manager's.
    expect((await failure(accountsStep(accounts.p, claim.id))).code).toBe('42501');
    // Stamps without their step, or another's stamp beside a step.
    expect(
      (
        await failure(
          update(accounts.p, claim.id, sql`approved_by = ${accounts.p.id}, approved_at = now()`),
        )
      ).code,
    ).toBe('42501');
    expect(
      (
        await failure(
          update(
            lead.p,
            claim.id,
            sql`state = 'manager_approved', manager_approved_by = ${lead.p.id},
                manager_approved_at = now(), rejected_by = ${lead.p.id}, rejected_at = now(),
                rejection_reason = 'both'`,
          ),
        )
      ).code,
    ).toMatch(/^(42501|23514)$/);
    // A manager stamp in someone else's name.
    expect(
      (
        await failure(
          update(
            lead.p,
            claim.id,
            sql`state = 'manager_approved', manager_approved_by = ${gm.p.id}, manager_approved_at = now()`,
          ),
        )
      ).code,
    ).toBe('42501');
    // Past its draft a claim keeps its total.
    expect((await failure(update(gm.p, claim.id, sql`total = 1`))).code).toBe('42501');
    // A rejection needs its reason.
    expect((await failure(rejectStep(gm.p, claim.id, ' x '))).code).toBe('23514');
    expect(await stateOf(claim.id)).toBe('submitted');
  });

  it('stamps each step after the step before it, never ahead of the clock', async () => {
    const claim = await claimOf(claimant, true, '150.00', null, '2025-03-10T06:00:00Z');
    const ahead = sql`now() + interval '1 hour'`;
    // The manager step: not before the claim was sent, not ahead of the database clock.
    expect((await failure(managerStep(lead.p, claim.id, at('2025-03-09T06:00:00Z')))).code).toBe(
      '42501',
    );
    expect((await failure(managerStep(lead.p, claim.id, ahead))).code).toBe('42501');
    // A rejection likewise.
    expect(
      (await failure(rejectStep(lead.p, claim.id, 'Not ours', at('2025-03-09T06:00:00Z')))).code,
    ).toBe('42501');
    expect((await failure(rejectStep(lead.p, claim.id, 'Not ours', ahead))).code).toBe('42501');
    expect(await stateOf(claim.id)).toBe('submitted');
    expect(await managerStep(lead.p, claim.id, at('2025-03-11T06:00:00Z'))).toEqual([claim.id]);
    // Accounts' step and a rejection at it: not before the manager step, not ahead of the clock.
    expect(
      (await failure(accountsStep(accounts.p, claim.id, at('2025-03-10T12:00:00Z')))).code,
    ).toBe('42501');
    expect((await failure(accountsStep(accounts.p, claim.id, ahead))).code).toBe('42501');
    expect(
      (await failure(rejectStep(gm.p, claim.id, 'Not ours', at('2025-03-10T12:00:00Z')))).code,
    ).toBe('42501');
    expect(await stateOf(claim.id)).toBe('manager_approved');
    expect(await accountsStep(accounts.p, claim.id, at('2025-03-12T06:00:00Z'))).toEqual([
      claim.id,
    ]);
    expect(await stateOf(claim.id)).toBe('approved');
  });

  it('nothing changes once rejected or reimbursed, whoever writes', async () => {
    const claim = await claimOf(claimant);
    expect(await rejectStep(gm.p, claim.id)).toEqual([claim.id]);
    expect(await managerStep(gm.p, claim.id)).toEqual([]);
    expect(await update(accounts.p, claim.id, sql`rejection_reason = 'Changed my mind'`)).toEqual(
      [],
    );
    expect(
      (
        await failure(
          asMigrator(
            (m) => m`update expense_claims set state = 'submitted', rejected_by = null,
                                 rejected_at = null, rejection_reason = null
                               where id = ${claim.id}`,
          ),
        )
      ).code,
    ).toBe('42501');
    expect(await stateOf(claim.id)).toBe('rejected');
  });

  it('only a rejection lets a claim’s receipts go, and nobody marks one by hand', async () => {
    const lineOn = (who: Person, claim: string, receipt: string, released = false) =>
      asPrincipal(who.p, ({ tx }) =>
        tx.execute(sql`insert into expense_lines (id, entity_id, claim_id, category, spent_on,
                         amount, description, receipt_file_id, receipt_released, created_by)
                       values (${newId()}, ${E}, ${claim}, 'fuel', '2032-02-05', '150.00',
                               'security fuel', ${receipt}, ${released}, ${who.p.id})`),
      );
    const releasedOf = async (line: string) => {
      const [row] = await asMigrator(
        (m) => m<{ released: boolean }[]>`
          select receipt_released as released from expense_lines where id = ${line}`,
      );
      return row?.released;
    };
    const claim = await claimOf(claimant);
    const draft = await claimOf(claimant, false);
    // The receipt is on a claim that waits: no second line takes it, marked or not.
    expect((await failure(lineOn(claimant, draft.id, claim.receipt))).code).toBe('23505');
    expect((await failure(lineOn(claimant, draft.id, claim.receipt, true))).code).toBe('42501');
    // Nor does the person or an approver mark the line that has it.
    for (const who of [claimant, gm, lead]) {
      expect(
        (
          await failure(
            asPrincipal(who.p, ({ tx }) =>
              tx.execute(sql`update expense_lines set receipt_released = true
                              where id = ${draft.line}`),
            ),
          )
        ).code,
      ).toBe('42501');
    }
    await managerStep(gm.p, claim.id);
    expect(await releasedOf(claim.line)).toBe(false);
    await rejectStep(gm.p, claim.id);
    expect(await releasedOf(claim.line)).toBe(true);
    expect(await releasedOf(draft.line)).toBe(false);
    // Turned down: the receipt goes on one new line of the person's own draft, and only one.
    await expect(lineOn(claimant, draft.id, claim.receipt)).resolves.toBeDefined();
    const third = await claimOf(claimant, false);
    expect((await failure(lineOn(claimant, third.id, claim.receipt))).code).toBe('23505');
    // The claim turned down keeps it, for those who read the claim.
    for (const reader of [false, true]) {
      expect(await visible(gm.p, 'files', [claim.receipt], reader)).toEqual([claim.receipt]);
    }
  });

  it('a claim is reimbursed only through its month’s run', async () => {
    const claim = await claimOf(claimant);
    await managerStep(gm.p, claim.id);
    await accountsStep(accounts.p, claim.id);
    // The deciders' policy no longer reaches it, and no request role writes the run's columns.
    expect(await update(accounts.p, claim.id, sql`state = 'reimbursed'`)).toEqual([]);
    expect(
      (
        await failure(
          update(
            accounts.p,
            claim.id,
            sql`state = 'reimbursed', reimbursed_at = now(), reimbursement_id = ${newId()}`,
          ),
        )
      ).code,
    ).toBe('42501');
    // Nor the owner without a run.
    expect(
      (
        await failure(
          asMigrator(
            (m) => m`update expense_claims set state = 'reimbursed', reimbursed_at = now()
                               where id = ${claim.id}`,
          ),
        )
      ).code,
    ).toMatch(/^(42501|23514)$/);
    expect(await stateOf(claim.id)).toBe('approved');
  });
});

describe('FN5 job cost entries and runs', () => {
  it('are read only with finance.cost.read, and runs with finance.payment.write, on both pools', async () => {
    const project = await newProject(gm.p.id, claimant.p.id);
    const claim = await claimOf(claimant, true, '150.00', project);
    await managerStep(gm.p, claim.id);
    await accountsStep(accounts.p, claim.id);
    const costed = await asPrincipal(accounts.p, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select app.expense_claim_cost_entries(${claim.id}::uuid) as n`,
      )) as unknown as { n: number }[];
      return rows[0]?.n;
    });
    expect(costed).toBe(1);
    const run = newId();
    // A month is paid once: one drawn blind from 499 met an earlier run's now and then.
    const month = await freeMonth(500, 499);
    await asMigrator(
      (m) => m`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total,
                                                  created_by)
               values (${run}, ${E},
                       (${`${month}-01`}::date + interval '1 month' - interval '1 day')::date,
                       1, 150, ${accounts.p.id})`,
    );
    const [row] = await asMigrator(
      (m) => m<{ id: string }[]>`select id::text as id from job_cost_entries
                                   where ref_type = 'expense_line' and ref_id = ${claim.line}`,
    );
    const cost = row?.id ?? '';
    for (const reader of [false, true]) {
      expect(await visible(accounts.p, 'job_cost_entries', [cost], reader)).toEqual([cost]);
      expect(await visible(executive.p, 'job_cost_entries', [cost], reader)).toEqual([cost]);
      for (const who of [gm.p, lead.p, claimant.p, hr]) {
        expect(await visible(who, 'job_cost_entries', [cost], reader)).toEqual([]);
      }
      expect(await visible(otherCompany, 'job_cost_entries', [cost], reader)).toEqual([]);
      expect(await visible(accounts.p, 'expense_reimbursements', [run], reader)).toEqual([run]);
      for (const who of [gm.p, lead.p, claimant.p, hr, otherCompany]) {
        expect(await visible(who, 'expense_reimbursements', [run], reader)).toEqual([]);
      }
    }
  });

  it('are written by no request role, and never changed', async () => {
    const write = (p: Principal) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into job_cost_entries (id, entity_id, project_id, type, amount,
                         incurred_on, ref_type, ref_id, created_by)
                       values (${newId()}, ${E}, ${newId()}, 'expense', 1, '2032-02-05',
                               'expense_line', ${newId()}, ${p.id})`),
      );
    const run = (p: Principal) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into expense_reimbursements (id, entity_id, month_end, claim_count,
                         total, created_by)
                       values (${newId()}, ${E}, '1200-01-31', 1, 1, ${p.id})`),
      );
    for (const p of [accounts.p, executive.p]) {
      expect((await failure(write(p))).code).toBe('42501');
      expect((await failure(run(p))).code).toBe('42501');
      for (const statement of [
        sql`update job_cost_entries set amount = 1`,
        sql`delete from job_cost_entries`,
        sql`update expense_reimbursements set total = 1`,
        sql`delete from expense_reimbursements`,
      ]) {
        expect((await failure(asPrincipal(p, ({ tx }) => tx.execute(statement)))).code).toBe(
          '42501',
        );
      }
    }
  });

  it('the definers answer only their permission holders', async () => {
    const claim = await claimOf(claimant);
    await managerStep(gm.p, claim.id);
    await accountsStep(accounts.p, claim.id);
    for (const p of [gm.p, lead.p]) {
      expect(
        (
          await failure(
            asPrincipal(p, ({ tx }) =>
              tx.execute(sql`select app.expense_claim_cost_entries(${claim.id}::uuid)`),
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await failure(
            asPrincipal(p, ({ tx }) =>
              tx.execute(
                sql`select * from app.expense_reimburse_month(${E}::smallint, '1200-01-31'::date)`,
              ),
            ),
          )
        ).code,
      ).toBe('42501');
    }
    // Another company's payer reaches nothing of this company.
    expect(
      (
        await failure(
          asPrincipal(otherCompany, ({ tx }) =>
            tx.execute(
              sql`select * from app.expense_reimburse_month(${E}::smallint, '1200-01-31'::date)`,
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    // A month not over, or not a month's last day.
    for (const day of ['2999-12-31', '1200-01-30']) {
      expect(
        (
          await failure(
            asPrincipal(accounts.p, ({ tx }) =>
              tx.execute(
                sql`select * from app.expense_reimburse_month(${E}::smallint, ${day}::date)`,
              ),
            ),
          )
        ).code,
      ).toBe('22023');
    }
  });
});

describe('FN5 the month’s run as app_user', () => {
  it('pays the payer’s own approved claim with the rest of its month', async () => {
    const month = await freeMonth(2000, 25);
    const day = (d: number) => `${month}-${String(d).padStart(2, '0')}T06:00:00Z`;
    const [year = 0, mon = 1] = month.split('-').map(Number);
    const monthEnd = `${month}-${String(new Date(Date.UTC(year, mon, 0)).getUTCDate()).padStart(2, '0')}`;
    // The payer's own claim, approved by two other people; and another person's.
    const own = await claimOf(accounts, true, '150.00', null, day(5));
    expect(await managerStep(gm.p, own.id, at(day(6)))).toEqual([own.id]);
    expect(await accountsStep(accounts2.p, own.id, at(day(7)))).toEqual([own.id]);
    const theirs = await claimOf(claimant, true, '150.00', null, day(5));
    expect(await managerStep(lead.p, theirs.id, at(day(6)))).toEqual([theirs.id]);
    expect(await accountsStep(accounts.p, theirs.id, at(day(7)))).toEqual([theirs.id]);
    const paid = await asPrincipal(accounts.p, async ({ tx }) => {
      return (await tx.execute(
        sql`select reimbursement_id::text as run, claim_id::text as claim
              from app.expense_reimburse_month(${E}::smallint, ${monthEnd}::date)`,
      )) as unknown as { run: string; claim: string }[];
    });
    expect(paid.map((r) => r.claim)).toEqual(expect.arrayContaining([own.id, theirs.id]));
    expect(await stateOf(own.id)).toBe('reimbursed');
    expect(await stateOf(theirs.id)).toBe('reimbursed');
  });
});
