// FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05). Over the role × company
// fixture's rows of each company (the dealer order's budget, FN5's expense entry, and the entry
// FN6's trigger wrote for the labour charge on the owner's project): a budget and a job cost entry
// are read only with finance.cost.read for the company, on both pools, by no agent; no request
// role writes either, or calls a writer; neither changes once written.
import { hasGrant, ROLE_KEYS, type Principal, type RoleKey } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  principalFor,
  removeEntityMatrixFixture,
  withoutContext,
} from '../../src/testing/index';

const P = ENTITY_MATRIX_FIXTURE_PREFIX;
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const per = (e: number, offset: number): string => id((e << 8) | offset);
const OWNER = id(0x0001);
const dealerOrder = (e: number) => per(e, 0x32);
const project = (e: number) => per(e, 0x90);
const costLine = (e: number) => per(e, 0xa2);

beforeAll(async () => {
  await removeEntityMatrixFixture();
  await entityMatrixFixture();
});

afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

type Pool = 'app_user' | 'app_reader';
const POOLS: Pool[] = ['app_user', 'app_reader'];

interface Seen {
  budgets: string[];
  entries: string[];
}

async function visible(principal: Principal, pool: Pool): Promise<Seen> {
  return withRequestContext(
    principal,
    {},
    async ({ tx }) => {
      const budgets = (await tx.execute(
        sql`select sales_order_id::text as id from job_budgets
             where sales_order_id::text like ${`${P}%`} order by 1`,
      )) as unknown as { id: string }[];
      const entries = (await tx.execute(
        sql`select ref_id::text as id from job_cost_entries
             where ref_type = 'project_cost_line' and project_id::text like ${`${P}%`} order by 1`,
      )) as unknown as { id: string }[];
      return { budgets: budgets.map((r) => r.id), entries: entries.map((r) => r.id) };
    },
    { reader: pool === 'app_reader' },
  );
}

const actingAs = (role: RoleKey, e: number): Principal => principalFor(role, [e], { id: OWNER });

describe('the trigger on J6’s charges', () => {
  it('wrote the fixture’s labour charge as its project’s labour entry, as the table owner sees it', async () => {
    for (const e of ALL_ENTITY_IDS) {
      const rows = await asMigrator(
        (m) => m<{ type: string; amount: string; project: string; so: string | null }[]>`
          select type, amount::text as amount, project_id::text as project, so_id::text as so
            from job_cost_entries
           where ref_type = 'project_cost_line' and ref_id = ${costLine(e)}`,
      );
      expect(rows).toEqual([{ type: 'labour', amount: '100.00', project: project(e), so: null }]);
    }
  });
});

describe('every role acting in one company reads budgets and job costs only with finance.cost.read, on both pools', () => {
  describe.each(ROLE_KEYS)('%s', (role) => {
    it.each(ALL_ENTITY_IDS)('acting in company %i', async (e) => {
      const reads = hasGrant(principalFor(role).permissions, 'finance.cost.read', 'entity');
      const want: Seen = {
        budgets: reads ? [dealerOrder(e)] : [],
        entries: reads ? [costLine(e)] : [],
      };
      for (const pool of POOLS) {
        expect({ pool, seen: await visible(actingAs(role, e), pool) }).toEqual({
          pool,
          seen: want,
        });
      }
    });
  });

  it('reads nothing without a request context', async () => {
    for (const table of ['job_budgets', 'job_cost_entries']) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });
});

describe('job_budgets and job_cost_entries: written by their triggers alone, never changed', () => {
  it('give no request role a write on either table', async () => {
    const rows = await withoutContext<{ role: string; tbl: string; priv: string }>(sql`
      select r.role, t.tbl, p.priv
        from unnest(array['app_user', 'app_reader', 'readonly_reporter', 'auth_service',
                          'outbox_publisher', 'webhook_receiver']) r(role)
       cross join unnest(array['job_budgets', 'job_cost_entries']) t(tbl)
       cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p(priv)
       where has_table_privilege(r.role, t.tbl, p.priv)`);
    expect(rows).toEqual([]);
  });

  it('let no request role call a writer, the budget or the backfill', async () => {
    const rows = await withoutContext<{ fn: string; role: string }>(sql`
      select p.oid::regprocedure::text as fn, r.role
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       cross join unnest(array['public', 'app_user', 'app_reader', 'readonly_reporter']) r(role)
       where n.nspname = 'app'
         and p.proname in ('job_cost_entry_add', 'job_cost_from_movement', 'job_cost_from_charge',
                           'job_cost_from_warranty', 'warranty_claim_order', 'job_budget_take',
                           'job_budget_on_confirm', 'job_costs_backfill')
         and has_function_privilege(r.role, p.oid, 'EXECUTE')`);
    expect(rows).toEqual([]);
    const [count] = await withoutContext<{ n: number }>(sql`
      select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app'
         and p.proname in ('job_cost_entry_add', 'job_cost_from_movement', 'job_cost_from_charge',
                           'job_cost_from_warranty', 'warranty_claim_order', 'job_budget_take',
                           'job_budget_on_confirm', 'job_costs_backfill')`);
    expect(count?.n).toBe(8);
  });

  it('refuse a change or a removal even by the table owner', async () => {
    await expect(
      asMigrator(
        (m) => m`update job_budgets set amount = amount where sales_order_id = ${dealerOrder(1)}`,
      ),
    ).rejects.toThrow();
    await expect(
      asMigrator((m) => m`delete from job_budgets where sales_order_id = ${dealerOrder(1)}`),
    ).rejects.toThrow();
    await expect(
      asMigrator((m) => m`update job_cost_entries set amount = 2 where ref_id = ${costLine(1)}`),
    ).rejects.toThrow();
  });

  it('refuse an entry of zero', async () => {
    await expect(
      asMigrator(
        (
          m,
        ) => m`insert into job_cost_entries (id, entity_id, so_id, type, amount, incurred_on, ref_type,
                   ref_id, created_by)
          values (${per(1, 0xfe)}, 1, ${dealerOrder(1)}, 'other', 0, '2098-01-01', 'manual',
                  ${per(1, 0xfe)}, ${OWNER})`,
      ),
    ).rejects.toThrow(/job_cost_entries_amount_check/);
  });
});
