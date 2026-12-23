// A payment's customer (docs/runs/phase7/fu-joined-customers.md). Payments are an append-only
// ledger: a payment is its order's customer's, and only joining that customer into another, or
// undoing the join, changes whose it is. Read from the catalogue, so a role, a grant or a function
// added later fails here, and then tried: every column, every role, and a real join and undo.
import { newId, type Principal, ROLE_KEYS, type RoleKey } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  seedCustomerPair,
} from '../../src/testing';

afterAll(closeDb);

const JOIN = 'app.merge_customers';
const UNDO = 'app.unmerge_customers';

let exec: Principal;
let pair: Awaited<ReturnType<typeof seedCustomerPair>>;
let payment: string;

type Row = Record<string, unknown>;

async function paymentRow(): Promise<Row> {
  const [found] = await asMigrator(
    (m) => m<{ row: Row }[]>`select to_jsonb(p) as row from payments p where p.id = ${payment}`,
  );
  return found?.row ?? {};
}

/** The SQLSTATE a statement of the tables' owner fails with, or that it changed something. */
const asOwner = (statement: string, inMerge: boolean): Promise<string> =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      if (inMerge) await tx`select set_config('app.customer_merge', ${newId()}, true)`;
      await tx.unsafe(statement);
      return 'changed';
    }),
  ).catch((e: unknown) => (e as { code?: string }).code ?? String(e));

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  pair = await seedCustomerPair();
  payment = pair.merged.rows.payments?.[0] ?? '';
});

