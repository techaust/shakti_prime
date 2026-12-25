import { hasGrant, newId, type Principal, type RoleKey } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RequestContext } from '../../src/index';
import { withRequestContext } from '../../src/index';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  principalFor,
  ROLE_SEED,
  tierId,
  withoutContext,
} from '../../src/testing/index';

/**
 * An order's money is read with `finance.read` over the order, and `app.order_finance_readable()`
 * says whether a person holds it. The policies of the tables below ask the same of a set the
 * planner can see into, `app.finance_readable_orders`, never the function row by row
 * (docs/04-architecture-appendix/finance.md), so this suite holds them to the function: for every role in every company, as the order's owner, as a member of
 * the owner's team, as someone else and with no team, each table shows exactly the rows whose
 * order the function allows, no more and no fewer, on both pools. It compares every row of the
 * tables, with orders of its own of every shape in every company, and says itself which of those
 * a scope reads, so the function and the policies cannot be wrong together.
 */

const TABLES = [
  'payment_milestones',
  'proformas',
  'reconciliation_links',
  'payments',
  'order_money_settlements',
  'order_goods_credited',
] as const;
type Table = (typeof TABLES)[number];

/** Whom an order's lead, or a dealer's relationship, belongs to. */
type Holder = 'me' | 'other' | 'none';
type Source =
  | 'lead'
  /** The order's lead belongs to another company: the lead still says who reads it. */
  | 'lead_elsewhere'
  | 'lead_archived'
  /** The order names a lead that is gone: whoever reads the whole company reads it, no one else. */
  | 'lead_gone'
  | 'dealer'
  /** Someone else's dealer here, and in another company mine (ADR 0008): only what is here counts. */
  | 'dealer_shared'
  /** A dealer with no relationship in the order's company, who is mine in another: nobody reads it. */
  | 'dealer_elsewhere'
  /** A dealer with no relationship in any company: nobody reads it. */
  | 'dealer_unlinked';
/** `owner` and `team` hold the lead, or the dealer's relationship in the order's company. */
interface Shape {
  source: Source;
  owner: Holder;
  team: Holder;
}
const READ_BY_NOBODY: readonly Source[] = ['dealer_elsewhere', 'dealer_unlinked'];
const HOLDERS: readonly [Holder, Holder][] = [
  ['me', 'me'],
  ['me', 'other'],
  ['me', 'none'],
  ['other', 'me'],
  ['other', 'other'],
  ['none', 'me'],
  ['none', 'none'],
];
const SHAPES: readonly Shape[] = [
  ...HOLDERS.map(([owner, team]): Shape => ({ source: 'lead', owner, team })),
  ...HOLDERS.map(([owner, team]): Shape => ({ source: 'dealer', owner, team })),
  { source: 'lead_elsewhere', owner: 'me', team: 'me' },
  { source: 'lead_archived', owner: 'me', team: 'me' },
  { source: 'lead_gone', owner: 'none', team: 'none' },
  { source: 'dealer_shared', owner: 'other', team: 'other' },
  { source: 'dealer_elsewhere', owner: 'none', team: 'none' },
  { source: 'dealer_unlinked', owner: 'none', team: 'none' },
];
/** The orders of the shapes above that whoever reads a whole company reads in it. */
const READABLE_SHAPES = SHAPES.filter((s) => !READ_BY_NOBODY.includes(s.source)).length;

const ID = 'f19a0000-0000-7000-8000-';
/** The fixture's ids: a company, a shape and a kind of row each have their own. */
const id = (entity: number, shape: number, kind: number): string =>
  ID + [entity, shape, kind].map((n) => n.toString(16).padStart(4, '0')).join('');
const ORDER = 1;
const LEAD = 2;
const ACCOUNT = 3;

const ME = `${ID}ffff00000001`;
const OTHER = `${ID}ffff00000002`;
const myTeam = (entity: number): string => id(entity, 0xfff, 1);
const otherTeam = (entity: number): string => id(entity, 0xfff, 2);
/** Another company than the order's, for what a lead or a dealer is there. */
const elsewhere = (entity: number): number => (entity % ALL_ENTITY_IDS.length) + 1;

