import {
  FILE_PURPOSES,
  PRIVACY_COVERAGE,
  PRIVACY_FILE_COVERAGE,
  PRIVACY_OWN_RULES,
  type PrivacyCoverageEntry,
  unaccountedPersonColumns,
} from '@shakti/contracts';
import type postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { asMigrator, closeDb } from '../../src/testing';

afterAll(closeDb);

/**
 * DP1b's guard (docs/runs/phase7/dp1b-privacy-coverage.md, point 2): every table of the database
 * and every file purpose is classified in `PRIVACY_COVERAGE` (packages/contracts/src/privacy/
 * coverage.ts), every entry names a table that exists, and no column that refers to a person or
 * holds a person's data passes unaccounted for. A new table or purpose fails here until its slice
 * classifies it.
 */

const REGISTER = 'packages/contracts/src/privacy/coverage.ts';

interface CatalogueTable {
  name: string;
  columns: string[];
}

/** Every table of `public` and of `app`, without partitions, with its columns in order. */
async function catalogueTables(
  sql: postgres.Sql | postgres.TransactionSql,
): Promise<CatalogueTable[]> {
  return sql<CatalogueTable[]>`
    select case n.nspname when 'public' then c.relname else n.nspname || '.' || c.relname end as name,
           array(select a.attname::text from pg_attribute a
                  where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                  order by a.attnum) as columns
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'app') and c.relkind in ('r', 'p') and not c.relispartition
     order by 1`;
}

/** The tables with no entry, and the person-shaped columns no entry accounts for. */
function problems(tables: readonly CatalogueTable[]): {
  unclassified: string[];
  columns: string[];
} {
  const byName = new Map<string, PrivacyCoverageEntry>(PRIVACY_COVERAGE.map((e) => [e.table, e]));
  const unclassified: string[] = [];
  const columns: string[] = [];
  for (const table of tables) {
    const entry = byName.get(table.name);
    if (entry === undefined) {
      unclassified.push(table.name);
      continue;
    }
    for (const column of unaccountedPersonColumns(entry, table.columns)) {
      columns.push(`${table.name}.${column}`);
    }
  }
  return { unclassified, columns };
}

/** What `probe` finds inside a transaction that is then rolled back. */
async function rolledBack<T>(probe: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return asMigrator(async (m) => {
    let seen: { value: T } | undefined;
    await m
      .begin(async (tx) => {
        seen = { value: await probe(tx) };
        throw new Error('rolled back');
      })
      .catch((e: unknown) => {
        if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
      });
    if (seen === undefined) throw new Error('the probe did not run');
    return seen.value;
  });
}

/** The file purposes `files_purpose_check` allows. */
async function checkPurposes(sql: postgres.Sql | postgres.TransactionSql): Promise<string[]> {
  const [check] = await sql<{ def: string }[]>`
    select pg_get_constraintdef(oid) as def from pg_constraint
     where conrelid = 'public.files'::regclass and conname = 'files_purpose_check'`;
  return [...(check?.def ?? '').matchAll(/'([a-z_]+)'::text/g)].map((x) => x[1] ?? '');
}

