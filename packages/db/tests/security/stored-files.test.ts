import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

/*
 * The definers of stored files (docs/05-database.md §4.1): what the store holds against the rows,
 * what may be deleted, and what it refused. They answer across the companies, so the platform's
 * `files.process` alone opens them, and none answers more than codes, counts and the keys asked for.
 */

afterAll(closeDb);

const KEY = `1/quote_pdf/${newId()}.pdf`;
const CALLS: Readonly<Record<string, { ask: SQL; across: boolean }>> = {
  'app.stored_keys_standing(text, text[])': {
    ask: sql`select * from app.stored_keys_standing('local', array[${KEY}])`,
    across: false,
  },
  'app.stored_key_unheld(smallint, text, text, timestamptz)': {
    ask: sql`select app.stored_key_unheld(1::smallint, 'local', ${KEY}, now() - interval '9 days')`,
    across: false,
  },
  'app.quote_erasure_mark(smallint, uuid)': {
    ask: sql`select app.quote_erasure_mark(1::smallint, ${newId()}::uuid)`,
    across: false,
  },
  'app.files_refused(text)': { ask: sql`select * from app.files_refused('local')`, across: true },
  'app.stored_round_state(text)': {
    ask: sql`select * from app.stored_round_state('local')`,
    across: true,
  },
  'app.stored_round_record(text, timestamptz, text, jsonb, integer, integer)': {
    ask: sql`select app.stored_round_record('no-bucket-of-ours', now(), null, '{}'::jsonb, 0, 0)`,
    across: true,
  },
};
const worker = (entityIds: number[]): Principal =>
  principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });

async function refusal(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    for (let e: unknown = error; e instanceof Error; e = e.cause) {
      const { code } = e as { code?: unknown };
      if (typeof code === 'string') return code;
    }
    return 'unknown';
  }
}

describe.each(Object.entries(CALLS))('%s', (name, { ask, across }) => {
  it('is refused to people, agents and the read-only reporter, and answers the worker', async () => {
    for (const role of [
      'executive',
      'general_manager',
      'accounts',
      'agent:concierge',
      'agent:chief',
    ] as const) {
      expect(
        await refusal(asPrincipal(principalFor(role, [1]), ({ tx }) => tx.execute(ask))),
        role,
      ).toBe('42501');
    }
    expect(await refusal(withoutContext(ask))).toBe('42501');
    expect(
      await refusal(asPrincipal(worker(across ? [] : [1]), ({ tx }) => tx.execute(ask))),
    ).toBeUndefined();
    const [may] = await asMigrator(
      (m) => m<{ reporter: boolean; public: boolean }[]>`
        select has_function_privilege('readonly_reporter', ${name}, 'EXECUTE') as reporter,
               has_function_privilege('anon', ${name}, 'EXECUTE') as public`,
    );
    expect(may).toEqual({ reporter: false, public: false });
  });
});

describe('every file’s row', () => {
  const files = (bucket: string, key: string, id = newId()) => sql`
    insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      values (${id}::uuid, 1, 'quote_pdf', ${bucket}, ${key}, 'a.pdf', 'application/pdf', 1,
              ${'a'.repeat(64)}, 'pending', ${SYSTEM_WORKERS_PRINCIPAL_ID}::uuid)`;

  it('takes its key’s lock when it is written, whoever writes it', async () => {
    const key = `1/quote_pdf/${newId()}.pdf`;
    const held = await asPrincipal(worker([1]), async ({ tx }) => {
      await tx.execute(files('lock-test', key));
      const rows = (await tx.execute(sql`
        select count(*)::int as n from pg_locks
         where locktype = 'advisory' and pid = pg_backend_pid() and granted`)) as unknown as {
        n: number;
      }[];
      return rows[0]?.n;
    });
    expect(held).toBe(1);
  });

  it('keeps its hours when only the mark of a refused deletion is set, and moves them otherwise', async () => {
    const id = newId();
    await asPrincipal(worker([1]), ({ tx }) =>
      tx.execute(files('mark-test', `1/quote_pdf/${id}.pdf`, id)),
    );
    const at = async () => {
      const [row] = await asMigrator(
        (m) => m<{ at: string }[]>`select updated_at::text as at from files where id = ${id}`,
      );
      return row?.at;
    };
    const first = await at();
    const update = (set: SQL) =>
      asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`update files set ${set} where id = ${id}::uuid`),
      );
    await update(sql`delete_refused_since = now()`);
    expect(await at()).toBe(first);
    await update(sql`status = 'rejected'`);
    expect(await at()).not.toBe(first);
  });
});

describe('a salary sheet’s file', () => {
  it('is seen by the worker only until it is recorded', async () => {
    const seen = async (status: string) => {
      const id = newId();
      await asMigrator(
        (
          m,
        ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                    status, created_by)
          values (${id}, 1, 'salary_sheet', 'sheet-test', ${`1/salary_sheet/${id}.xlsx`}, 'a.xlsx',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 1,
                  ${'a'.repeat(64)}, ${status}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
      );
      const rows = await asPrincipal(worker([1]), ({ tx }) =>
        tx.execute(sql`select id from files where id = ${id}::uuid`),
      );
      return rows.length === 1;
    };
    expect(await seen('pending')).toBe(true);
    expect(await seen('rejected')).toBe(true);
    expect(await seen('ready')).toBe(false);
  });
});
