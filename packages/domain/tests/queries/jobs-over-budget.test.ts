import { newId, type ListJobsOverBudgetInput, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
  tierId,
  type MigratorTx,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { overBudget } from '../../src/finance/job-cost';
import { toPaise } from '../../src/money/paise';
import {
  listJobCosts,
  listJobsOverBudget,
  readJobCostSummary,
} from '../../src/queries/finance/job-costs';

/**
 * Jobs over budget (docs/runs/phase7/vs-money.md point 11, read 10): the jobs of a period that used
 * more material than their full budget, by the rule the roll-up's figures give, the furthest over
 * first, with a count that is the rows of every page. Company 3's jobs of March 2097 are this
 * file's own, written straight as the table owner; every amount is a synthetic test value.
 */

const E = 3;
const PERIOD = { from: '2097-03-01', to: '2097-03-31' };
const RUN = testTag(8);

let accounts: Principal;
let accountsOther: Principal;
let exec: Principal;
const account = newId();
/** A customer of company 1 alone, whose orders nobody of company 3 reads. */
const elsewhere = newId();
const made: Record<string, string> = {};

interface JobSpec {
  /** The budget and how many of its items had no cost; none when left out. */
  budget?: [amount: string, uncosted: number];
  /** Material on the order, and on its project when it has one. */
  onOrder?: string[];
  onProject?: string[];
  labour?: string;
  state?: 'confirmed' | 'dispatched' | 'cancelled';
  /** A sale from Tally matched to the order, or one whose match was undone since. */
  sale?: 'matched' | 'undone';
  day?: string;
  customer?: string;
}

/** A matched sale of the order at ₹500.00, or one whose match was undone; triggers are set aside. */
async function sale(tx: MigratorTx, orderId: string, how: 'matched' | 'undone'): Promise<void> {
  const [voucher, link] = [newId(), newId()];
  await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type,
             type_name, voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state,
             state_changed_at, received_at, updated_at)
    values (${voucher}, ${E}, 'Jobs books', ${newId()}, ${voucher}, 1, 'sales', 'sales', ${`JOB/${RUN}`},
            '2097-08-04', 500, false, false, ${tx.json({ ledgerEntries: [], inventoryEntries: [] })},
            ${how === 'matched' ? 'linked' : 'unlinked'}, now(), now(), now())`;
  await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
             sales_order_id, ref_type, ref_id, method, applied, created_by)
    values (${link}, ${E}, ${voucher}, 1, ${orderId}, 'sales_order', ${orderId}, 'manual', 0, ${exec.id})`;
  if (how === 'matched') return;
  await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
             sales_order_id, ref_type, ref_id, applied, reverses_id, undo_reason, created_by)
    values (${newId()}, ${E}, ${voucher}, 2, ${orderId}, 'sales_order', ${orderId}, 0, ${link}, 'unlinked',
            ${exec.id})`;
}

async function job(key: string, spec: JobSpec): Promise<void> {
  const [orderId, projectId] = [newId(), newId()];
  const at = `${spec.day ?? '2097-03-10'}T06:00:00Z`;
  made[key] = orderId;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, cancel_reason, created_by)
        values (${orderId}, ${E}, ${`JOB/${RUN}/${key}`}, '2096-97', ${spec.customer ?? account}, 'farm',
                ${tierId('retail')}, '08', 'intra', ${spec.state ?? 'confirmed'}, 1000, 0, 0, 0, 0, 0,
                1000, ${at}, ${exec.id}, ${spec.state === 'cancelled' ? 'Synthetic' : null}, ${exec.id})`;
      if (spec.sale !== undefined) await sale(tx, orderId, spec.sale);
      if (spec.budget !== undefined) {
        await tx`insert into job_budgets (sales_order_id, entity_id, amount, uncosted_items, taken_at)
          values (${orderId}, ${E}, ${spec.budget[0]}, ${spec.budget[1]}, ${at})`;
      }
      if (spec.onProject !== undefined) {
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, segment,
                   scheme, flow, owner_id, created_by)
          values (${projectId}, ${E}, ${`JOBP/${RUN}/${key}`}, '2096-97', ${orderId}, ${account},
                  'farmer_pumps', 'none', 'standard', ${exec.id}, ${exec.id})`;
      }
      const entry = (type: string, amount: string, project: boolean) =>
        tx`insert into job_cost_entries (id, entity_id, project_id, so_id, type, amount, incurred_on,
                                         ref_type, ref_id, created_by)
           values (${newId()}, ${E}, ${project ? projectId : null}, ${project ? null : orderId}, ${type},
                   ${amount}, '2097-03-11', ${type === 'material' ? 'stock_movement' : 'project_cost_line'},
                   ${newId()}, ${exec.id})`;
      for (const amount of spec.onOrder ?? []) await entry('material', amount, false);
      for (const amount of spec.onProject ?? []) await entry('material', amount, true);
      if (spec.labour !== undefined) await entry('labour', spec.labour, false);
    }),
  );
}

async function remove(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders
                         where entity_id = ${E} and so_no like 'JOB/%' and confirmed_at >= '2097-01-01'`;
      const projects = tx`select id from projects where sales_order_id in (${orders})`;
      await tx`delete from reconciliation_links where sales_order_id in (${orders})`;
      await tx`delete from tally_vouchers where entity_id = ${E} and voucher_no like 'JOB/%'`;
      await tx`delete from job_cost_entries where so_id in (${orders}) or project_id in (${projects})`;
      await tx`delete from job_budgets where sales_order_id in (${orders})`;
      await tx`delete from projects where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where id in (${orders})`;
    }),
  );
}