async function removeOwn(): Promise<void> {
  const like = `${ID}%`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (const table of [...TABLES, 'sales_orders', 'opportunities', 'account_entities']) {
        await tx`delete from ${tx(table)} where id::text like ${like}`;
      }
      await tx`delete from accounts where id::text like ${like}`;
      await tx`delete from teams where id::text like ${like}`;
      await tx`delete from principals where id::text like ${like}`;
    }),
  );
}

/**
 * Orders of every shape in every company, each with one row in each table. Written with the
 * triggers off, so an order of a lead names a quote that is not there and the rows name vouchers
 * that are not; nothing here reads those.
 */
async function writeOwn(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into principals (id, kind, display_name) values
        (${ME}, 'user', 'finance readable me'), (${OTHER}, 'user', 'finance readable other')`;
      const [stage] = await tx<{ id: string; pipeline_id: string }[]>`
        select s.id, s.pipeline_id from pipeline_stages s join pipelines p on p.id = s.pipeline_id
         where p.entity_id is null order by p.key, s.position limit 1`;
      if (stage === undefined) throw new Error('no pipeline is seeded');
      for (const e of ALL_ENTITY_IDS) {
        await tx`insert into teams (id, entity_id, name) values
          (${myTeam(e)}, ${e}, 'finance readable mine'), (${otherTeam(e)}, ${e}, 'finance readable other')`;
        for (const [s, shape] of SHAPES.entries()) {
          const [order, lead, account] = [id(e, s, ORDER), id(e, s, LEAD), id(e, s, ACCOUNT)];
          const owner = { me: ME, other: OTHER, none: null }[shape.owner];
          const team = { me: myTeam(e), other: otherTeam(e), none: null }[shape.team];
          const fromLead = shape.source.startsWith('lead');
          await tx`insert into accounts (id, type, name, created_by)
            values (${account}, ${fromLead ? 'farm' : 'dealer'}, ${`FR ${e.toString()}/${s.toString()}`}, ${ME})`;
          if (shape.source === 'dealer' || shape.source === 'dealer_shared') {
            await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
              values (${id(e, s, 4)}, ${account}, ${e}, ${owner}, ${team}, ${ME})`;
          }
          if (shape.source === 'dealer_shared' || shape.source === 'dealer_elsewhere') {
            // Mine there by owner and by the team I act in here, so either would show if it counted.
            await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
              values (${id(e, s, 7)}, ${account}, ${elsewhere(e)}, ${ME}, ${myTeam(e)}, ${ME})`;
          }
          if (fromLead) {
            // The customer's relationship is someone else's: a lead's order goes by its lead.
            await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
              values (${id(e, s, 4)}, ${account}, ${e}, ${OTHER}, ${otherTeam(e)}, ${ME})`;
            if (shape.source !== 'lead_gone') {
              await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id,
                  archived_at, created_by)
                values (${lead}, ${shape.source === 'lead_elsewhere' ? elsewhere(e) : e}, ${account},
                  ${stage.pipeline_id}, ${stage.id}, ${owner}, ${team},
                  ${shape.source === 'lead_archived' ? new Date() : null}, ${ME})`;
            }
          }
          await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id,
              account_type, tier_id, place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by,
              subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
            values (${order}, ${e}, ${`FR/${e.toString()}/${s.toString()}`}, '2098-99', ${fromLead ? id(e, s, 5) : null},
              ${fromLead ? lead : null}, ${account}, ${fromLead ? 'farm' : 'dealer'}, ${tierId('dealer')}, '08',
              'intra', 'confirmed', now(), ${ME}, 100, 0, 0, 0, 0, 0, 100, ${ME})`;
          await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
              due_rule, state, created_by)
            values (${id(e, s, 0x10)}, ${e}, ${order}, 1, 'full', 'Full payment', 100, 'on_confirmation',
              'pending', ${ME})`;
          await tx`insert into proformas (id, entity_id, proforma_no, fy, sales_order_id, place_of_supply_state,
              supply_kind, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
            values (${id(e, s, 0x11)}, ${e}, ${`FR/PI/${s.toString()}`}, '2098-99', ${order}, '08', 'intra',
              100, 0, 0, 0, 0, 0, 100, ${ME})`;
          await tx`insert into reconciliation_links (id, entity_id, tally_voucher_id, voucher_alter_id,
              sales_order_id, ref_type, ref_id, method, applied, created_by)
            values (${id(e, s, 0x12)}, ${e}, ${id(e, s, 6)}, 1, ${order}, 'sales_order', ${order}, 'manual',
              100, ${ME})`;
          await tx`insert into payments (id, entity_id, account_id, sales_order_id, payment_milestone_id,
              tally_voucher_id, reconciliation_link_id, source, amount, paid_on, created_by)
            values (${id(e, s, 0x13)}, ${e}, ${account}, ${order}, ${id(e, s, 0x10)}, ${id(e, s, 6)},
              ${id(e, s, 0x12)}, 'tally_receipt', 100, '2098-04-01', ${ME})`;
          await tx`insert into order_money_settlements (id, entity_id, sales_order_id, amount, note, created_by)
            values (${id(e, s, 0x14)}, ${e}, ${order}, 1, 'settled in the fixture', ${ME})`;
          await tx`insert into order_goods_credited (id, entity_id, sales_order_id, return_id, amount, created_by)
            values (${id(e, s, 0x15)}, ${e}, ${order}, ${id(e, s, 0x16)}, 1, ${ME})`;
        }
      }
    }),
  );
}

interface MoneyRow {
  id: string;
  entity_id: number;
  order_id: string;
}

/** Every row of each table as the table owner reads it. */
let all: Record<Table, MoneyRow[]>;
let orderIds: string[];

beforeAll(async () => {
  await removeOwn();
  await writeOwn();
  all = await asMigrator(async (m) => {
    const out = {} as Record<Table, MoneyRow[]>;
    for (const table of TABLES) {
      out[table] = [
        ...(await m<MoneyRow[]>`select id, entity_id, sales_order_id as order_id from ${m(table)}`),
      ];
    }
    return out;
  });
  orderIds = [...new Set(TABLES.flatMap((t) => all[t].map((r) => r.order_id)))].sort();
});

afterAll(async () => {
  await removeOwn();
  await closeDb();
});

/** The ids each table shows the request, and the orders the function allows it. */
async function observe(ctx: RequestContext) {
  const allowed = (await ctx.tx.execute(sql`
    select o.id from unnest(${`{${orderIds.join(',')}}`}::uuid[]) as o(id)
     where app.order_finance_readable(o.id)`)) as unknown as { id: string }[];
  const shown = {} as Record<Table, string[]>;
  for (const table of TABLES) {
    const rows = (await ctx.tx.execute(
      sql`select id from ${sql.identifier(table)}`,
    )) as unknown as { id: string }[];
    shown[table] = rows.map((r) => r.id).sort();
  }
  return { allowed: new Set(allowed.map((r) => r.id)), shown };
}

/** The fixture's own orders the scope reads in a company, by the rule and by neither function. */
function ownReadable(who: Principal, entity: number): string[] {
  const holds = (scope: 'own' | 'team' | 'entity') =>
    hasGrant(who.permissions, 'finance.read', scope);
  return SHAPES.flatMap((shape, s) => {
    const owned = shape.owner === 'me' && who.id === ME;
    const teams = shape.team === 'me' && who.teamId === myTeam(entity);
    const reads =
      !READ_BY_NOBODY.includes(shape.source) &&
      (holds('entity') || (holds('team') && teams) || (holds('own') && owned));
    return reads ? [id(entity, s, ORDER)] : [];
  });
}

const ROLES: RoleKey[] = ROLE_SEED.map((r) => r.key);

/** Every way the matrix acts: the order's owner in their team, a team mate, and neither. */
function actors(role: RoleKey, entity: number): { as: string; who: Principal }[] {
  return [
    { as: 'the owner', who: principalFor(role, [entity], { id: ME, teamId: myTeam(entity) }) },
    { as: 'the owner, no team', who: principalFor(role, [entity], { id: ME }) },
    { as: 'a team mate', who: principalFor(role, [entity], { teamId: myTeam(entity) }) },
    { as: 'someone else', who: principalFor(role, [entity]) },
  ];
}

async function problemsOf(who: Principal, label: string, reader: boolean): Promise<unknown[]> {
  const { allowed, shown } = await withRequestContext(who, {}, observe, { reader });
  const problems: unknown[] = [];
  for (const table of TABLES) {
    const expected = all[table]
      .filter((r) => who.entityIds.includes(r.entity_id) && allowed.has(r.order_id))
      .map((r) => r.id)
      .sort();
    if (JSON.stringify(shown[table]) !== JSON.stringify(expected)) {
      problems.push({ label, reader, table, expected, shown: shown[table] });
    }
  }
  const own = [...allowed].filter((o) => o.startsWith(ID)).sort();
  const byRule = who.entityIds.flatMap((e) => ownReadable(who, e)).sort();
  if (JSON.stringify(own) !== JSON.stringify(byRule)) {
    problems.push({ label, reader, function: own, rule: byRule });
  }
  return problems;
}

describe('the money of an order shows exactly where app.order_finance_readable() allows it', () => {
  it('reads each scope apart: a company, a team and one’s own orders', async () => {
    const seen = async (role: RoleKey) => {
      const who = principalFor(role, [1], { id: ME, teamId: myTeam(1) });
      const { shown } = await withRequestContext(who, {}, observe);
      return shown.payments.filter((p) => p.startsWith(ID)).length;
    };
    // Of the seven holders of a lead and of a dealer: all, the five of mine or my team, my three;
    // and my leads of another company and archived, to all three. The company alone reads the order
    // whose lead is gone and the shared dealer's, whom someone else holds here.
    expect(await seen('accounts')).toBe(14 + 4);
    expect(await seen('sales_team_lead')).toBe(10 + 2);
    expect(await seen('tele_caller_lc')).toBe(6 + 2);
    expect(await seen('store_manager')).toBe(0);
  });

  it.each(ROLES)('%s, in every company, on both pools', async (role) => {
    const problems: unknown[] = [];
    for (const entity of ALL_ENTITY_IDS) {
      for (const { as, who } of actors(role, entity)) {
        for (const reader of [false, true]) {
          problems.push(
            ...(await problemsOf(who, `${as} in company ${entity.toString()}`, reader)),
          );
        }
      }
    }
    // One request for every company at once, in one of their teams.
    const everywhere = principalFor(role, ALL_ENTITY_IDS, { id: ME, teamId: myTeam(1) });
    problems.push(...(await problemsOf(everywhere, 'the owner in every company', true)));
    expect(problems).toEqual([]);
  });
});

describe('app.finance_readable_orders, the set the policies ask', () => {
  it('names the orders the function allows, and only their ids', async () => {
    // Every order of the company acted in, whoever wrote it, and this suite's own of the others.
    const orders = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from sales_orders where entity_id = 2 or id::text like ${`${ID}%`}`,
    );
    const ids = `{${orders.map((r) => r.id).join(',')}}`;
    const problems: unknown[] = [];
    for (const role of ROLES) {
      for (const { as, who } of actors(role, 2)) {
        const [row] = (await withRequestContext(who, {}, (ctx) =>
          ctx.tx.execute(sql`
            with allowed as (select o.id from unnest(${ids}::uuid[]) as o(id)
                              where app.order_finance_readable(o.id))
            select (select count(*)::int from allowed) as allowed,
                   (select count(*)::int from app.finance_readable_orders) as named,
                   (select count(*)::int from (table allowed intersect
                                               table app.finance_readable_orders) b) as both`),
        )) as unknown as { allowed: number; named: number; both: number }[];
        if (row === undefined || row.allowed !== row.named || row.both !== row.named) {
          problems.push({ role, as, ...row });
        }
      }
    }
    expect(problems).toEqual([]);
    const columns = await asMigrator(
      (m) => m<{ attname: string }[]>`
        select attname from pg_attribute
         where attrelid = 'app.finance_readable_orders'::regclass and attnum > 0`,
    );
    expect(columns.map((c) => c.attname)).toEqual(['id']);
  });

  it('is read by the two request roles and the backup alone, written by none', async () => {
    const holders = (privileges: string) =>
      asMigrator(
        (m) => m<{ rolname: string }[]>`
          select r.rolname from pg_roles r, pg_class c
           where c.oid = 'app.finance_readable_orders'::regclass
             and not r.rolsuper and not pg_has_role(r.oid, c.relowner, 'MEMBER')
             -- The platform's own roles that read or write every table there is.
             and not pg_has_role(r.oid, 'pg_read_all_data', 'MEMBER')
             and not pg_has_role(r.oid, 'pg_write_all_data', 'MEMBER')
             and has_table_privilege(r.oid, c.oid, ${privileges})
           order by r.rolname`,
      ).then((rows) => rows.map((r) => r.rolname));
    // The backup's login reads every table by its default privileges (docs/05-database.md §3).
    expect(await holders('select')).toEqual(['app_backup', 'app_reader', 'app_user']);
    expect(await holders('insert, update, delete, truncate')).toEqual([]);
    const [view] = await asMigrator(
      (m) => m<{ options: string[] }[]>`
        select reloptions as options from pg_class
         where oid = 'app.finance_readable_orders'::regclass`,
    );
    expect(view?.options).toEqual(['security_barrier=true']);
  });

  it('is what the read policies ask, none of them the function row by row', async () => {
    const policies = await asMigrator(
      (m) => m<{ tablename: string; qual: string }[]>`
        select tablename, qual from pg_policies
         where schemaname = 'public' and cmd = 'SELECT' and tablename = any (${[...TABLES]})
         order by tablename`,
    );
    expect(policies.map((p) => p.tablename)).toEqual([...TABLES].sort());
    for (const { qual } of policies) {
      expect(qual).toContain('finance_readable_orders');
      expect(qual).not.toContain('order_finance_readable');
    }
  });
});

