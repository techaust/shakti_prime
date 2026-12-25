import { newId, type Principal } from '@shakti/contracts';
import { schema } from '@shakti/db';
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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setCompositeRule } from '../../src/commands/tax/set-composite-rule';
import { setTaxRate } from '../../src/commands/tax/set-tax-rate';
import { takeBackCompositeRule } from '../../src/commands/tax/take-back-composite-rule';
import { takeBackTaxRate } from '../../src/commands/tax/take-back-tax-rate';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { executeCommand } from '../../src/command/execute';
import { expectHeldToPage } from '../held-to-page';
import { readTaxSettings } from '../../src/queries/tax/tax-settings';
import { resolveRate } from '../../src/tax';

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

// The splits share one business line, where a rate has a code of its own: each test meets none that
// another left, whichever far-off years the two drew.
beforeEach(async () => {
  await asMigrator(
    (m) => m`delete from composite_supply_rules
              where segment = ${SEGMENT} and effective_from >= ${FAR_OFF}::date`,
  );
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

/** The rate the engine takes on each day, for a code or an item, from the rows as they stand. */
async function taxedAt(target: { hsn?: string; itemId?: string }, days: string[]) {
  const rows = await asPrincipal(accounts, async ({ tx }) => tx.select().from(schema.taxRates));
  return days.map((day) => {
    const on = [`${day}T00:00:00+05:30`, `${day}T23:59:59+05:30`].map(
      (at) =>
        resolveRate(rows, {
          hsn: target.hsn ?? null,
          itemId: target.itemId ?? null,
          on: new Date(at),
        }).ratePct,
    );
    expect(new Set(on).size).toBe(1);
    return on[0];
  });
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
      lastDay: null,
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
        lastDay: day(20),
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
      lastDay: day(59),
    });
    expect(bounded).toMatchObject({ effectiveFrom: day(30), lastDay: day(59) });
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

  it('taxes the last day typed at the rate itself, and the day after at the next', async () => {
    const day = dates();
    for (const target of [{ hsn: hsn() }, { itemId: fx.items.pump }]) {
      await rate(accounts, { ...target, ratePct: '18.00', effectiveFrom: day(0) });
      await rate(accounts, {
        ...target,
        ratePct: '5.00',
        effectiveFrom: day(30),
        lastDay: day(60),
      });
      expect(await taxedAt(target, [29, 30, 59, 60, 61].map(day))).toEqual([
        '18.00',
        '5.00',
        '5.00',
        '5.00',
        '18.00',
      ]);
    }
  });

  it('takes a rate for one day alone', async () => {
    const code = hsn();
    const day = dates();
    await rate(accounts, { hsn: code, ratePct: '18.00', effectiveFrom: day(0) });
    await rate(accounts, { hsn: code, ratePct: '5.00', effectiveFrom: day(9), lastDay: day(9) });
    expect(await taxedAt({ hsn: code }, [8, 9, 10].map(day))).toEqual(['18.00', '5.00', '18.00']);
  });

  it('sets a sooner rate before one still to come, which follows it, with every change in the trail', async () => {
    const code = hsn();
    const day = dates();
    const first = await rate(accounts, { hsn: code, ratePct: '18.00', effectiveFrom: day(0) });
    const later = await rate(accounts, { hsn: code, ratePct: '12.00', effectiveFrom: day(100) });
    const recorded = memoryAuditSink();
    const sooner = await asPrincipal(accounts, (context) =>
      runCommand(
        setTaxRate,
        { context, audit: recorded, outbox },
        { hsn: code, ratePct: '5.00', effectiveFrom: day(50) },
      ),
    );
    created.rates.add(sooner.id);
    expect(sooner).toMatchObject({ effectiveFrom: day(50), lastDay: day(99) });
    expect(await taxedAt({ hsn: code }, [49, 50, 99, 100, 101].map(day))).toEqual([
      '18.00',
      '5.00',
      '5.00',
      '12.00',
      '12.00',
    ]);
    expect(recorded.records.map((r) => [r.aggregateId, r.before, r.after])).toEqual([
      [first.id, { lastDay: day(99) }, { lastDay: day(49) }],
      [sooner.id, null, expect.objectContaining({ ratePct: '5.00', lastDay: day(99) })],
    ]);
    // It may not run into the one to come, nor start with it.
    for (const input of [
      { effectiveFrom: day(20), lastDay: day(50) },
      { effectiveFrom: day(100) },
      { effectiveFrom: day(100), lastDay: day(120) },
    ]) {
      await expect(
        run(accounts, setTaxRate, { hsn: code, ratePct: '28.00', ...input }),
      ).rejects.toMatchObject({ details: { reason: 'tax_rate_overlap' } });
    }
    expect(await effectiveTo('tax_rates', later.id)).toBeNull();
  });

  it('leaves one rate a day when two people set one for the same code at the same moment', async () => {
    const code = hsn();
    const day = dates();
    await rate(accounts, { hsn: code, ratePct: '18.00', effectiveFrom: day(0) });
    const other = await createTestPrincipal('executive');
    const both = await Promise.allSettled([
      rate(accounts, { hsn: code, ratePct: '12.00', effectiveFrom: day(20) }),
      rate(other, { hsn: code, ratePct: '5.00', effectiveFrom: day(10) }),
    ]);
    expect(both.map((b) => b.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await taxedAt({ hsn: code }, [9, 10, 19, 20].map(day))).toEqual([
      '18.00',
      '5.00',
      '5.00',
      '12.00',
    ]);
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
      { hsn: hsn(), ratePct: '18.00', effectiveFrom: day(5), lastDay: day(4) },
    ]) {
      await expect(run(accounts, setTaxRate, input)).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  });
});

