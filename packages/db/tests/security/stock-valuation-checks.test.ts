import { AGENT_ROLE_KEYS, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

// FN4 stock valuation checks (docs/03-roadmap-appendix/phase5.md §7.3): read only with
// finance.cost.read for the company; written only with finance.recon.write and finance.cost.read
// for it, in the writer's own name, for a month already over, by Accounts' typing (never as the
// connector's figure); never changed or removed, a correction being the next version carrying the
// BOS value. The months are this file's own (1990), and the values synthetic test figures.

const P = '01990000-0000-7000-8000-0000f4c0';
const fixed = (n: number) => `${P}${n.toString(16).padStart(4, '0')}`;
const E = 3;
const OTHER = 4;

let accounts: Principal;
let exec: Principal;
let gm: Principal;

const failure = (
  e: unknown,
): { message: string; code: string | undefined; constraint: string | undefined } => {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  const c = cause as { message?: string; code?: string; constraint_name?: string };
  return { message: c.message ?? '', code: c.code, constraint: c.constraint_name };
};

async function removeRows(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from stock_valuation_checks
                where entity_id in (${E}, ${OTHER}) and month_end < '1991-01-01'`;
    }),
  );
}

interface Row {
  id: string;
  entityId?: number;
  monthEnd: string;
  version?: number;
  bos?: string;
  tally?: string;
  source?: string;
  by?: string;
  reason?: string | null;
}

/** One insert as the principal, through row security. */
async function insertAs(principal: Principal, row: Row): Promise<void> {
  await asPrincipal(principal, ({ tx }) =>
    tx.execute(sql`
      insert into stock_valuation_checks (id, entity_id, month_end, version, bos_value, tally_value,
                                          tally_source, revise_reason, created_by)
      values (${row.id}, ${row.entityId ?? E}, ${row.monthEnd}, ${row.version ?? 1},
              ${row.bos ?? '100.00'}, ${row.tally ?? '90.50'}, ${row.source ?? 'entered'},
              ${row.reason ?? null}, ${row.by ?? principal.id})`),
  );
}

async function visible(principal: Principal): Promise<string[]> {
  return asPrincipal(principal, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select id from stock_valuation_checks where id::text like ${`${P}%`} order by id`,
    )) as unknown as { id: string }[];
    return rows.map((r) => r.id);
  });
}

beforeAll(async () => {
  await removeRows();
  accounts = await createTestPrincipal('accounts', [E]);
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  // One check of each company, written as the owner.
  await asMigrator(
    (m) => m`insert into stock_valuation_checks (id, entity_id, month_end, version, bos_value,
                                                 tally_value, tally_source, created_by)
      values (${fixed(1)}, ${E}, '1990-01-31', 1, 100.00, 90.00, 'entered', ${exec.id}),
             (${fixed(2)}, ${OTHER}, '1990-01-31', 1, 200.00, 210.00, 'connector', ${exec.id})`,
  );
});
afterAll(async () => {
  await removeRows();
  await closeDb();
});

describe('reading stock valuation checks', () => {
  it('shows a company’s checks to holders of finance.cost.read for it only', async () => {
    expect(await visible(accounts)).toEqual([fixed(1)]);
    expect(await visible(exec)).toEqual([fixed(1), fixed(2)]);
    for (const role of ['general_manager', 'inventory_manager', 'store_manager'] as const) {
      expect(await visible(principalFor(role, [E, OTHER])), role).toEqual([]);
    }
    for (const agent of AGENT_ROLE_KEYS) {
      expect(await visible(principalFor(agent, [E, OTHER])), agent).toEqual([]);
    }
  });

  it('works out the difference as the BOS value less Tally’s', async () => {
    const [row] = await asMigrator(
      (m) => m<{ difference: string }[]>`
        select difference::text from stock_valuation_checks where id = ${fixed(2)}`,
    );
    expect(row?.difference).toBe('-10.00');
  });

  it('gives the reporting role nothing to read', async () => {
    const [row] = await withoutContext<{ reporter: boolean; reader: boolean }>(sql`
      select has_any_column_privilege('readonly_reporter', 'stock_valuation_checks', 'SELECT') as reporter,
             has_table_privilege('app_reader', 'stock_valuation_checks', 'SELECT') as reader`);
    expect(row).toEqual({ reporter: false, reader: true });
  });
});

