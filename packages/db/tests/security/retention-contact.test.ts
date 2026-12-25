import type postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { asMigrator, closeDb } from '../../src/testing';
import { NOT_A_CUSTOMER, RETENTION_CONTACT } from '../../src/testing';

afterAll(closeDb);

/**
 * The clean-up of old customers removes the details of those nobody had contact with for the
 * retention period, so a source of contact it does not know of costs a live customer their details.
 * Every table that holds a customer and a date is on one list, `RETENTION_CONTACT`, which says of
 * each date whether it counts and why; a new table, or a new date, fails here until somebody
 * decides. `app.retention_contact()` asks of exactly the dates that count.
 */

const LIST = 'packages/db/src/testing/retention-contact.ts';

type Sql = postgres.Sql | postgres.TransactionSql;

/**
 * Every table with a customer and a date, and its date columns in order. A table has a customer
 * when it is one of the customer's own, refers to one, has a column named as one, or has an
 * action's input or an index that finds the customer inside a document.
 */
const tablesWithCustomerAndDate = (sql: Sql) =>
  sql<{ name: string; dates: string[] }[]>`
    with t as (
      select c.oid, c.relname::text as name
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition),
    own as (
      select unnest(array['accounts', 'contacts', 'contact_phones', 'customer_sites', 'opportunities',
                          'whatsapp_threads']) as name),
    dated as (
      select t.oid, t.name,
             array(select a.attname::text from pg_attribute a
                    where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
                      and a.atttypid = any (array['timestamptz'::regtype, 'timestamp'::regtype,
                                                  'date'::regtype])
                    order by a.attname::text collate "C") as dates
        from t)
    select d.name, d.dates
      from dated d
     where cardinality(d.dates) > 0
       and (d.name in (select o.name from own o)
            or exists (select 1 from pg_constraint k
                         join pg_class to_table on to_table.oid = k.confrelid
                        where k.conrelid = d.oid and k.contype = 'f'
                          and to_table.relname::text in (select o.name from own o))
            or exists (select 1 from pg_attribute a
                        where a.attrelid = d.oid and a.attnum > 0 and not a.attisdropped
                          and (a.attname ~ '(^|_)(account|customer|contact|opportunity|lead|thread|subject|aggregate|created)_id$'
                               or (a.attname = 'input_json' and a.atttypid = 'jsonb'::regtype)))
            or exists (select 1 from pg_index i
                        where i.indrelid = d.oid
                          and pg_get_indexdef(i.indexrelid)
                              ~ '->> ''(accountId|contactId|opportunityId|threadId)'''))
     order by d.name collate "C"`;

/** The tables nobody has decided on, and the dates of the others that are on neither list. */
function undecided(tables: readonly { name: string; dates: string[] }[]): string[] {
  return tables.flatMap(({ name, dates }) => {
    if (name in NOT_A_CUSTOMER) return [];
    const entry = RETENTION_CONTACT[name];
    if (entry === undefined) return [name];
    const known = new Set([...entry.counts, ...entry.ignores]);
    return dates.filter((d) => !known.has(d)).map((d) => `${name}.${d}`);
  });
}

describe('what counts as contact with a customer', () => {
  it('every table with a customer and a date says whether it counts, and why', async () => {
    const tables = await asMigrator((m) => tablesWithCustomerAndDate(m));
    expect(tables.length).toBeGreaterThan(40);
    expect(undecided(tables), `decide each on ${LIST}`).toEqual([]);
    // And the list names nothing the schema does not hold, and no date twice.
    const byName = new Map(tables.map((t) => [t.name, t.dates]));
    for (const name of Object.keys(NOT_A_CUSTOMER)) expect([...byName.keys()]).toContain(name);
    for (const [name, entry] of Object.entries(RETENTION_CONTACT)) {
      expect([...entry.counts, ...entry.ignores].sort(), name).toEqual(byName.get(name));
      expect(entry.why.length, name).toBeGreaterThan(10);
    }
  });

  it('a new table with a customer and a date, or a new date, fails until somebody decides', async () => {
    const undone = new Error('taken back');
    const found: string[] = [];
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`create table public.retention_probe_visits (id uuid primary key,
                     account_id uuid references public.accounts (id), visited_at timestamptz)`;
          await tx`create table public.retention_probe_words (id uuid primary key,
                     input_json jsonb, said_at timestamptz)`;
          await tx`create table public.retention_probe_plain (id uuid primary key, made_at timestamptz)`;
          await tx`alter table public.documents add column seen_at timestamptz`;
          found.push(...undecided(await tablesWithCustomerAndDate(tx)));
          throw undone;
        }),
      ),
    ).rejects.toBe(undone);
    expect(found).toEqual(['documents.seen_at', 'retention_probe_visits', 'retention_probe_words']);
  });

  it('the one function asks of exactly the dates that count', async () => {
    const [row] = await asMigrator(
      (m) => m<{ body: string }[]>`
        select prosrc as body from pg_proc
         where oid = 'app.retention_contact(uuid[], uuid[], timestamptz)'::regprocedure`,
    );
    const asked: Record<string, Set<string>> = {};
    const text = (row?.body ?? '').replace(/--.*$/gm, '');
    // Each source is `when … then '<table>'`, and asks its own dates as `x.<date> >= p_since`.
    let from = 0;
    for (const found of text.matchAll(/then\s+'(\w+)'/g)) {
      const source = text.slice(from, found.index);
      from = found.index + found[0].length;
      const table = found[1] ?? '';
      expect(source, table).toMatch(new RegExp(`public\\.${table} x\\b`));
      const dates = (asked[table] ??= new Set());
      for (const date of source.matchAll(/x\.(\w+) >= p_since/g)) dates.add(date[1] ?? '');
    }
    expect(text.slice(from)).not.toContain('p_since');
    const counted = Object.fromEntries(
      Object.entries(RETENTION_CONTACT)
        .filter(([, entry]) => entry.counts.length > 0)
        .map(([name, entry]) => [name, [...entry.counts].sort()]),
    );
    expect(
      Object.fromEntries(Object.entries(asked).map(([name, dates]) => [name, [...dates].sort()])),
    ).toEqual(counted);
  });
});