describe('tax.rate.take_back', () => {
  /** A rate and the one that followed it, both in the far-off years. */
  async function two(day: (days: number) => string) {
    const code = hsn();
    const first = await rate(accounts, { hsn: code, ratePct: '18.00', effectiveFrom: day(0) });
    const second = await rate(accounts, { hsn: code, ratePct: '12.00', effectiveFrom: day(30) });
    return { code, first, second };
  }

  it('is denied to roles without tax.rates.write and to an agent', async () => {
    const { second } = await two(dates());
    const input = { taxRateId: second.id, reason: 'Typed for the wrong code' };
    for (const principal of [
      await createTestPrincipal('general_manager'),
      await createTestPrincipal('sales_team_lead', [1]),
      principalFor('agent:sizing', [1]),
    ]) {
      await expect(run(principal, takeBackTaxRate, input)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    expect(await effectiveTo('tax_rates', second.id)).toBeNull();
  });

  it('is refused from fewer than every company, by the command and by the database', async () => {
    const { second } = await two(dates());
    for (const principal of [
      await createTestPrincipal('accounts', [1]),
      await createTestPrincipal('executive', [1, 2, 3]),
    ]) {
      await expect(
        run(principal, takeBackTaxRate, { taxRateId: second.id, reason: 'Wrong code' }),
      ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'tax_group_scope' } });
      await expect(
        asPrincipal(principal, ({ tx }) =>
          tx.execute(sql`select app.take_back_tax_rate(${second.id}::uuid)`),
        ),
      ).rejects.toMatchObject({ cause: { code: '42501' } });
      const offered = await asPrincipal(principal, async ({ tx }) =>
        tx.execute(sql`select app.unused_tax_rows()`),
      );
      expect(offered).toHaveLength(0);
    }
    expect(await effectiveTo('tax_rates', second.id)).toBeNull();
  });

  it('takes an unused rate away with its reason in the trail, and the one before goes on', async () => {
    const day = dates();
    const { code, first, second } = await two(day);
    const recorded = memoryAuditSink();
    const answer = await asPrincipal(accounts, (context) =>
      runCommand(
        takeBackTaxRate,
        { context, audit: recorded, outbox },
        { taxRateId: second.id, reason: '  The circular says 5 per cent  ' },
      ),
    );
    expect(answer).toEqual({ id: second.id, goesOnId: first.id });
    expect(await taxedAt({ hsn: code }, [29, 30, 31].map(day))).toEqual([
      '18.00',
      '18.00',
      '18.00',
    ]);
    expect(await effectiveTo('tax_rates', first.id)).toBeNull();
    expect(recorded.records.map((r) => [r.aggregateId, r.entityId, r.before, r.after])).toEqual([
      [
        second.id,
        null,
        {
          hsn: code,
          itemId: null,
          ratePct: '12.00',
          effectiveFrom: day(30),
          lastDay: null,
          sourceRef: null,
        },
        { takenBackReason: 'The circular says 5 per cent' },
      ],
      [first.id, null, { lastDay: day(29) }, { lastDay: null }],
    ]);
    // The right rate may now start on the very same day.
    await rate(accounts, { hsn: code, ratePct: '5.00', effectiveFrom: day(30) });
    expect(await taxedAt({ hsn: code }, [29, 30].map(day))).toEqual(['18.00', '5.00']);
    await expect(
      run(accounts, takeBackTaxRate, { taxRateId: second.id, reason: 'Twice' }),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'tax_row_gone' } });
  });

  it('joins the two pieces a rate with a last day had made', async () => {
    const code = hsn();
    const day = dates();
    await rate(accounts, { hsn: code, ratePct: '18.00', effectiveFrom: day(0) });
    const bounded = await rate(accounts, {
      hsn: code,
      ratePct: '5.00',
      effectiveFrom: day(30),
      lastDay: day(59),
    });
    await run(accounts, takeBackTaxRate, { taxRateId: bounded.id, reason: 'Ends a month later' });
    const rows = await asMigrator(
      (m) => m<{ rate: string; from: string; to: string | null }[]>`
        select rate_pct::text as rate, effective_from::text as from, effective_to::text as to
          from tax_rates where hsn = ${code}`,
    );
    expect(rows).toEqual([{ rate: '18.00', from: day(0), to: null }]);
  });

  it('needs a reason', async () => {
    const { second } = await two(dates());
    for (const reason of [undefined, '', '   ']) {
      await expect(
        run(accounts, takeBackTaxRate, { taxRateId: second.id, reason }),
      ).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });
});

