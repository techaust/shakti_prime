import {
  AGENT_ROLE_KEYS,
  newId,
  STAFF_ROLE_KEYS,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  isPersonOwn,
  principalFor,
  sweepPrincipals,
  SWEEP_POOLS,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * The definers that give a dispatcher an order without its price (docs/07-security.md §3.2): who
 * may call them, and that no column they answer could carry money, a lead, a quote or a customer's
 * record. What they answer, role by role and company by company, is in
 * packages/domain/tests/queries/orders-without-prices.test.ts.
 */

const E = 1;
const DISPATCHERS: readonly RoleKey[] = [
  'executive',
  'general_manager',
  'inventory_manager',
  'project_manager',
];

const CALLS: Record<string, SQL> = {
  orders: sql`select * from app.orders_without_prices(array[${newId()}]::uuid[])`,
  lines: sql`select * from app.order_lines_without_prices(${newId()}::uuid)`,
  page: sql`select * from app.order_page_without_prices(null, null, false, null, null, null, 5)`,
  search: sql`select * from app.order_search_without_prices('SO/', 5)`,
  view: sql`select * from app.order_view_without_prices('all', null, null, false, null, null, null, null, 5)`,
  counts: sql`select * from app.order_view_counts_without_prices(null, null, false, null, null)`,
  history: sql`select * from app.order_history_without_prices(${newId()}::uuid)`,
  account: sql`select * from app.account_orders_without_prices(${E}::smallint, ${newId()}::uuid, 5)`,
};

/**
 * The principal with a row of its own kind, which "a person" is asked of: without one every caller
 * is refused, and a refusal would say nothing of the permission.
 */
async function known(principal: Principal): Promise<Principal> {
  await asMigrator(
    (m) => m`insert into principals (id, kind, display_name)
      values (${principal.id}, ${principal.kind}, ${`test ${principal.roleKey}`})
      on conflict (id) do nothing`,
  );
  return principal;
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'answered';
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return (cause as { code?: string }).code ?? String(cause);
  }
}

const call = (who: Principal, pool: (typeof SWEEP_POOLS)[number], statement: SQL) =>
  codeOf(asPrincipalOn(who, pool, ({ tx }) => tx.execute(statement)));

describe('the definers of an order without its price', () => {
  it('answer the people who dispatch for a company, and refuse everyone else, on both pools', async () => {
    const swept = sweepPrincipals(E, ['executive', 'inventory_manager']);
    const sizing = swept.find((c) => c.label === 'agent:sizing');
    if (sizing === undefined) throw new Error('agent:sizing is not swept');
    const { permissions } = principalFor('inventory_manager', [E]);
    const callers = [
      ...swept,
      { label: 'system:tally_connector', principal: principalFor('system:tally_connector', [E]) },
      // An agent given the grant itself, which none holds: refused for not being a person.
      { label: 'agent with the grant', principal: { ...sizing.principal, permissions } },
    ];
    const labels = callers.map((c) => c.label);
    for (const role of [...STAFF_ROLE_KEYS, ...AGENT_ROLE_KEYS]) expect(labels).toContain(role);
    // The agents have their seeded rows.
    for (const { principal } of callers) if (principal.kind !== 'agent') await known(principal);
    for (const { label, principal } of callers) {
      const expected =
        isPersonOwn(principal) && DISPATCHERS.includes(principal.roleKey) ? 'answered' : '42501';
      for (const pool of SWEEP_POOLS) {
        for (const [name, statement] of Object.entries(CALLS)) {
          expect({ label, pool, name, got: await call(principal, pool, statement) }).toEqual({
            label,
            pool,
            name,
            got: expected,
          });
        }
      }
    }
  });

  it('refuse a connection with no request, and answer no order to a request of no company', async () => {
    for (const statement of Object.values(CALLS)) {
      expect(await codeOf(withoutContext(statement))).toBe('42501');
    }
    const nowhere = await createTestPrincipal('inventory_manager', []);
    for (const [name, statement] of Object.entries(CALLS)) {
      if (name === 'counts') continue; // One row, each count 0.
      const rows = await asPrincipalOn(nowhere, 'app_user', ({ tx }) => tx.execute(statement));
      expect({ name, rows: [...(rows as unknown as unknown[])] }).toEqual({ name, rows: [] });
    }
  });

  it('take at most 500 orders at once', async () => {
    const ids = sql.join(
      Array.from({ length: 501 }, () => sql`${newId()}::uuid`),
      sql`, `,
    );
    expect(
      await call(
        await createTestPrincipal('inventory_manager', [E]),
        'app_user',
        sql`select * from app.orders_without_prices(array[${ids}])`,
      ),
    ).toBe('22023');
  });

  it('answer these columns and no other', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; columns: string[]; definer: boolean; config: string[] }[]>`
        select p.proname as name, p.prosecdef as definer, p.proconfig as config,
               coalesce((select array_agg(n order by i)
                           from unnest(p.proargnames, p.proargmodes) with ordinality a(n, mode, i)
                          where mode = 't'), '{}') as columns
          from pg_proc p
         where p.pronamespace = 'app'::regnamespace and p.proname like '%\\_without\\_prices'
         order by 1`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.name, r.columns]))).toEqual({
      account_orders_without_prices: [],
      order_history_without_prices: ['what', 'happened_at', 'by_id', 'number'],
      order_lines_without_prices: [
        'line_id',
        'line_position',
        'item_id',
        'kit_id',
        'sku',
        'description',
        'unit',
        'qty',
      ],
      order_page_without_prices: ['order_id', 'created_at'],
      order_search_without_prices: [],
      order_view_counts_without_prices: ['attention', 'on_the_way', 'delivered', 'all_orders'],
      order_view_without_prices: [
        'order_id',
        'entity_id',
        'so_no',
        'state',
        'customer_name',
        'wait',
        'since',
        'created_at',
      ],
      orders_without_prices: [
        'order_id',
        'entity_id',
        'so_no',
        'state',
        'customer_name',
        'address',
        'village',
        'tehsil',
        'district',
        'pin',
        'created_at',
        'credit_held',
        'short_of_stock',
      ],
    });
    for (const row of rows) {
      expect(row.definer, row.name).toBe(true);
      expect(row.config, row.name).toContain('search_path=""');
    }
  });

  it('are nobody else’s to run, and the check they share is no request role’s', async () => {
    const rows = await asMigrator(
      (m) => m<{ fn: string; role: string }[]>`
        select p.proname as fn, r.rolname as role
          from pg_proc p
          cross join pg_roles r
         where p.pronamespace = 'app'::regnamespace
           and (p.proname like '%\\_without\\_prices' or p.proname in ('order_dispatcher_entities', 'order_wait', 'order_person_reads'))
           and r.rolname in ('app_user', 'app_reader', 'readonly_reporter', 'app_outbox')
           and has_function_privilege(r.oid, p.oid, 'EXECUTE')
         order by 1, 2`,
    );
    const both = (fn: string) => [
      { fn, role: 'app_reader' },
      { fn, role: 'app_user' },
    ];
    expect([...rows]).toEqual([
      ...both('account_orders_without_prices'),
      ...both('order_history_without_prices'),
      ...both('order_lines_without_prices'),
      ...both('order_page_without_prices'),
      ...both('order_search_without_prices'),
      ...both('order_view_counts_without_prices'),
      ...both('order_view_without_prices'),
      ...both('orders_without_prices'),
    ]);
  });
});
