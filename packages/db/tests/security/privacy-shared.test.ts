import {
  isPersonDataColumn,
  PRIVACY_COVERAGE,
  PRIVACY_FILE_COVERAGE,
  PRIVACY_ITEM_KINDS,
  PRIVACY_SHARED,
  PRIVACY_SHARED_FILES,
  type PrivacySharedEntry,
} from '@shakti/contracts';
import type postgres from 'postgres';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { asMigrator, closeDb } from '../../src/testing';

afterAll(closeDb);

/**
 * The guard of the list of whose a row is on a customer several people share
 * (docs/runs/phase7/fu-erase-own.md, point 1; `packages/contracts/src/privacy/shared.ts`). The
 * tables come from `PRIVACY_COVERAGE`, which its own guard holds against the catalogue, so a new
 * table takes a place there first and here next; the keys and the columns come from the catalogue.
 */

const LIST = 'packages/contracts/src/privacy/shared.ts';

/** The tables a key leads to a person, a customer or one of their records by. */
const ANCHORS = [
  'accounts',
  'account_contacts',
  'account_entities',
  'agent_actions',
  'calls',
  'contact_phones',
  'contacts',
  'customer_sites',
  'dispatches',
  'document_intakes',
  'document_requests',
  'documents',
  'files',
  'opportunities',
  'projects',
  'provider_calls',
  'quotes',
  'referral_partners',
  'sales_orders',
  'schedule_slots',
  'serials',
  'sizings',
  'warranty_claims',
  'whatsapp_messages',
  'whatsapp_threads',
];

interface Column {
  table: string;
  column: string;
  /** Text, a list or JSON, and not held to a list of codes by a check of its own. */
  words: boolean;
  /** A key, or a name that says it is one of these ids. */
  link: boolean;
}

async function columnsOf(
  sql: postgres.Sql | postgres.TransactionSql,
  tables: readonly string[],
): Promise<Column[]> {
  return sql<Column[]>`
    select c.relname as table, a.attname as column,
           a.atttypid in ('text'::regtype, 'varchar'::regtype, 'text[]'::regtype, 'json'::regtype,
                          'jsonb'::regtype)
             and not exists (select 1 from pg_constraint k
                              where k.conrelid = c.oid and k.contype = 'c'
                                and k.conkey = array[a.attnum]
                                and pg_get_constraintdef(k.oid) like '%= ANY (ARRAY[%') as words,
           exists (select 1 from pg_constraint k
                    where k.conrelid = c.oid and k.contype = 'f' and k.conkey[1] = a.attnum
                      and k.confrelid = any (${ANCHORS.map((t) => `public.${t}`)}::regclass[]))
             or (a.atttypid = 'uuid'::regtype
                 and a.attname in ('account_id', 'contact_id', 'contact_phone_id', 'opportunity_id',
                                   'site_id', 'thread_id', 'message_id', 'project_id', 'document_id',
                                   'provider_call_id', 'partner_id')) as link
      from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and c.relname = any (${[...tables]})
     order by c.relname, a.attnum`;
}

const CUSTOMER_TABLES = PRIVACY_COVERAGE.filter((e) => e.customer !== undefined).map(
  (e) => e.table,
);

/** What the list does not account for, and what it names that is not there. */
function problems(columns: readonly Column[], list: readonly PrivacySharedEntry[]): string[] {
  const out: string[] = [];
  const entries = new Map(list.map((e) => [e.table, e]));
  for (const table of new Set(columns.map((c) => c.table))) {
    const entry = entries.get(table);
    if (entry === undefined) {
      out.push(`${table}: no entry`);
      continue;
    }
    const own = columns.filter((c) => c.table === table);
    const named = [...entry.holds, ...(entry.codes ?? [])];
    for (const c of own) {
      if (c.link && !entry.links.includes(c.column)) {
        out.push(`${table}.${c.column}: leads to a person or their records and is not in links`);
      }
      if (c.words && !named.includes(c.column)) {
        out.push(`${table}.${c.column}: in neither holds nor codes`);
      }
      if (
        !c.words &&
        !c.link &&
        isPersonDataColumn(c.column) &&
        !named.includes(c.column) &&
        c.column !== 'payload_json'
      ) {
        out.push(`${table}.${c.column}: a person's data in neither holds nor codes`);
      }
    }
    const there = new Set(own.map((c) => c.column));
    for (const column of [...entry.links, ...named]) {
      if (!there.has(column)) out.push(`${table}.${column}: no such column`);
    }
    for (const [i, column] of named.entries()) {
      if (named.indexOf(column) !== i) out.push(`${table}.${column}: named twice`);
    }
  }
  return out;
}