describe('who could change a payment’s customer, from the catalogue', () => {
  it('no role but the tables’ owner may change, remove or empty payments', async () => {
    const rows = await asMigrator(
      (m) => m<{ role: string }[]>`
        select r.rolname as role from pg_roles r
         where not r.rolsuper and r.rolname <> 'pg_write_all_data'
           and r.oid <> (select c.relowner from pg_class c where c.oid = 'public.payments'::regclass)
           and (has_any_column_privilege(r.oid, 'public.payments', 'UPDATE')
                or has_table_privilege(r.oid, 'public.payments', 'DELETE')
                or has_table_privilege(r.oid, 'public.payments', 'TRUNCATE'))
         order by 1`,
    );
    expect(rows.map((r) => r.role)).toEqual([]);
  });

  it('nor any column a payment’s customer follows: the order’s, and its lead’s', async () => {
    // Every column a change of which reaches payments.account_id, key by key ON UPDATE CASCADE.
    const follows = await asMigrator(
      (m) => m<{ name: string; roles: string[] }[]>`
        with recursive followed(rel, att) as (
          select a.attrelid, a.attnum from pg_attribute a
           where a.attrelid = 'public.payments'::regclass and a.attname = 'account_id'
          union
          select c.confrelid, t.a
            from followed f
            join pg_constraint c on c.conrelid = f.rel and c.contype = 'f' and c.confupdtype = 'c'
            cross join lateral unnest(c.conkey) with ordinality k(a, n)
            join lateral unnest(c.confkey) with ordinality t(a, n) on t.n = k.n
           where k.a = f.att)
        select f.rel::regclass || '.' || a.attname as name,
               array(select r.rolname::text from pg_roles r
                      where not r.rolsuper and r.rolname <> 'pg_write_all_data'
                        and r.oid <> (select c.relowner from pg_class c where c.oid = f.rel)
                        and has_column_privilege(r.oid, f.rel, f.att, 'UPDATE')
                      order by 1) as roles
          from followed f
          join pg_attribute a on a.attrelid = f.rel and a.attnum = f.att
         order by 1`,
    );
    expect(follows).toEqual([
      { name: 'opportunities.account_id', roles: [] },
      { name: 'payments.account_id', roles: [] },
      { name: 'sales_orders.account_id', roles: [] },
    ]);
  });

  it('and nobody holds Postgres’s own role that writes every table', async () => {
    const holders = await asMigrator(
      (m) => m<{ role: string }[]>`
        select r.rolname as role from pg_roles r
         where not r.rolsuper and r.rolname <> 'pg_write_all_data'
           and pg_has_role(r.oid, 'pg_write_all_data', 'MEMBER')
         order by 1`,
    );
    expect(holders).toEqual([]);
  });

  it('no function but the join and its undo moves an order or its lead to another customer', async () => {
    const functions = await asMigrator(
      (m) => m<{ fn: string; src: string }[]>`
        select n.nspname || '.' || p.proname as fn, p.prosrc as src
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('app', 'public') order by 1`,
    );
    const code = functions.map((f) => ({ fn: f.fn, src: f.src.replace(/--.*$/gm, '') }));
    const named = (pattern: RegExp) => code.filter((f) => pattern.test(f.src)).map((f) => f.fn);
    // The setting the guards ask for is given by the two alone.
    expect(named(/set_config\(\s*'app\.customer_merge'/i)).toEqual([JOIN, UNDO]);
    // Nothing changes or removes a payment itself; the order's key carries the customer to it.
    expect(named(/\bupdate\s+(only\s+)?(public\.)?payments\b/i)).toEqual([]);
    expect(named(/\bdelete\s+from\s+(only\s+)?(public\.)?payments\b/i)).toEqual([]);
    const moves = (table: string) =>
      new RegExp(
        String.raw`\bupdate\s+(only\s+)?(public\.)?${table}\b[^;]*?(\bset|,)\s*account_id\s*=`,
        'i',
      );
    expect(named(moves('sales_orders'))).toEqual([JOIN, UNDO]);
    expect(named(moves('opportunities'))).toEqual([JOIN, UNDO]);
  });

  it('the guard runs on every change and removal of a payment, whoever makes it', async () => {
    const triggers = await asMigrator(
      (m) => m<{ name: string; enabled: string; def: string }[]>`
        select t.tgname as name, t.tgenabled as enabled, pg_get_triggerdef(t.oid) as def
          from pg_trigger t
         where t.tgrelid = 'public.payments'::regclass and t.tgname = 'payments_append_only'`,
    );
    expect(triggers).toEqual([
      {
        name: 'payments_append_only',
        enabled: 'O',
        def: expect.stringMatching(
          /BEFORE DELETE OR UPDATE ON public\.payments FOR EACH ROW EXECUTE FUNCTION app\.payments_append_only\(\)/,
        ) as string,
      },
    ]);
  });
});

describe('what changes when it is tried', () => {
  it.each(ROLE_KEYS)('%s cannot, even with the setting a join gives', async (role: RoleKey) => {
    // Not stored: another suite counts the agents the seed makes.
    const who = principalFor(role, [1]);
    for (const statement of [
      sql`update payments set account_id = ${pair.kept.accountId}::uuid where id = ${payment}::uuid`,
      sql`update sales_orders set account_id = ${pair.kept.accountId}::uuid where id = ${pair.merged.orderId}::uuid`,
      sql`update opportunities set account_id = ${pair.kept.accountId}::uuid where id = ${pair.merged.leadId}::uuid`,
      sql`delete from payments where id = ${payment}::uuid`,
    ]) {
      const code = await asPrincipal(who, async ({ tx }) => {
        await tx.execute(sql`select set_config('app.customer_merge', ${newId()}, true)`);
        await tx.execute(statement);
        return 'changed';
      }).catch((e: unknown) => (e as { cause?: { code?: string } }).cause?.code ?? String(e));
      expect(code).toBe('42501');
    }
  });

  it('nothing but the customer, column by column, with a join’s setting and without it', async () => {
    const columns = await asMigrator(
      (m) => m<{ name: string; type: string }[]>`
        select a.attname as name, format_type(a.atttypid, null) as type from pg_attribute a
         where a.attrelid = 'public.payments'::regclass and a.attnum > 0 and not a.attisdropped
         order by a.attnum`,
    );
    /** A value of the column's type that is never the one it holds. */
    const other = (name: string, type: string): string => {
      switch (type) {
        case 'uuid':
          return `'${newId()}'`;
        case 'text':
          return `coalesce("${name}", '') || 'x'`;
        case 'numeric':
        case 'smallint':
        case 'integer':
          return `coalesce("${name}", 0) + 1`;
        case 'date':
          return `coalesce("${name}", current_date) + 1`;
        case 'timestamp with time zone':
          return `coalesce("${name}", now()) + interval '1 day'`;
        default:
          throw new Error(`give a payment's ${name} (${type}) another value here`);
      }
    };
    const was = await paymentRow();
    expect(columns.length).toBe(Object.keys(was).length);
    for (const { name, type } of columns) {
      const change = `"${name}" = ${other(name, type)}`;
      const statement = `update payments set ${change} where id = '${payment}'`;
      expect(await asOwner(statement, false), `${name}, outside a join`).toBe('42501');
      if (name === 'account_id') continue;
      expect(await asOwner(statement, true), `${name}, in a join`).toBe('42501');
      expect(
        await asOwner(
          `update payments set account_id = '${pair.kept.accountId}', ${change} where id = '${payment}'`,
          true,
        ),
        `${name} beside the customer, in a join`,
      ).toBe('42501');
    }
    // The customer alone passes the guard in a join, and still only to the order's own customer.
    expect(
      await asOwner(
        `update payments set account_id = '${pair.kept.accountId}' where id = '${payment}'`,
        true,
      ),
    ).toBe('23503');
    expect(await asOwner(`delete from payments where id = '${payment}'`, true)).toBe('42501');
    expect(await paymentRow()).toEqual(was);
  });

  it('a join changes its customer alone, and the undo puts exactly that back', async () => {
    const was = await paymentRow();
    expect(was.account_id).toBe(pair.merged.accountId);
    const merge = newId();
    const call = (statement: ReturnType<typeof sql>) =>
      asPrincipal(exec, async ({ tx }) => {
        const [row] = (await tx.execute(statement)) as unknown as { r: { status: string } }[];
        const [setting] = (await tx.execute(
          sql`select coalesce(current_setting('app.customer_merge', true), '') as v`,
        )) as unknown as { v: string }[];
        return { status: row?.r.status, setting: setting?.v };
      });
    // The setting is taken off again before the function answers, so nothing after it may change.
    expect(
      await call(
        sql`select app.merge_customers(${merge}::uuid, ${pair.kept.accountId}::uuid,
              ${pair.merged.accountId}::uuid, 1::smallint, null::uuid) as r`,
      ),
    ).toEqual({ status: 'merged', setting: '' });
    expect(await paymentRow()).toEqual({ ...was, account_id: pair.kept.accountId });
    expect(await call(sql`select app.unmerge_customers(${merge}::uuid) as r`)).toEqual({
      status: 'undone',
      setting: '',
    });
    expect(await paymentRow()).toEqual(was);
  });
});
