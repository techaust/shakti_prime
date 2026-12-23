import { newId } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  principalFor,
  testTag,
  withoutContext,
} from '../../src/testing/index';

// G3's fix to R3's installed base undo (docs/runs/phase3/g3-phase3-exit.md point 7, `3 / now`):
// `app.installed_base_remove()` keeps a serial that a later row names (H3's count line, D2's pick
// and dispatch serial, R2's return serial and leftover lot, whose foreign keys have no delete
// action), and removes the rest without a foreign key error.

afterAll(closeDb);

const ENTITY = 2;

describe('app.installed_base_remove() (R3, the skip widened by G3)', () => {
  it('skips a serial any table names by a foreign key: each such table is in its body', async () => {
    const [row] = await withoutContext<{ src: string; tables: string[] }>(sql`
      select p.prosrc as src,
             array(select distinct c.conrelid::regclass::text from pg_constraint c
                    where c.contype = 'f' and c.confrelid = 'public.serials'::regclass
                    order by 1) as tables
        from pg_proc p where p.oid = 'app.installed_base_remove(uuid,uuid[])'::regprocedure`);
    expect(row?.tables.length).toBeGreaterThan(0);
    for (const table of row?.tables ?? []) {
      expect(row?.src, table).toMatch(new RegExp(`public\\.${table}\\b`));
    }
  });

  it('keeps a serial a count line or a dispatch names, and undoes the rest without a foreign key error', async () => {
    const tag = testTag(8).toUpperCase();
    const person = newId();
    const job = newId();
    const item = newId();
    const free = newId();
    const counted = newId();
    const dispatched = newId();
    const count = newId();
    const line = newId();
    const dispatchSerial = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // Rows with only what the undo reads: the keys to rows elsewhere are not checked here.
        await tx`set local session_replication_role = replica`;
        await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, state,
                                          total_rows, valid_rows, committed_rows, created_by)
                 values (${job}, ${ENTITY}, 'installed_base', ${newId()}, 'csv', '[]'::jsonb,
                         'committed', 3, 3, 3, ${person})`;
        let rowNo = 0;
        for (const serial of [free, counted, dispatched]) {
          rowNo += 1;
          await tx`insert into serials (id, entity_id, item_id, serial_no, state, created_by)
                   values (${serial}, ${ENTITY}, ${item}, ${`G3-${tag}-${String(rowNo)}`},
                           'with_customer', ${person})`;
          await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type,
                                            created_id, created_by)
                   values (${job}, ${ENTITY}, ${rowNo}, '{}'::jsonb, 'committed', 'serial',
                           ${serial}, ${person})`;
        }
        await tx`insert into stock_counts (id, entity_id, warehouse_id, scope, state, started_by)
                 values (${count}, ${ENTITY}, ${newId()}, 'hub', 'counting', ${person})`;
        await tx`insert into stock_count_lines (id, entity_id, count_id, bin_id, item_id, serial_id,
                                                expected_qty)
                 values (${line}, ${ENTITY}, ${count}, ${newId()}, ${item}, ${counted}, 0)`;
        await tx`insert into dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id,
                                               serial_id, created_by)
                 values (${dispatchSerial}, ${ENTITY}, ${newId()}, ${newId()}, ${dispatched},
                         ${person})`;
      }),
    );
    try {
      // The undo checks the foreign keys as any request does: the rows above stay named.
      const kept = await asPrincipal(
        principalFor('executive', [ENTITY], { id: person }),
        async ({ tx }) => {
          const rows = (await tx.execute(sql`
            select app.installed_base_remove(${job}::uuid,
                     ${`{${[free, counted, dispatched].join(',')}}`}::uuid[]) as kept`)) as unknown as {
            kept: string[];
          }[];
          return rows[0]?.kept;
        },
      );
      expect(kept?.sort()).toEqual([counted, dispatched].sort());
      const left = await asMigrator(
        (m) => m<{ id: string }[]>`
          select id::text from serials
           where id = any(${`{${[free, counted, dispatched].join(',')}}`}::uuid[]) order by 1`,
      );
      expect(left.map((r) => r.id).sort()).toEqual([counted, dispatched].sort());
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from dispatch_serials where id = ${dispatchSerial}`;
          await tx`delete from stock_count_lines where id = ${line}`;
          await tx`delete from stock_counts where id = ${count}`;
          await tx`delete from import_rows where job_id = ${job}`;
          await tx`delete from serials where id = any(${`{${[free, counted, dispatched].join(',')}}`}::uuid[])`;
          await tx`delete from import_jobs where id = ${job}`;
        }),
      );
    }
  });
});