const over = (who: Principal, input: Partial<ListJobsOverBudgetInput> = {}) =>
  asPrincipal(who, (ctx) => listJobsOverBudget(ctx, { entityId: E, ...PERIOD, ...input }));

/** Every page, two jobs at a time; the counts are the whole list's on each. */
async function everyPage(input: Partial<ListJobsOverBudgetInput> = {}) {
  const items = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await over(accounts, { ...input, limit: 2, cursor });
    items.push(...page.items);
    if (page.nextCursor === null) return { items, jobs: page.jobs, jobsOver: page.jobsOver };
    cursor = page.nextCursor;
  }
}

beforeAll(async () => {
  await remove();
  accounts = await createTestPrincipal('accounts', [E]);
  accountsOther = await createTestPrincipal('accounts', [1]);
  exec = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`Jobs ${RUN}`}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${account}, ${E}, ${exec.id}, ${exec.id})`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${elsewhere}, 'farm', ${`Elsewhere ${RUN} 50% off`}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${elsewhere}, 1, ${exec.id}, ${exec.id})`;
    }),
  );
  await job('order', { budget: ['1000.00', 0], onOrder: ['700.00', '400.00'] });
  await job('project', { budget: ['1000.00', 0], onOrder: ['600.00'], onProject: ['900.00'] });
  await job('tied-a', { budget: ['500.00', 0], onOrder: ['550.00'], state: 'dispatched' });
  await job('tied-b', { budget: ['10.00', 0], onOrder: ['60.00'], day: '2097-03-20' });
  await job('zero', { budget: ['0.00', 0], onOrder: ['5.00'] });
  // Not over: exactly on it, under it, taken back, and past it only with labour.
  await job('exact', { budget: ['1000.00', 0], onOrder: ['1000.00'] });
  await job('under', { budget: ['1000.00', 0], onOrder: ['10.00'] });
  await job('returned', { budget: ['1000.00', 0], onOrder: ['1500.00', '-600.00'] });
  await job('labour', { budget: ['1000.00', 0], onOrder: ['900.00'], labour: '5000.00' });
  // Never over: no budget, and a budget some of whose items had no cost.
  await job('none', { onOrder: ['9999.00'] });
  await job('partial', { budget: ['100.00', 1], onOrder: ['9999.00'] });
  // Over, and of another month.
  await job('hidden', {
    budget: ['1.00', 0],
    onOrder: ['900.00'],
    day: '2097-06-02',
    customer: elsewhere,
  });
  // Cancelled before anything was spent or invoiced, and cancelled after a cost or a sale.
  await job('kept', { budget: ['100.00', 0], onOrder: ['40.00'], day: '2097-08-01' });
  await job('dropped', { day: '2097-08-03', budget: ['91000.00', 0], state: 'cancelled' });
  await job('dropped-undone', {
    day: '2097-08-03',
    budget: ['91000.00', 0],
    state: 'cancelled',
    sale: 'undone',
  });
  await job('dropped-spent', {
    day: '2097-08-03',
    budget: ['1000.00', 0],
    state: 'cancelled',
    labour: '20.00',
  });
  await job('dropped-project', { day: '2097-08-03', state: 'cancelled', onProject: ['30.00'] });
  await job('dropped-sold', { day: '2097-08-03', state: 'cancelled', sale: 'matched' });
  await job('april', { budget: ['1.00', 0], onOrder: ['900.00'], day: '2097-04-02' });
});
afterAll(async () => {
  await remove();
  await closeDb();
});