describe('tax.composite.take_back', () => {
  const split = {
    segment: SEGMENT,
    goodsSharePct: '70.00',
    servicesSharePct: '30.00',
    goodsRatePct: '5.00',
    servicesRatePct: '18.00',
  };

  it('is denied without tax.rates.write and refused from one company', async () => {
    const day = dates();
    const made = await rule(accounts, { ...split, effectiveFrom: day(0), lastDay: day(9) });
    const input = { compositeRuleId: made.id, reason: 'Wrong shares' };
    await expect(
      run(await createTestPrincipal('general_manager'), takeBackCompositeRule, input),
    ).rejects.toMatchObject({ code: 'forbidden' });
    const narrow = await createTestPrincipal('accounts', [2]);
    await expect(run(narrow, takeBackCompositeRule, input)).rejects.toMatchObject({
      code: 'forbidden',
      details: { reason: 'tax_group_scope' },
    });
    await expect(
      asPrincipal(narrow, ({ tx }) =>
        tx.execute(sql`select app.take_back_composite_rule(${made.id}::uuid)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    expect(await effectiveTo('composite_supply_rules', made.id)).toBe(day(10));
  });

  it('takes an unused split away, and the one before goes on to the last day it had', async () => {
    const day = dates();
    const first = await rule(accounts, { ...split, effectiveFrom: day(0), lastDay: day(99) });
    const wrong = await rule(accounts, {
      ...split,
      goodsSharePct: '30.00',
      servicesSharePct: '70.00',
      effectiveFrom: day(40),
      lastDay: day(99),
    });
    expect(await effectiveTo('composite_supply_rules', first.id)).toBe(day(40));
    const recorded = memoryAuditSink();
    await asPrincipal(accounts, (context) =>
      runCommand(
        takeBackCompositeRule,
        { context, audit: recorded, outbox },
        { compositeRuleId: wrong.id, reason: 'The shares were the wrong way round' },
      ),
    );
    expect(await effectiveTo('composite_supply_rules', first.id)).toBe(day(100));
    expect(recorded.records.map((r) => [r.aggregateId, r.after])).toEqual([
      [wrong.id, { takenBackReason: 'The shares were the wrong way round' }],
      [first.id, { lastDay: day(99) }],
    ]);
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
    expect(second).toMatchObject({ goodsSharePct: '60.00', lastDay: null });
    expect(await effectiveTo('composite_supply_rules', first.id)).toBe(day(10));
    await expect(
      run(accounts, setCompositeRule, { ...split, effectiveFrom: day(10) }),
    ).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'composite_rule_overlap' },
    });
    // A bounded split inside the open one: the open split carries on after it (DOM-7).
    await rule(accounts, { ...split, effectiveFrom: day(20), lastDay: day(29) });
    expect(await effectiveTo('composite_supply_rules', second.id)).toBe(day(20));
    const after = await asMigrator(
      (m) => m<{ goods: string; services: string; to: string | null }[]>`
        select goods_share_pct::text as goods, services_share_pct::text as services,
               effective_to::text as to
          from composite_supply_rules where segment = ${SEGMENT} and effective_from = ${day(30)}`,
    );
    expect(after).toEqual([{ goods: '60.00', services: '40.00', to: null }]);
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
      run(narrow, setCompositeRule, { ...split, effectiveFrom: day(0), lastDay: day(4) }),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'tax_group_scope' } });
    await expect(
      asPrincipal(narrow, ({ tx }) =>
        tx.execute(sql`insert into composite_supply_rules
          (id, segment, goods_share_pct, services_share_pct, goods_rate_pct, services_rate_pct,
           effective_from, effective_to, created_by)
          values (${newId()}, ${SEGMENT}, 70.00, 30.00, 5.00, 18.00, ${day(0)}, ${day(5)}, ${narrow.id})`),
      ),
    ).rejects.toSatisfy(refusedByPolicy);
    const closed = await rule(accounts, { ...split, effectiveFrom: day(0), lastDay: day(4) });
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
          (r) => r.hsn === code && r.lastDay === null,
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
    expect(answer).toMatchObject({ ratePct: '5.00', lastDay: null });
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
          (r) => r.segment === SEGMENT && r.lastDay === null,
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