describe('the privacy coverage register', () => {
  it('classifies every table of the database, and names only tables that exist', async () => {
    const tables = await asMigrator(catalogueTables);
    const { unclassified } = problems(tables);
    expect(unclassified, `classify these tables in ${REGISTER}`).toEqual([]);
    const names = new Set(tables.map((t) => t.name));
    expect(
      PRIVACY_COVERAGE.map((e) => e.table).filter((t) => !names.has(t)),
      `these entries of ${REGISTER} name no table`,
    ).toEqual([]);
  });

  it('accounts for every column that refers to a person or holds their data', async () => {
    const { columns } = problems(await asMigrator(catalogueTables));
    expect(
      columns,
      `declare the side these columns are about, or name them under keeps or checked with why, in ${REGISTER}`,
    ).toEqual([]);
  });

  it('names only columns that exist', async () => {
    const tables = new Map((await asMigrator(catalogueTables)).map((t) => [t.name, t.columns]));
    const missing: string[] = [];
    for (const entry of PRIVACY_COVERAGE) {
      const columns = new Set(tables.get(entry.table) ?? []);
      const named = [
        ...Object.keys(entry.checked ?? {}),
        ...Object.keys(entry.keeps ?? {}),
        ...[entry.customer, entry.staff].flatMap((side) => {
          if (side === undefined) return [];
          const erase =
            side.fate === 'erased'
              ? side.erase
              : side.fate === 'kept'
                ? (side.erasedWhole ?? [])
                : side.fate === 'anonymised'
                  ? side.columns
                  : [];
          return erase === 'rows' ? [] : erase.map((c) => c.split('.')[0] ?? c);
        }),
      ];
      for (const column of named) {
        if (!columns.has(column)) missing.push(`${entry.table}.${column}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('fails on a new table with a name and a phone, made and rolled back', async () => {
    const found = await rolledBack(async (tx) => {
      await tx`create table public.privacy_guard_probe (id uuid primary key, name text, phone text)`;
      return problems(await catalogueTables(tx));
    });
    expect(found.unclassified).toEqual(['privacy_guard_probe']);
    // Classified with no side, it still fails on its two columns until they are accounted for.
    const asNone = unaccountedPersonColumns({ table: 'privacy_guard_probe', holds: 'a probe' }, [
      'id',
      'name',
      'phone',
    ]);
    expect(asNone).toEqual(['name', 'phone']);
  });

  it('fails on a person’s new column on a table with a side, added and rolled back (review 2)', async () => {
    const found = await rolledBack(async (tx) => {
      await tx`alter table public.contacts add column alt_phone text`;
      await tx`alter table public.attendance_events add column customer_phone text`;
      return problems(await catalogueTables(tx));
    });
    expect(found.unclassified).toEqual([]);
    expect(found.columns).toEqual(['attendance_events.customer_phone', 'contacts.alt_phone']);
  });

  it('fails on a person’s new column where only some rows go, added and rolled back (review 9)', async () => {
    // Only the notes of the timeline go, only the offers not chosen, a file by its purpose, and
    // a webhook's payload before its row: a column beside them stays, so the guard names it.
    const found = await rolledBack(async (tx) => {
      await tx`alter table public.activities add column caller_phone text`;
      await tx`alter table public.visit_offers add column contact_email text`;
      await tx`alter table public.files add column uploader_phone text`;
      await tx`alter table public.webhook_inbox add column sender_name text`;
      return problems(await catalogueTables(tx));
    });
    expect(found.unclassified).toEqual([]);
    expect(found.columns).toEqual([
      'activities.caller_phone',
      'files.uploader_phone',
      'visit_offers.contact_email',
      'webhook_inbox.sender_name',
    ]);
  });

  it('classifies every file purpose of the contracts and of files_purpose_check', async () => {
    const classified = new Set<string>(PRIVACY_FILE_COVERAGE.map((e) => e.purpose));
    const unclassified = (purposes: readonly string[]) =>
      purposes.filter((p) => !classified.has(p));
    expect(unclassified(FILE_PURPOSES)).toEqual([]);
    const inCheck = await asMigrator(checkPurposes);
    expect(inCheck.length).toBeGreaterThan(0);
    expect(unclassified(inCheck), `classify these file purposes in ${REGISTER}`).toEqual([]);
    // A purpose added to the check, in a transaction rolled back, is named.
    const widened = await rolledBack(async (tx) => {
      await tx.unsafe(`alter table public.files drop constraint files_purpose_check`);
      await tx.unsafe(
        `alter table public.files add constraint files_purpose_check check (purpose in (${[
          ...inCheck,
          'privacy_guard_probe',
        ]
          .map((p) => `'${p}'`)
          .join(', ')})) not valid`,
      );
      return checkPurposes(tx);
    });
    expect(unclassified(widened)).toEqual(['privacy_guard_probe']);
  });

  it('names only rules that exist', async () => {
    const missing = await asMigrator(async (m) => {
      const out: string[] = [];
      for (const [name, rule] of Object.entries(PRIVACY_OWN_RULES)) {
        const [row] =
          'trigger' in rule
            ? await m<{ ok: boolean }[]>`
                select exists (select 1 from pg_trigger
                                where tgrelid = 'app.lead_anonymise_scope'::regclass
                                  and tgname = ${rule.trigger} and not tgisinternal) as ok`
            : await m<{ ok: boolean }[]>`
                select exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                where n.nspname = 'app' and p.proname = ${rule.function}) as ok`;
        if (row?.ok !== true) out.push(name);
      }
      return out;
    });
    expect(missing).toEqual([]);
  });
});
