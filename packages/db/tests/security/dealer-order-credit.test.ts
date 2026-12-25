import { newId, serializeGrants, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tierId } from '../../seeds/price-tiers';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  isPersonOwn,
  principalFor,
  sweepPrincipals,
  SWEEP_POOLS,
  withoutContext,
} from '../../src/testing/index';

/**
 * `app.dealer_order_credit()`: a dealer's limit and dues for the person who may make the dealer's
 * order (docs/07-security.md §3.2). Every role, two companies, a dealer both share, an agent, a
 * voice session and no request at all; and the same figures as `app.dealer_credit_position()`,
 * whose rule both call.
 */

const E = 4;
const OTHER = 3;
/** The archived price list the orders name; it prices nothing. */
const LIST = '01990000-0000-7000-8000-000000ac0001';

interface Figures {
  credit_limit: string | null;
  credit_days: number | null;
  outstanding: string;
  confirmed_unpaid: string;
  oldest_unpaid_invoice_date: string | null;
  oldest_unpaid_invoice_no: string | null;
}

const COLUMNS = sql`credit_limit::numeric(14, 2)::text as credit_limit, credit_days,
  outstanding::numeric(14, 2)::text as outstanding,
  confirmed_unpaid::numeric(14, 2)::text as confirmed_unpaid,
  oldest_unpaid_invoice_date::text as oldest_unpaid_invoice_date, oldest_unpaid_invoice_no`;

const ask = (entityId: number, account: string) =>
  sql`select ${COLUMNS} from app.dealer_order_credit(${entityId}::smallint, ${account}::uuid)`;
const position = (entityId: number, account: string) =>
  sql`select ${COLUMNS} from app.dealer_credit_position(${entityId}::smallint, ${account}::uuid, null)`;

let team: string;
let otherTeam: string;
let lc: Principal;
let colleague: Principal;
let exec: Principal;
/** The LC's dealer, a colleague's of another team, one shared by both companies and others. */
const dealers = { own: '', theirs: '', shared: '', retired: '', elsewhere: '' };
let household: string;

const made: string[] = [];

/** The columns a definer refused with, or its rows. */
async function answer(
  who: Principal,
  pool: (typeof SWEEP_POOLS)[number],
  account: string,
  entityId = E,
): Promise<Figures[] | string> {
  try {
    const rows = await asPrincipalOn(who, pool, ({ tx }) => tx.execute(ask(entityId, account)));
    return [...(rows as unknown as Figures[])];
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return (cause as { code?: string }).code ?? String(cause);
  }
}

/** Whether the answer gives figures, gives none, or refuses the caller. */
const kindOf = (got: Figures[] | string) =>
  typeof got === 'string' ? got : got.length === 1 ? 'figures' : 'none';

async function customer(
  type: 'dealer' | 'household',
  relations: { entityId: number; owner: Principal; teamId: string | null }[],
): Promise<string> {
  const id = newId();
  made.push(id);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${id}, ${type}, 'Order credit customer', ${exec.id})`;
      for (const { entityId, owner, teamId } of relations) {
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
          values (${newId()}, ${id}, ${entityId}, ${owner.id}, ${teamId}, ${exec.id})`;
      }
    }),
  );
  return id;
}

async function enter(
  account: string,
  entityId: number,
  figures: { limit: string; days: number; owed: string; invoice?: string },
): Promise<void> {
  await asMigrator(async (m) => {
    await m`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_by)
      values (${newId()}, ${entityId}, ${account}, ${figures.limit}, ${figures.days}, ${exec.id})`;
    await m`insert into dealer_outstanding (id, entity_id, account_id, outstanding, as_of,
              oldest_unpaid_invoice_date, oldest_unpaid_invoice_no, entered_by)
      values (${newId()}, ${entityId}, ${account}, ${figures.owed}, '2026-04-02',
              ${figures.invoice === undefined ? null : '2026-03-01'}, ${figures.invoice ?? null}, ${exec.id})`;
  });
}