const keysOf = (items: readonly { orderId: string }[]) =>
  items.map((i) => Object.keys(made).find((k) => made[k] === i.orderId) ?? i.orderId);

describe('a cancelled order', () => {
  const AUGUST = { from: '2097-08-01', to: '2097-08-31' };
  const left = ['dropped-project', 'dropped-sold', 'dropped-spent', 'kept'];

  it('is no job without a cost and a revenue, in the list, the counts and the totals alike', async () => {
    const list = await asPrincipal(accounts, (ctx) =>
      listJobCosts(ctx, { entityId: E, ...AUGUST }),
    );
    expect(keysOf(list.items).sort()).toEqual(left);
    expect((await over(accounts, AUGUST)).jobs).toBe(left.length);
    // The ₹91,000.00 set aside for each of the two that never began is in no total.
    for (const by of ['company', 'segment', 'engineer'] as const) {
      const { total } = await asPrincipal(accounts, (ctx) =>
        readJobCostSummary(ctx, { entityId: E, ...AUGUST, by }),
      );
      expect({ by, jobs: total.jobs, budget: total.budget }).toEqual({
        by,
        jobs: left.length,
        budget: '1100.00',
      });
    }
  });

  it('that cost something or was invoiced stays, by its state', async () => {
    const list = await asPrincipal(accounts, (ctx) =>
      listJobCosts(ctx, { entityId: E, ...AUGUST, state: 'cancelled' }),
    );
    expect(keysOf(list.items).sort()).toEqual(left.slice(0, 3));
    expect(list.items.every((job) => job.state === 'cancelled')).toBe(true);
  });
});