describe('whose a row is on a shared customer', () => {
  it('is decided for every table that holds something of a customer’s people, and for no other', () => {
    expect(
      PRIVACY_SHARED.map((e) => e.table).sort(),
      `add the table to PRIVACY_SHARED (${LIST})`,
    ).toEqual([...CUSTOMER_TABLES].sort());
  });

  it('names every key to a person’s records and every column that can hold words', async () => {
    const columns = await asMigrator((m) => columnsOf(m, CUSTOMER_TABLES));
    expect(columns.length).toBeGreaterThan(500);
    expect(problems(columns, PRIVACY_SHARED), `see ${LIST}`).toEqual([]);
  });

  it('is told by one function of each name, so that no caller reads an older text', async () => {
    const twice = await asMigrator(
      (m) => m<{ name: string }[]>`
        select p.proname::text as name from pg_proc p
         where p.pronamespace = 'app'::regnamespace
           and (p.proname like 'privacy\\_%' or p.proname like 'erase\\_privacy\\_%')
         group by p.proname having count(*) > 1`,
    );
    expect(twice).toEqual([]);
  });

  it('goes by one function for who asked on an enquiry, wherever that is read', async () => {
    // The keys an enquiry's entry says it by. Whoever reads them keeps a rule of its own.
    const reads = await asMigrator(
      (m) => m<{ name: string }[]>`
        select p.proname::text as name from pg_proc p
         where p.pronamespace = 'app'::regnamespace
           and p.prosrc ~ '(->>?|[?])\\s*''(asker|askedOn|personBefore|answers)''' order by 1`,
    );
    expect(reads.map((f) => f.name)).toEqual([
      'lead_asked',
      // Whether another person was named since a quote was sent: a message, and nobody's words.
      'whatsapp_queue_milestone',
    ]);
    const root = join(import.meta.dirname, '../../../..');
    const source = (dir: string): string[] =>
      readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
        .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !/\.test\.tsx?$/.test(f.name))
        .map((f) => join(f.parentPath, f.name));
    const own = [...source('packages/domain/src'), ...source('apps/web/src')].filter((file) =>
      /(?:->>?|\?)\s*'(?:asker|askedOn|personBefore|answers)'/.test(readFileSync(file, 'utf8')),
    );
    expect(own).toEqual([]);
  });

  it('fails on a new table and on a new column until each takes its place', async () => {
    let found: string[] = [];
    await asMigrator((m) =>
      m
        .begin(async (tx) => {
          await tx`create table public.zz_shared_probe (
            id uuid primary key, account_id uuid references public.accounts (id), words text)`;
          await tx`alter table public.tasks add column zz_words text,
                     add column zz_file uuid references public.files (id)`;
          found = problems(
            await columnsOf(tx, [...CUSTOMER_TABLES, 'zz_shared_probe']),
            PRIVACY_SHARED,
          );
          throw new Error('rolled back');
        })
        .catch((e: unknown) => {
          if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
        }),
    );
    expect(found.sort()).toEqual([
      'tasks.zz_file: leads to a person or their records and is not in links',
      'tasks.zz_words: in neither holds nor codes',
      'zz_shared_probe: no entry',
    ]);
  });

  it('asks about each kind once, and follows only a table of the list', () => {
    const asked = PRIVACY_SHARED.flatMap((e) => ('asked' in e.unclear ? [e.unclear.asked] : []));
    expect(asked.sort()).toEqual([...PRIVACY_ITEM_KINDS].sort());
    const tables = new Set(PRIVACY_SHARED.map((e) => e.table));
    for (const e of PRIVACY_SHARED) {
      if ('follows' in e.unclear) expect(tables, e.table).toContain(e.unclear.follows);
      // Nothing shows whose the row is: it is never erased for one person on a shared customer.
      if (e.shownBy.length === 0)
        expect('asked' in e.unclear || 'follows' in e.unclear).toBe(false);
    }
  });

  it('says which rows each kind of file goes with', () => {
    const purposes = PRIVACY_FILE_COVERAGE.filter((e) => e.customer !== undefined).map(
      (e) => e.purpose,
    );
    expect(Object.keys(PRIVACY_SHARED_FILES).sort()).toEqual([...purposes].sort());
    const tables = new Set(PRIVACY_SHARED.map((e) => e.table));
    for (const table of Object.values(PRIVACY_SHARED_FILES)) expect(tables).toContain(table);
  });
});