/** An order of the dealer, confirmed after the figures were entered unless it is a draft. */
async function order(account: string, entityId: number, state: string, total: string) {
  const confirmed = state === 'draft' ? null : new Date();
  await asMigrator(
    (m) => m`insert into sales_orders (id, entity_id, so_no, fy, account_id, tier_id, price_list_id,
        place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, subtotal, cgst, sgst,
        igst, tax_total, round_off, grand_total, created_by)
      values (${newId()}, ${entityId}, ${`DOCR/${newId()}`}, '2098-99', ${account}, ${tierId('dealer')},
              ${LIST}, '08', 'intra', ${state}, ${confirmed}, ${confirmed === null ? null : exec.id},
              ${total}, 0, 0, 0, 0, 0, ${total}, ${exec.id})`,
  );
}

beforeAll(async () => {
  team = await createTestTeam(E, 'order credit team');
  otherTeam = await createTestTeam(E, 'order credit other team');
  exec = await createTestPrincipal('executive');
  lc = await createTestPrincipal('tele_caller_lc', [E], { teamId: team });
  colleague = await createTestPrincipal('tele_caller_lc', [E], { teamId: otherTeam });
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
             values (${LIST}, ${tierId('dealer')}, ${E}, 9317, '2090-01-01', now()) on conflict (id) do nothing`,
  );
  const mine = { entityId: E, owner: lc, teamId: team };
  const theirs = { entityId: E, owner: colleague, teamId: otherTeam };
  dealers.own = await customer('dealer', [mine]);
  dealers.theirs = await customer('dealer', [theirs]);
  dealers.shared = await customer('dealer', [
    mine,
    { entityId: OTHER, owner: colleague, teamId: null },
  ]);
  dealers.retired = await customer('dealer', [mine]);
  dealers.elsewhere = await customer('dealer', [{ entityId: OTHER, owner: lc, teamId: null }]);
  household = await customer('household', [mine]);
  await enter(dealers.own, E, { limit: '50000.00', days: 30, owed: '12000.50', invoice: 'INV/7' });
  await enter(dealers.shared, E, { limit: '70000.00', days: 15, owed: '700.00' });
  await enter(dealers.shared, OTHER, { limit: '99.00', days: 5, owed: '33.00' });
  await order(dealers.own, E, 'confirmed', '2500.00');
  await order(dealers.own, E, 'draft', '9999.00');
  await order(dealers.shared, OTHER, 'confirmed', '44.00');
  await asMigrator((m) => m`update accounts set archived_at = now() where id = ${dealers.retired}`);
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const orders = tx`select id from sales_orders where price_list_id = ${LIST}`;
      // A confirmed order's budget, taken by its trigger, names the order.
      await tx`delete from job_budgets where sales_order_id in (${orders})`;
      await tx`delete from sales_orders where price_list_id = ${LIST}`;
      await tx`delete from dealer_terms where account_id in ${tx(made)}`;
      await tx`delete from dealer_outstanding where account_id in ${tx(made)}`;
    }),
  );
  await closeDb();
});

describe('app.dealer_order_credit()', () => {
  it('gives the limit, the days, what is owed, the confirmed orders and the oldest invoice, and no more', async () => {
    const got = await answer(lc, 'app_user', dealers.own);
    expect(got).toEqual([
      {
        credit_limit: '50000.00',
        credit_days: 30,
        outstanding: '12000.50',
        confirmed_unpaid: '2500.00',
        oldest_unpaid_invoice_date: '2026-03-01',
        oldest_unpaid_invoice_no: 'INV/7',
      },
    ]);
    const [shape] = await asMigrator(
      (m) => m<{ columns: string[] }[]>`
        select proargnames[pronargs + 1:] as columns from pg_proc
         where oid = 'app.dealer_order_credit(smallint,uuid)'::regprocedure`,
    );
    expect(shape?.columns).toEqual([
      'credit_limit',
      'credit_days',
      'outstanding',
      'confirmed_unpaid',
      'oldest_unpaid_invoice_date',
      'oldest_unpaid_invoice_no',
    ]);
  });

  it('answers each role for the dealers it may make an order for, on both pools', async () => {
    const at = (key: Parameters<typeof principalFor>[0], teamId?: string) =>
      createTestPrincipal(key, [E], teamId === undefined ? {} : { teamId });
    const store = await at('store_manager', team);
    const storeDealer = await customer('dealer', [{ entityId: E, owner: store, teamId: team }]);
    const rows: [string, Principal, Record<string, string>][] = [
      ['executive', exec, { own: 'figures', theirs: 'figures', store: 'figures' }],
      [
        'general_manager',
        await at('general_manager'),
        { own: 'figures', theirs: 'figures', store: 'figures' },
      ],
      [
        'sales_team_lead',
        await at('sales_team_lead', team),
        { own: 'figures', theirs: 'none', store: 'figures' },
      ],
      ['tele_caller_lc', lc, { own: 'figures', theirs: 'none', store: 'none' }],
      ['store_manager', store, { own: 'none', theirs: 'none', store: 'figures' }],
      ...(await Promise.all(
        (
          [
            'tele_caller_cc',
            'inventory_manager',
            'project_manager',
            'field_engineer',
            'accounts',
            'hr_admin',
          ] as const
        ).map(async (key): Promise<[string, Principal, Record<string, string>]> => [
          key,
          await at(key, team),
          { own: '42501', theirs: '42501', store: '42501' },
        ]),
      )),
    ];
    for (const pool of SWEEP_POOLS) {
      for (const [role, who, expected] of rows) {
        const got = {
          own: kindOf(await answer(who, pool, dealers.own)),
          theirs: kindOf(await answer(who, pool, dealers.theirs)),
          store: kindOf(await answer(who, pool, storeDealer)),
        };
        expect({ pool, role, got }).toEqual({ pool, role, got: expected });
      }
    }
  });

  it('asks both rights over the dealer, whichever of the two a customised role holds more widely', async () => {
    const scoped = (create: 'own' | 'entity', read: 'own' | 'entity'): Principal => ({
      ...lc,
      permissions: [
        { key: 'sales.order.create', scope: create },
        { key: 'crm.account.read', scope: read },
      ],
    });
    expect(kindOf(await answer(scoped('own', 'entity'), 'app_user', dealers.theirs))).toBe('none');
    expect(kindOf(await answer(scoped('entity', 'own'), 'app_user', dealers.theirs))).toBe('none');
    expect(kindOf(await answer(scoped('entity', 'entity'), 'app_user', dealers.theirs))).toBe(
      'figures',
    );
  });

  it('refuses every agent, the platform, a voice session and an agent given the grants', async () => {
    const { permissions } = principalFor('executive', [E]);
    const swept = sweepPrincipals(E, ['executive', 'sales_team_lead', 'tele_caller_lc']).filter(
      (c) => !isPersonOwn(c.principal),
    );
    const callers = [
      ...swept,
      ...swept.map((c) => ({
        label: `${c.label} with every grant`,
        principal: { ...c.principal, permissions },
      })),
    ];
    // A voice session acts as its person, whose own row says they are a person.
    for (const { principal } of callers) {
      if (principal.kind === 'agent') continue;
      await asMigrator(
        (m) => m`insert into principals (id, kind, display_name)
          values (${principal.id}, ${principal.kind === 'voice_session' ? 'user' : principal.kind}, 'order credit caller')
          on conflict (id) do nothing`,
      );
    }
    expect(callers.length).toBeGreaterThan(15);
    for (const pool of SWEEP_POOLS) {
      for (const { label, principal } of callers) {
        const got = kindOf(await answer(principal, pool, dealers.own));
        expect({ label, pool, got }).toEqual({ label, pool, got: '42501' });
      }
    }
  });

  it('gives nothing for a customer who is no dealer, an archived one, one of another company or none', async () => {
    for (const account of [household, dealers.retired, dealers.elsewhere, newId()]) {
      for (const who of [lc, exec]) {
        // The Executive acts here for company 4 alone, as the form's request does.
        const caller = { ...who, entityIds: [E] };
        expect(kindOf(await answer(caller, 'app_user', account))).toBe('none');
      }
    }
  });

  it('gives a dealer two companies share by the company asked, and only to whoever sells to them there', async () => {
    const [here] = (await answer(lc, 'app_reader', dealers.shared)) as Figures[];
    expect(here).toMatchObject({
      credit_limit: '70000.00',
      outstanding: '700.00',
      confirmed_unpaid: '0.00',
    });
    const [there] = (await answer(exec, 'app_reader', dealers.shared, OTHER)) as Figures[];
    expect(there).toMatchObject({
      credit_limit: '99.00',
      outstanding: '33.00',
      confirmed_unpaid: '44.00',
    });
    // The same person acting for both companies: the dealer is a colleague's in the other one.
    const both = await createTestPrincipal('tele_caller_lc', [OTHER, E]);
    const asLc = { ...both, id: lc.id };
    expect(kindOf(await answer(asLc, 'app_user', dealers.shared, E))).toBe('figures');
    expect(kindOf(await answer(asLc, 'app_user', dealers.shared, OTHER))).toBe('none');
  });

  it('refuses a company outside the request, and a connection with no request', async () => {
    expect(kindOf(await answer(lc, 'app_user', dealers.shared, OTHER))).toBe('42501');
    await expect(withoutContext(ask(E, dealers.own))).rejects.toMatchObject({
      cause: { code: '42501' },
    });
    const nowhere = { ...lc, entityIds: [] };
    expect(kindOf(await answer(nowhere, 'app_user', dealers.own))).toBe('42501');
  });

  it('gives nothing to a person who reads the dealer through a lead alone, as the order would be refused', async () => {
    const dealer = await customer('dealer', [{ entityId: E, owner: colleague, teamId: otherTeam }]);
    const stage = await asMigrator(
      (m) => m<{ id: string; pipeline_id: string }[]>`
        select id, pipeline_id from pipeline_stages where archived_at is null order by position limit 1`,
    );
    const lead = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${lead}, ${E}, ${dealer}, ${stage[0]?.pipeline_id ?? ''}, ${stage[0]?.id ?? ''}, ${lc.id}, ${team}, ${lc.id})`,
    );
    const seen = await asPrincipal(lc, ({ tx }) =>
      tx.execute(sql`select 1 from accounts where id = ${dealer}`),
    );
    expect(seen).toHaveLength(1);
    expect(kindOf(await answer(lc, 'app_user', dealer))).toBe('none');
    await asMigrator((m) => m`update opportunities set archived_at = now() where id = ${lead}`);
  });

  it('gives the figures app.dealer_credit_position() gives, entered by hand', async () => {
    for (const account of [dealers.own, dealers.shared, dealers.theirs]) {
      const [rule] = (await asPrincipal(exec, ({ tx }) =>
        tx.execute(position(E, account)),
      )) as unknown as Figures[];
      expect(await answer(exec, 'app_user', account)).toEqual([rule]);
    }
  });

  it('gives the figures app.dealer_credit_position() gives, from the dealer’s ledger in Tally', async () => {
    const accounts = principalFor('accounts', [E]);
    // Within one transaction, rolled back: a synced company's books with the dealer's ledger and
    // two sales, asked as the request settings of Accounts and then of the LC.
    const seen: { rule?: Figures; mine?: Figures } = {};
    await asMigrator((m) =>
      m
        .begin(async (tx) => {
          const connector = newId();
          const company = `Order credit books ${newId()}`;
          await tx`insert into principals (id, kind, display_name)
            values (${connector}, 'system', 'order credit connector')`;
          await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
            values (${connector}, 'order credit', ${tx.json({ keyId: 'local', iv: 'aXY=', tag: 'dGFn', data: 'ZGF0YQ==' })}, 'ab12', ${exec.id})`;
          await tx`insert into tally_cursors (id, entity_id, tally_company, last_alter_id, connector_id)
            values (${newId()}, ${E}, ${company}, 9, ${connector})`;
          const name = `Order credit dealer ${newId()}`;
          await tx`update accounts set name = ${name} where id = ${dealers.own}`;
          await tx`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id,
                     name, parent, opening_balance, closing_balance, as_of, received_at, updated_at)
            values (${newId()}, ${E}, ${company}, ${connector}, ${newId()}, 1, ${name},
                    'Sundry Debtors', 0, -8000.25, '2026-05-01', now(), now())`;
          for (const [no, day, amount] of [
            ['T/1', '2026-04-10', '6000.00'],
            ['T/2', '2026-04-20', '5000.00'],
          ] as const) {
            await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id,
                type, type_name, voucher_no, voucher_date, party_name, amount, is_cancelled, is_optional,
                payload_json, state, state_changed_at, received_at, updated_at)
              values (${newId()}, ${E}, ${company}, ${connector}, ${newId()}, 1, 'sales', 'Sales', ${no},
                ${day}, ${name}, ${amount}, false, false, '{}'::jsonb, 'received', now(), now(), now())`;
          }
          const as = (who: Principal) =>
            tx`select set_config('app.user_id', ${who.id}, true),
                      set_config('app.entity_ids', ${`{${E.toString()}}`}, true),
                      set_config('app.role', ${who.roleKey}, true),
                      set_config('app.team_id', ${who.teamId ?? ''}, true),
                      set_config('app.permissions', ${serializeGrants(who.permissions)}, true)`;
          const columns = tx`credit_limit::numeric(14, 2)::text as credit_limit, credit_days,
            outstanding::numeric(14, 2)::text as outstanding,
            confirmed_unpaid::numeric(14, 2)::text as confirmed_unpaid,
            oldest_unpaid_invoice_date::text as oldest_unpaid_invoice_date, oldest_unpaid_invoice_no`;
          await as(accounts);
          const [rule] = await tx<Figures[]>`
            select ${columns} from app.dealer_credit_position(${E}::smallint, ${dealers.own}::uuid, null)`;
          await as(lc);
          const [mine] = await tx<Figures[]>`
            select ${columns} from app.dealer_order_credit(${E}::smallint, ${dealers.own}::uuid)`;
          Object.assign(seen, { rule, mine });
          throw new Error('rolled back');
        })
        .catch((e: unknown) => {
          if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
        }),
    );
    expect(seen.mine).toEqual(seen.rule);
    expect(seen.mine).toEqual({
      credit_limit: '50000.00',
      credit_days: 30,
      outstanding: '8000.25',
      confirmed_unpaid: '2500.00',
      oldest_unpaid_invoice_date: '2026-04-10',
      oldest_unpaid_invoice_no: 'T/1',
    });
  });

  it('keeps the figures’ helper to the definers alone', async () => {
    const roles = ['app_user', 'app_reader', 'readonly_reporter', 'auth_service'];
    const rows = await asMigrator(
      (m) => m<{ role: string; helper: boolean; credit: boolean }[]>`
        select r.rolname as role,
               has_function_privilege(r.rolname, 'app.dealer_credit_figures(smallint,uuid,uuid)', 'execute') as helper,
               has_function_privilege(r.rolname, 'app.dealer_order_credit(smallint,uuid)', 'execute') as credit
          from pg_roles r where r.rolname = any(${roles}) order by 1`,
    );
    expect(rows).toEqual([
      { role: 'app_reader', helper: false, credit: true },
      { role: 'app_user', helper: false, credit: true },
      { role: 'auth_service', helper: false, credit: false },
      { role: 'readonly_reporter', helper: false, credit: false },
    ]);
  });
});