describe('listJobsOverBudget', () => {
  it('lists the jobs past their budget, the furthest first, and counts exactly them', async () => {
    const { items, jobs, jobsOver } = await everyPage();
    expect(keysOf(items).slice(0, 2)).toEqual(['project', 'order']);
    expect(keysOf(items).slice(2, 4).sort()).toEqual(['tied-a', 'tied-b']);
    expect(keysOf(items).slice(4)).toEqual(['zero']);
    expect(items.map((i) => i.rollup.variance)).toEqual([
      '500.00',
      '100.00',
      '50.00',
      '50.00',
      '5.00',
    ]);
    expect(jobsOver).toBe(items.length);
    // Every job of the period, over or not.
    expect(jobs).toBe(11);
  });

  it('is the rule the roll-up gives, job by job, over the whole period', async () => {
    const all = await asPrincipal(accounts, (ctx) => listJobCosts(ctx, { entityId: E, ...PERIOD }));
    expect(all.items).toHaveLength(11);
    const byRule = all.items.filter((i) =>
      overBudget({
        budgetIncomplete: i.rollup.budgetIncomplete,
        variance: i.rollup.variance === null ? null : toPaise(i.rollup.variance),
      }),
    );
    const { items } = await everyPage();
    expect(keysOf(items).sort()).toEqual(keysOf(byRule).sort());
    // The same row in either list.
    for (const item of items) expect(all.items).toContainEqual(item);
  });

  it('leaves a job without a full budget out of the list and the count', async () => {
    const { items } = await everyPage();
    expect(keysOf(items)).not.toContain('none');
    expect(keysOf(items)).not.toContain('partial');
  });

  it('keeps to the period and the filters, the counts with it', async () => {
    const dispatched = await everyPage({ state: 'dispatched' });
    expect(keysOf(dispatched.items)).toEqual(['tied-a']);
    expect(dispatched).toMatchObject({ jobs: 1, jobsOver: 1 });
    const pumps = await everyPage({ segment: 'farmer_pumps' });
    expect(keysOf(pumps.items)).toEqual(['project']);
    expect(pumps).toMatchObject({ jobs: 1, jobsOver: 1 });
    const april = await over(accounts, { from: '2097-04-01', to: '2097-04-30' });
    expect(keysOf(april.items)).toEqual(['april']);
    const none = await over(accounts, { from: '2097-05-01', to: '2097-05-31' });
    expect(none).toMatchObject({ items: [], jobs: 0, jobsOver: 0, nextCursor: null });
  });

  it('finds jobs by part of the order’s number or of the customer’s name, the counts with them', async () => {
    const tied = await everyPage({ q: `${RUN}/TIED` });
    expect(keysOf(tied.items).sort()).toEqual(['tied-a', 'tied-b']);
    expect(tied).toMatchObject({ jobs: 2, jobsOver: 2 });
    // Every job of the customer, those not over counted among them.
    expect(await over(accounts, { q: `jobs ${RUN.toLowerCase()}` })).toMatchObject({
      jobs: 11,
      jobsOver: 5,
    });
    const listed = (who: Principal, q: string, period = PERIOD, cursor?: string) =>
      asPrincipal(who, (ctx) =>
        listJobCosts(ctx, { entityId: E, ...period, q, limit: 1, ...(cursor && { cursor }) }),
      );
    // The search goes with the list to its next page.
    const first = await listed(accounts, `${RUN}/tied`);
    expect(first.nextCursor).not.toBeNull();
    const second = await listed(accounts, `${RUN}/tied`, PERIOD, first.nextCursor ?? '');
    expect(keysOf([...first.items, ...second.items]).sort()).toEqual(['tied-a', 'tied-b']);
    expect(second.nextCursor).toBeNull();
    // A wildcard stands for itself.
    for (const q of ['%%', `${RUN}_tied`]) {
      expect((await listed(accounts, q)).items).toEqual([]);
      expect(await over(accounts, { q })).toMatchObject({ jobs: 0, jobsOver: 0 });
    }
    await expect(listed(accounts, 'x')).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('finds nothing of an order the reader may not see, by its number or its customer', async () => {
    const june = { from: '2097-06-01', to: '2097-06-30' };
    // The customer is company 1's alone, so the order is nobody's to read here.
    for (const q of [`Elsewhere ${RUN}`, `${RUN}/hidden`]) {
      expect(await over(accounts, { ...june, q })).toMatchObject({
        items: [],
        jobs: 0,
        jobsOver: 0,
      });
    }
    // Once the customer is this company's too, both find it; a percent sign is a percent sign.
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
                 values (${newId()}, ${elsewhere}, ${E}, ${exec.id}, ${exec.id})`,
    );
    for (const q of [`Elsewhere ${RUN} 50% off`, `${RUN}/hidden`]) {
      expect(keysOf((await over(accounts, { ...june, q })).items)).toEqual(['hidden']);
    }
    expect((await over(accounts, { ...june, q: `Elsewhere%${RUN}` })).items).toEqual([]);
  });

  it('is refused in another company and without finance.cost.read', async () => {
    expect((await over(exec)).jobsOver).toBe(5);
    await expect(over(accountsOther)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(over(accounts, { entityId: 1 })).rejects.toMatchObject({ code: 'forbidden' });
    for (const role of ['general_manager', 'sales_team_lead', 'tele_caller_lc'] as const) {
      await expect(over(await createTestPrincipal(role, [E]))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(over(principalFor('agent:chief', [E]))).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});
