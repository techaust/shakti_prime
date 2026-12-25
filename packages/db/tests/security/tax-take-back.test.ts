import { sql } from 'drizzle-orm';
import { newId } from '@shakti/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asMigrator, asPrincipal, closeDb, principalFor } from '../../src/testing/index';
import {
  ENTITY_MATRIX_FIXTURE_PREFIX,
  entityMatrixFixture,
  removeEntityMatrixFixture,
} from '../../src/testing/entity-matrix-fixture';

// Taking a GST rate or a split back (docs/05-database.md §4.1). The commands' own tests are in
// packages/domain/tests/commands (tax.test.ts, and quotes.test.ts for a quote made at the same
// moment); here is what the definers find of the other papers.

const RATE = newId();
const DAY = '2089-01-01';
const accounts = principalFor('accounts');
const like = `${ENTITY_MATRIX_FIXTURE_PREFIX}%`;

async function takeBack(): Promise<boolean | undefined> {
  const rollback = new Error('rollback');
  let removed: boolean | undefined;
  await asPrincipal(accounts, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select app.take_back_tax_rate(${RATE}::uuid) as removed`,
    )) as unknown as { removed: boolean }[];
    removed = rows[0]?.removed;
    throw rollback;
  }).catch((e: unknown) => {
    if (e !== rollback) throw e;
  });
  return removed;
}

async function offered(): Promise<boolean> {
  return asPrincipal(accounts, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select u.id from app.unused_tax_rows() u(id) where u.id = ${RATE}::uuid`,
    )) as unknown as unknown[];
    return rows.length === 1;
  });
}

beforeAll(async () => {
  await entityMatrixFixture();
  await asMigrator(
    (m) => m`insert into tax_rates (id, item_id, rate_pct, effective_from, effective_to)
             select ${RATE}, id, 0.00, ${DAY}, '2089-12-31' from items where sku = 'FX-MATRIX'`,
  );
});
afterAll(async () => {
  await asMigrator((m) => m`delete from tax_rates where id = ${RATE}`);
  await removeEntityMatrixFixture();
  await closeDb();
});

describe('a GST rate or a split somebody takes back', () => {
  it('is offered and removed while no paper carries it', async () => {
    expect(await offered()).toBe(true);
    expect(await takeBack()).toBe(true);
  });

  it.each(['quote_lines', 'sales_order_lines', 'po_lines'] as const)(
    'stays while a row of %s carries it, and is not offered',
    async (table) => {
      const [line] = await asMigrator((m) =>
        m.begin(async (tx) => {
          // The lines are append-only to every request; the owner lends one the rate for this test.
          await tx`alter table ${tx(table)} disable trigger user`;
          const rows = await tx<{ id: string; rate: string | null }[]>`
            select id, tax_rate_id as rate from ${tx(table)} where id::text like ${like} limit 1`;
          await tx`update ${tx(table)} set tax_rate_id = ${RATE}, tax_rate_pct = 0.00
                    where id = ${rows[0]?.id ?? ''}`;
          await tx`alter table ${tx(table)} enable trigger user`;
          return rows;
        }),
      );
      expect(line).toBeDefined();
      try {
        expect(await offered()).toBe(false);
        expect(await takeBack()).toBe(false);
      } finally {
        await asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`alter table ${tx(table)} disable trigger user`;
            await tx`update ${tx(table)}
                        set tax_rate_id = ${line?.rate ?? null},
                            tax_rate_pct = ${line?.rate == null ? null : '0.00'}
                      where id = ${line?.id ?? ''}`;
            await tx`alter table ${tx(table)} enable trigger user`;
          }),
        );
      }
      expect(await takeBack()).toBe(true);
    },
  );

  it.each([
    ['tax_rates', 'take_back_tax_rate'],
    ['composite_supply_rules', 'take_back_composite_rule'],
  ])('asks every table that refers to %s', async (table, definer) => {
    const referring = await asMigrator(
      (m) => m<{ name: string }[]>`
        select distinct c.conrelid::regclass::text as name from pg_constraint c
         where c.contype = 'f' and c.confrelid = ${`public.${table}`}::regclass order by 1`,
    );
    const bodies = await asMigrator(
      (m) => m<{ name: string; body: string }[]>`
        select p.proname as name, p.prosrc as body from pg_proc p
         where p.pronamespace = 'app'::regnamespace
           and p.proname = any (${[definer, 'unused_tax_rows']})`,
    );
    expect(referring.length).toBeGreaterThan(0);
    expect(bodies).toHaveLength(2);
    for (const { name } of referring) {
      for (const { name: fn, body } of bodies) {
        expect({ fn, table: name, asked: body.includes(`public.${name} `) }).toEqual({
          fn,
          table: name,
          asked: true,
        });
      }
    }
  });
});