describe('it fails closed', () => {
  const READABLE = sql`app.finance_readable_orders`;
  const counts = async (ctx: RequestContext): Promise<number[]> => {
    const out: number[] = [];
    for (const table of [...TABLES.map((t) => sql.identifier(t)), READABLE]) {
      const [row] = (await ctx.tx.execute(
        sql`select count(*)::int as n from ${table}`,
      )) as unknown as { n: number }[];
      out.push(row?.n ?? -1);
    }
    return out;
  };

  it('shows nothing with no context at all', async () => {
    for (const table of [...TABLES.map((t) => sql.identifier(t)), READABLE]) {
      const [row] = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${table}`,
      );
      expect(row?.n).toBe(0);
    }
  });

  it.each([
    ['a scope the matrix does not know', 'app.permissions', 'finance.read:everyone,finance.read'],
    ['no permission', 'app.permissions', ''],
    ['no person', 'app.user_id', ''],
    ['no company setting', 'app.entity_ids', ''],
    ['an empty list of companies', 'app.entity_ids', '{}'],
  ])('shows nothing with %s', async (_what, setting, value) => {
    const who = principalFor('executive', ALL_ENTITY_IDS, { id: ME, teamId: myTeam(1) });
    for (const reader of [false, true]) {
      const [before, after] = await withRequestContext(
        who,
        { requestId: newId() },
        async (ctx) => {
          const holding = await counts(ctx);
          await ctx.tx.execute(sql`select set_config(${setting}, ${value}, true)`);
          return [holding, await counts(ctx)];
        },
        { reader },
      );
      expect(Math.min(...before)).toBeGreaterThanOrEqual(READABLE_SHAPES * ALL_ENTITY_IDS.length);
      expect(after).toEqual([...TABLES, 'orders'].map(() => 0));
    }
  });
});
