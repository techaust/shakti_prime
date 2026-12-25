import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  catalogueFixture,
  closeDb,
  createTestPrincipal,
  principalFor,
  type CatalogueFixture,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setCompositeRule } from '../../src/commands/tax/set-composite-rule';
import { setTaxRate } from '../../src/commands/tax/set-tax-rate';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { executeCommand } from '../../src/command/execute';
import { expectHeldToPage } from '../held-to-page';
import { readTaxSettings } from '../../src/queries/tax/tax-settings';

// Tax rows are shared by every company and the suites never clean shared tables, so each test
// uses its own HSN code or its own dates on a segment the catalogue fixture leaves alone, and
// everything it writes is removed afterwards: the catalogue scope test reads these tables whole.
const SEGMENT = 'dealer_wholesale';
const created = { rates: new Set<string>(), rules: new Set<string>() };

let accounts: Principal;
let fx: CatalogueFixture;

beforeAll(async () => {
  fx = await catalogueFixture();
  // Tax rows price every company, so only Accounts acting for all of them may write (0048).
  accounts = await createTestPrincipal('accounts');
});

afterAll(async () => {
  // A bounded row continues the rate or rule it cut (DOM-7), so the rows of this file's far-off
  // dates go too, whichever command made them.
  await asMigrator(async (m) => {
    await m`delete from tax_rates
             where id = any(${[...created.rates]}::uuid[]) or effective_from >= ${FAR_OFF}::date`;
    await m`delete from composite_supply_rules
             where id = any(${[...created.rules]}::uuid[]) or effective_from >= ${FAR_OFF}::date`;
  });
  await closeDb();
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
}

async function rate(principal: Principal, input: Record<string, unknown>) {
  const row = (await run(principal, setTaxRate, input)) as { id: string };
  created.rates.add(row.id);
  return row;
}

async function rule(principal: Principal, input: Record<string, unknown>) {
  const row = (await run(principal, setCompositeRule, input)) as { id: string };
  created.rules.add(row.id);
  return row;
}

const refusedByPolicy = (e: unknown) =>
  e instanceof Error && e.cause instanceof Error && e.cause.message.includes('row-level security');

/** An HSN code no earlier run used. */
function hsn(): string {
  return String(10_000_000 + Math.floor(Math.random() * 89_999_999));
}

/** The first day of the far-off years `dates()` draws from. */
const FAR_OFF = '3000-01-01';

/** `YYYY-MM-DD`, `days` after a random day far from any real or fixture period. */
function dates(): (days: number) => string {
  const start = Date.UTC(3000 + Math.floor(Math.random() * 5000), 0, 1);
  return (days) => new Date(start + days * 86_400_000).toISOString().slice(0, 10);
}

async function effectiveTo(table: 'tax_rates' | 'composite_supply_rules', id: string) {
  const rows = await asMigrator((m) =>
    table === 'tax_rates'
      ? m<{ to: string | null }[]>`select effective_to::text as to from tax_rates where id = ${id}`
      : m<{ to: string | null }[]>`
          select effective_to::text as to from composite_supply_rules where id = ${id}`,
  );
  return rows[0]?.to;
}

describe('tax.rate.set', () => {
  it('is denied to a role without tax.rates.write, and to an agent', async () => {
    const day = dates();
    for (const role of ['tele_caller_cc', 'agent:sizing'] as const) {
      // No principals row: an agent row would change the agent count fail-closed.test.ts checks.
      const principal = principalFor(role, [1]);
      await expect(
        run(principal, setTaxRate, { hsn: hsn(), ratePct: '18.00', effectiveFrom: day(0) }),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });

  it('records a rate from a date and ends the open rate before it, audited for no one company', async () => {
    const code = hsn();
    const day = dates();
    const first = await rate(accounts, { hsn: code, ratePct: '12.00', effectiveFrom: day(0) });
    const recorded = memoryAuditSink();
    const second = await asPrincipal(accounts, (context) =>
      runCommand(
        setTaxRate,
        { context, audit: recorded, outbox },
        { hsn: code, ratePct: '5.00', effectiveFrom: day(30), sourceRef: 'notification 9/2025' },
      ),
    );
    created.rates.add(second.id);
    expect(second).toEqual({
      id: second.id,
      hsn: code,
      itemId: null,
      ratePct: '5.00',
      effectiveFrom: day(30),
      effectiveTo: null,
    });
    expect(await effectiveTo('tax_rates', first.id)).toBe(day(30));
    expect(recorded.records.map((r) => [r.aggregateId, r.entityId])).toEqual([
      [first.id, null],
      [second.id, null],
    ]);
  });

  it('a rate set by Accounts acting for every company applies to every company', async () => {
    const row = await rate(accounts, { hsn: hsn(), ratePct: '18.00', effectiveFrom: dates()(0) });
    const seen = await asPrincipal(
      await createTestPrincipal('tele_caller_cc', [1]),
      async ({ tx }) =>
        (await tx.execute(sql`select id from tax_rates where id = ${row.id}`)) as unknown as {
          id: string;
        }[],
    );
    expect(seen.map((r) => r.id)).toEqual([row.id]);
  });

  it('is refused to Accounts or the Executive acting for fewer than every company, by the command and by the database', async () => {
    const code = hsn();
    const day = dates();
    for (const [role, entityIds] of [
      ['accounts', [1]],
      ['accounts', [2]],
      ['executive', [1, 2, 3]],
    ] as const) {
      const principal = await createTestPrincipal(role, entityIds);
      await expect(
        run(principal, setTaxRate, { hsn: code, ratePct: '18.00', effectiveFrom: day(0) }),
      ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'tax_group_scope' } });
    }
    const narrow = await createTestPrincipal('accounts', [1]);
    await expect(
      asPrincipal(narrow, ({ tx }) =>
        tx.execute(sql`insert into tax_rates (id, hsn, rate_pct, effective_from, created_by)
          values (${newId()}, ${code}, 18.00, ${day(0)}, ${narrow.id})`),
      ),
    ).rejects.toSatisfy(refusedByPolicy);
    const open = await rate(accounts, { hsn: code, ratePct: '12.00', effectiveFrom: day(0) });
    const changed = await asPrincipal(narrow, async ({ tx }) => {
      const rows = (await tx.execute(sql`
        update tax_rates set rate_pct = 28.00 where id = ${open.id} returning id
      `)) as unknown as { id: string }[];
      return rows.length;
    });
    expect(changed).toBe(0);
    expect(await effectiveTo('tax_rates', open.id)).toBeNull();
  });

  it('refuses an overlapping period with tax_rate_overlap and changes nothing', async () => {
    const code = hsn();
    const day = dates();
    const open = await rate(accounts, { hsn: code, ratePct: '12.00', effectiveFrom: day(10) });
    await expect(
      run(accounts, setTaxRate, { hsn: code, ratePct: '18.00', effectiveFrom: day(10) }),
    ).rejects.toMatchObject({ code: 'validation_failed', details: { reason: 'tax_rate_overlap' } });
    await expect(
      run(accounts, setTaxRate, {
        hsn: code,
        ratePct: '18.00',
        effectiveFrom: day(0),
        effectiveTo: day(20),
      }),
    ).rejects.toMatchObject({ code: 'validation_failed', details: { reason: 'tax_rate_overlap' } });
    expect(await effectiveTo('tax_rates', open.id)).toBeNull();
  });

  it('carries the open rate on after a bounded rate recorded inside it, so no day has no rate (DOM-7)', async () => {
    const code = hsn();
    const day = dates();
    const open = await rate(accounts, {
      hsn: code,
      ratePct: '18.00',
      effectiveFrom: day(0),
      sourceRef: 'notification 1/2025',
    });
    const bounded = await rate(accounts, {
      hsn: code,
      ratePct: '12.00',
      effectiveFrom: day(30),
      effectiveTo: day(60),
    });
    expect(bounded).toMatchObject({ effectiveFrom: day(30), effectiveTo: day(60) });
    const rows = await asMigrator(
      (m) => m<{ rate: string; from: string; to: string | null; source: string | null }[]>`
        select rate_pct::text as rate, effective_from::text as from, effective_to::text as to,
               source_ref as source
          from tax_rates where hsn = ${code} order by effective_from`,
    );
    expect(rows).toEqual([
      { rate: '18.00', from: day(0), to: day(30), source: 'notification 1/2025' },
      { rate: '12.00', from: day(30), to: day(60), source: null },
      { rate: '18.00', from: day(60), to: null, source: 'notification 1/2025' },
    ]);
    expect(await effectiveTo('tax_rates', open.id)).toBe(day(30));
    // An open-ended rate continues nothing: it ends the open one and stands alone.
    await rate(accounts, { hsn: code, ratePct: '5.00', effectiveFrom: day(90) });
    const [count] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from tax_rates where hsn = ${code}`,
    );
    expect(count?.n).toBe(4);
  });

  it('sets the rate of one item, and refuses an item that does not exist', async () => {
    const day = dates();
    await expect(
      rate(accounts, { itemId: fx.items.cable, ratePct: '18.00', effectiveFrom: day(0) }),
    ).resolves.toMatchObject({ itemId: fx.items.cable, hsn: null });
    await expect(
      run(accounts, setTaxRate, {
        itemId: '01990000-0000-7000-8000-00000000dead',
        ratePct: '18.00',
        effectiveFrom: day(0),
      }),
    ).rejects.toMatchObject({ code: 'validation_failed', details: { reason: 'tax_item_missing' } });
  });

  it('rejects both or neither target, a rate above 100, a date that does not exist and an end before the start', async () => {
    const day = dates();
    for (const input of [
      { ratePct: '18.00', effectiveFrom: day(0) },
      { hsn: hsn(), itemId: fx.items.cable, ratePct: '18.00', effectiveFrom: day(0) },
      { hsn: hsn(), ratePct: '118.00', effectiveFrom: day(0) },
      { hsn: hsn(), ratePct: '18.00', effectiveFrom: '2026-02-30' },
      { hsn: hsn(), ratePct: '18.00', effectiveFrom: day(5), effectiveTo: day(5) },
    ]) {
      await expect(run(accounts, setTaxRate, input)).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  });
});

describe('tax.composite.set', () => {
  it('is denied to a role without tax.rates.write', async () => {
    const gm = await createTestPrincipal('general_manager', [1]);
    await expect(
      run(gm, setCompositeRule, {
        segment: SEGMENT,
        goodsSharePct: '70.00',
        servicesSharePct: '30.00',
        goodsRatePct: '5.00',
        servicesRatePct: '18.00',
        effectiveFrom: dates()(0),
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('records a split from a date, ends the open one before it and refuses an overlap', async () => {
    const day = dates();
    const split = {
      segment: SEGMENT,
      goodsSharePct: '70.00',
      servicesSharePct: '30.00',
      goodsRatePct: '5.00',
      servicesRatePct: '18.00',
    };
    const first = await rule(accounts, { ...split, effectiveFrom: day(0) });
    const second = await rule(accounts, {
      ...split,
      goodsSharePct: '60.00',
      servicesSharePct: '40.00',
      effectiveFrom: day(10),
    });
    expect(second).toMatchObject({ goodsSharePct: '60.00', effectiveTo: null });
    expect(await effectiveTo('composite_supply_rules', first.id)).toBe(day(10));
    await expect(
      run(accounts, setCompositeRule, { ...split, effectiveFrom: day(10) }),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'composite_rule_overlap' },
    });
    // A bounded split inside the open one: the open split carries on after it (DOM-7).
    await rule(accounts, { ...split, effectiveFrom: day(20), effectiveTo: day(30) });
    expect(await effectiveTo('composite_supply_rules', second.id)).toBe(day(20));
    const after = await asMigrator(
      (m) => m<{ goods: string; services: string; to: string | null }[]>`
        select goods_share_pct::text as goods, services_share_pct::text as services,
               effective_to::text as to
          from composite_supply_rules where segment = ${SEGMENT} and effective_from = ${day(30)}`,
    );
    expect(after).toEqual([{ goods: '60.00', services: '40.00', to: null }]);
    // Close it so no later test of this run meets an open period on this segment.
    await rule(accounts, { ...split, effectiveFrom: day(40), effectiveTo: day(50) });
    await asMigrator(
      (m) => m`delete from composite_supply_rules
                where segment = ${SEGMENT} and effective_from = ${day(50)}`,
    );
  });

  it('is refused to Accounts acting for one company, by the command and by the database', async () => {
    const day = dates();
    const split = {
      segment: SEGMENT,
      goodsSharePct: '70.00',
      servicesSharePct: '30.00',
      goodsRatePct: '5.00',
      servicesRatePct: '18.00',
    };
    const narrow = await createTestPrincipal('accounts', [1]);
    await expect(
      run(narrow, setCompositeRule, { ...split, effectiveFrom: day(0), effectiveTo: day(5) }),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'tax_group_scope' } });
    await expect(
      asPrincipal(narrow, ({ tx }) =>
        tx.execute(sql`insert into composite_supply_rules
          (id, segment, goods_share_pct, services_share_pct, goods_rate_pct, services_rate_pct,
           effective_from, effective_to, created_by)
          values (${newId()}, ${SEGMENT}, 70.00, 30.00, 5.00, 18.00, ${day(0)}, ${day(5)}, ${narrow.id})`),
      ),
    ).rejects.toSatisfy(refusedByPolicy);
    const closed = await rule(accounts, { ...split, effectiveFrom: day(0), effectiveTo: day(5) });
    const changed = await asPrincipal(narrow, async ({ tx }) => {
      const rows = (await tx.execute(sql`
        update composite_supply_rules set goods_rate_pct = 12.00 where id = ${closed.id} returning id
      `)) as unknown as { id: string }[];
      return rows.length;
    });
    expect(changed).toBe(0);
  });

  it('rejects shares that do not add up to 100', async () => {
    await expect(
      run(accounts, setCompositeRule, {
        segment: SEGMENT,
        goodsSharePct: '70.00',
        servicesSharePct: '20.00',
        goodsRatePct: '5.00',
        servicesRatePct: '18.00',
        effectiveFrom: dates()(0),
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('what the page of the tax rates showed (AGENTS.md §5)', () => {
  let other: Principal;
  beforeAll(async () => {
    other = await createTestPrincipal('accounts');
    await asMigrator(
      (m) => m`delete from composite_supply_rules
                where segment = ${SEGMENT} and effective_from >= ${FAR_OFF}::date`,
    );
  });

  it('a rate a colleague set meanwhile is not ended unread', async () => {
    const [code, day] = [hsn(), dates()];
    const set = (ratePct: string, from: number) => ({
      by: other,
      command: setTaxRate,
      input: { hsn: code, ratePct, effectiveFrom: day(from) },
    });
    const { seen, told, answer } = await expectHeldToPage({
      reader: accounts,
      page: async (ctx) => {
        const open = (await readTaxSettings(ctx)).rates.find(
          (r) => r.hsn === code && r.effectiveTo === null,
        );
        return { ratePct: open?.ratePct ?? null, effectiveFrom: open?.effectiveFrom ?? null };
      },
      first: set('12.00', 0),
      second: set('18.00', 10),
      press: (shown) =>
        executeCommand(accounts, {}, setTaxRate, {
          hsn: code,
          ratePct: '5.00',
          effectiveFrom: day(20),
          seen: shown,
        }),
      record: () => asMigrator((m) => m`select * from tax_rates where hsn = ${code}`),
    });
    expect(seen).toEqual({ ratePct: null, effectiveFrom: null });
    expect(told).toMatchObject({
      now: { ratePct: '12.00', effectiveFrom: day(0) },
      by: { kind: 'person' },
    });
    expect(answer).toMatchObject({ ratePct: '5.00', effectiveTo: null });
  });

  it('a split a colleague set meanwhile is not ended unread', async () => {
    const day = dates();
    const split = (goodsSharePct: string, servicesSharePct: string, from: number) => ({
      segment: SEGMENT as 'dealer_wholesale',
      goodsSharePct,
      servicesSharePct,
      goodsRatePct: '5.00',
      servicesRatePct: '18.00',
      effectiveFrom: day(from),
    });
    const set = (goods: string, services: string, from: number) => ({
      by: other,
      command: setCompositeRule,
      input: split(goods, services, from),
    });
    const { told, answer } = await expectHeldToPage({
      reader: accounts,
      page: async (ctx) => {
        const open = (await readTaxSettings(ctx)).compositeRules.find(
          (r) => r.segment === SEGMENT && r.effectiveTo === null,
        );
        return {
          goodsSharePct: open?.goodsSharePct ?? null,
          servicesSharePct: open?.servicesSharePct ?? null,
          goodsRatePct: open?.goodsRatePct ?? null,
          servicesRatePct: open?.servicesRatePct ?? null,
          effectiveFrom: open?.effectiveFrom ?? null,
        };
      },
      first: set('70.00', '30.00', 0),
      second: set('60.00', '40.00', 10),
      press: (seen) =>
        executeCommand(accounts, {}, setCompositeRule, { ...split('80.00', '20.00', 20), seen }),
      record: () =>
        asMigrator((m) => m`select * from composite_supply_rules where segment = ${SEGMENT}`),
    });
    expect(told).toMatchObject({
      now: { goodsSharePct: '70.00', effectiveFrom: day(0) },
      by: { kind: 'person' },
    });
    expect(answer.goodsSharePct).toBe('80.00');
  });
});