describe('recording a stock valuation check', () => {
  it('lets Accounts record a month already over, in their own name and company', async () => {
    await insertAs(accounts, { id: fixed(0x10), monthEnd: '1990-02-28' });
    expect(await visible(accounts)).toContain(fixed(0x10));
  });

  it('refuses a person without finance.recon.write and finance.cost.read, or another company', async () => {
    await expect(insertAs(gm, { id: fixed(0x11), monthEnd: '1990-03-31' })).rejects.toSatisfy(
      (e: unknown) => failure(e).message.includes('row-level security'),
    );
    await expect(
      insertAs(accounts, { id: fixed(0x12), monthEnd: '1990-03-31', entityId: OTHER }),
    ).rejects.toSatisfy((e: unknown) => failure(e).message.includes('row-level security'));
  });

  it('refuses another person’s name, the connector’s figure and a month not yet over', async () => {
    const thisMonthEnd = new Date(Date.now() + 5.5 * 3_600_000);
    const end = new Date(
      Date.UTC(thisMonthEnd.getUTCFullYear(), thisMonthEnd.getUTCMonth() + 1, 0),
    );
    for (const row of [
      { id: fixed(0x13), monthEnd: '1990-04-30', by: exec.id },
      { id: fixed(0x14), monthEnd: '1990-04-30', source: 'connector' },
      { id: fixed(0x15), monthEnd: end.toISOString().slice(0, 10) },
    ]) {
      await expect(insertAs(accounts, row), row.id).rejects.toSatisfy((e: unknown) =>
        failure(e).message.includes('row-level security'),
      );
    }
  });

  it('holds a month end to a month’s last day, one check per version, a reason on each correction', async () => {
    await expect(insertAs(accounts, { id: fixed(0x16), monthEnd: '1990-05-30' })).rejects.toSatisfy(
      (e: unknown) => failure(e).constraint === 'stock_valuation_checks_month_end_check',
    );
    await expect(insertAs(accounts, { id: fixed(0x17), monthEnd: '1990-01-31' })).rejects.toSatisfy(
      (e: unknown) => failure(e).constraint === 'stock_valuation_checks_version_unique',
    );
    await expect(
      insertAs(accounts, { id: fixed(0x18), monthEnd: '1990-01-31', version: 2 }),
    ).rejects.toSatisfy(
      (e: unknown) => failure(e).constraint === 'stock_valuation_checks_reason_check',
    );
  });
});

describe('correcting a stock valuation check', () => {
  it('takes the next version only with the BOS value of the one before', async () => {
    await expect(
      insertAs(accounts, {
        id: fixed(0x20),
        monthEnd: '1990-01-31',
        version: 2,
        bos: '150.00',
        reason: 'Tally figure retyped',
      }),
    ).rejects.toSatisfy((e: unknown) => failure(e).message.includes('row-level security'));
    // No version 2 yet, so no version 3.
    await expect(
      insertAs(accounts, {
        id: fixed(0x21),
        monthEnd: '1990-01-31',
        version: 3,
        reason: 'Tally figure retyped',
      }),
    ).rejects.toSatisfy((e: unknown) => failure(e).message.includes('row-level security'));
    await insertAs(accounts, {
      id: fixed(0x22),
      monthEnd: '1990-01-31',
      version: 2,
      tally: '95.00',
      reason: 'Tally figure retyped',
    });
    expect(await visible(accounts)).toEqual(expect.arrayContaining([fixed(1), fixed(0x22)]));
  });

  it('never changes or removes a check, for a request or the owner', async () => {
    for (const statement of [
      sql`update stock_valuation_checks set tally_value = 1 where id = ${fixed(1)}`,
      sql`delete from stock_valuation_checks where id = ${fixed(1)}`,
    ]) {
      await expect(asPrincipal(exec, ({ tx }) => tx.execute(statement))).rejects.toSatisfy(
        (e: unknown) => failure(e).message.includes('permission denied'),
      );
    }
    await expect(
      asMigrator(
        (m) => m`update stock_valuation_checks set tally_value = 1 where id = ${fixed(1)}`,
      ),
    ).rejects.toThrow(/stock_valuation_checks is append-only/);
    await expect(
      asMigrator((m) => m`delete from stock_valuation_checks where id = ${fixed(1)}`),
    ).rejects.toThrow(/stock_valuation_checks is append-only/);
  });

  it('is never emptied, even by the owner', async () => {
    // Rolled back whatever happens: a truncate that went through would empty every company's months.
    await expect(
      asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`truncate stock_valuation_checks`;
          throw new Error('the truncate went through');
        }),
      ),
    ).rejects.toThrow(/stock_valuation_checks is append-only/);
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from stock_valuation_checks where id = ${fixed(1)}`,
    );
    expect(row?.n).toBe(1);
  });
});
