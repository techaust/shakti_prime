import {
  newId,
  type Principal,
  type StockValuationCheckDto,
  type StockValuationCheckPageDto,
  type StockValuationHistoryDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import {
  recordStockValuation,
  reviseStockValuation,
} from '../../src/commands/finance/stock-valuation';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { encodeCursor } from '../../src/queries/parse-input';
import {
  listStockValuationChecks,
  monthEndOf,
  readMonthStockValue,
  readStockValuationHistory,
} from '../../src/queries/finance/stock-valuation';
import { readStockValuation } from '../../src/queries/inventory/stock';
import { readTallyWorkCounts } from '../../src/queries/finance/tally-work';
import { stockMove } from '../../src/stock/move';
import { heldCommand, meets } from '../held-command';
import { stockFixture, type StockFixture } from '../stock/stock-fixture';

// FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3, §13): the BOS
// value read from the ledger at the month's close and kept as first recorded, set beside an
// entered Tally figure; one check per company and month, corrected only by a new version; access
// by grant. Company 3's months of 1995 are this file's own: stock moved by this file is dated into
// them as the table owner. Every value is a synthetic test figure, never a client's.

const E = 3;
const JUNE = '1995-06';
const MAY = '1995-05';

let f: StockFixture;
let accounts: Principal;
let accountsOther: Principal;
let exec: Principal;
let gm: Principal;
let inventory: Principal;

async function removeChecks(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from stock_valuation_checks
                where entity_id = ${E} and month_end between '1995-01-01' and '1995-12-31'`;
    }),
  );
}

/** Moves stock of this file's item into company 3 now, then dates the movement into June 1995. */
async function stockInJune(bin: string, qty: string, unitCost: string): Promise<void> {
  await asPrincipal(exec, ({ tx }) =>
    stockMove(tx, [
      { reason: 'adjust_gain', entityId: E, itemId: f.cable, toBinId: bin, qty, unitCost },
    ]),
  );
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update stock_movements set moved_at = '1995-06-15T06:00:00Z'
                where entity_id = ${E} and item_id = ${f.cable} and to_bin_id = ${bin}`;
    }),
  );
}

/** Company 3's BOS value at the close of a day, as Accounts reads it. */
async function bosValue(asOf: string): Promise<string> {
  return (await asPrincipal(accounts, (ctx) => readStockValuation(ctx, { entityId: E, asOf })))
    .total;
}

const paise = (money: string): bigint => BigInt(money.replace('.', ''));
const money = (p: bigint): string =>
  `${(p / 100n).toString()}.${(p % 100n).toString().padStart(2, '0')}`;

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

/** What the page of the month says of a version, which a refusal gives in place of the old one. */
const asRecorded = (check: StockValuationCheckDto) => ({
  what: 'month_stock',
  version: check.version,
  bosValue: check.bosValue,
  tallyValue: check.tallyValue,
  note: check.note,
  by: check.recordedByName,
});

/** What a refused call says changed. */
async function changedOf(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  return (error as { details?: { changed?: unknown } } | undefined)?.details?.changed;
}

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
): Promise<{ code: string | undefined; reason: unknown }> {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason };
}

beforeAll(async () => {
  await removeChecks();
  accounts = await createTestPrincipal('accounts', [E]);
  accountsOther = await createTestPrincipal('accounts', [1]);
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [E]);
  inventory = await createTestPrincipal('inventory_manager', [E]);
  f = await stockFixture(exec.id);
});
afterAll(async () => {
  await removeChecks();
  await closeDb();
});

describe('readMonthStockValue (the form’s value before a month is recorded)', () => {
  const value = (who: Principal, month: string, entityId = E, at?: Date) =>
    asPrincipal(who, (ctx) => readMonthStockValue(ctx, { entityId, month }, at));

  it('is the value the record then keeps, and says a month is recorded once it is', async () => {
    const march = '1995-03';
    const shown = await value(accounts, march);
    expect(shown).toEqual({
      entityId: E,
      month: march,
      monthEnd: '1995-03-31',
      bosValue: await bosValue('1995-03-31'),
      recorded: false,
    });
    const kept = await run<StockValuationCheckDto>(accounts, recordStockValuation, {
      entityId: E,
      month: march,
      shownValue: shown.bosValue,
      tallyValue: '1.00',
    });
    expect(kept.bosValue).toBe(shown.bosValue);
    expect(await value(accounts, march)).toMatchObject({ recorded: true });
    await removeChecks();
  });

  it('answers no month still running, as the record does', async () => {
    // The last minute of April 1995 in India, and the first of May.
    const [last, first] = [new Date('1995-04-30T18:29:00Z'), new Date('1995-04-30T18:30:00Z')];
    await expect(value(accounts, '1995-04', E, last)).rejects.toMatchObject({
      code: 'validation_failed',
      details: { reason: 'stock_check_month_open' },
    });
    expect(await value(accounts, '1995-04', E, first)).toMatchObject({ monthEnd: '1995-04-30' });
  });

  it('is refused without finance.cost.read or the company’s movements, and in another company', async () => {
    expect((await value(exec, MAY)).bosValue).toBe(await bosValue(monthEndOf(MAY)));
    for (const who of [gm, inventory, accountsOther]) {
      await expect(value(who, MAY)).rejects.toMatchObject({ code: 'forbidden' });
    }
    await expect(value(accounts, MAY, 1)).rejects.toMatchObject({ code: 'forbidden' });
    // The grants of the record are asked for here too, so no value is read short.
    const without = {
      ...accounts,
      permissions: accounts.permissions.filter((g) => g.key !== 'inventory.stock.read'),
    };
    await expect(value(without, MAY)).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('the months still to record (Tally work)', () => {
  const months = async (who: Principal, at: string) =>
    (
      await asPrincipal(who, (ctx) =>
        readTallyWorkCounts(ctx, { entityId: E }, new Date(`${at}T06:00:00Z`)),
      )
    ).monthsToRecord;

  it('names the last month until the first is recorded, then every one missing since', async () => {
    const [other] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from stock_valuation_checks where entity_id = ${E}`,
    );
    // Only this file writes company 3's checks; another's would move the first month.
    expect(other?.n).toBe(0);
    expect(await months(accounts, '1995-06-10')).toEqual({ months: 1, oldest: '1995-05' });
    expect(await months(accounts, '1995-01-01')).toEqual({ months: 1, oldest: '1994-12' });
    for (const month of ['1995-02', '1995-04']) {
      await run(accounts, recordStockValuation, {
        entityId: E,
        month,
        shownValue: await bosValue(monthEndOf(month)),
        tallyValue: '1.00',
      });
    }
    // March and May are missing; June is still running.
    expect(await months(accounts, '1995-06-10')).toEqual({ months: 2, oldest: '1995-03' });
    expect(await months(accounts, '1995-03-05')).toEqual({ months: 0, oldest: null });
    await removeChecks();
  });

  it('is null for a person who may not read stock values', async () => {
    const without = {
      ...accounts,
      permissions: accounts.permissions.filter((g) => g.key !== 'finance.cost.read'),
    };
    expect(await months(without, '1995-06-10')).toBeNull();
  });
});

describe('finance.stock_valuation.record', () => {
  let june: StockValuationCheckDto;

  it('sets an entered Tally figure beside the BOS value at the month’s close', async () => {
    const before = await bosValue(monthEndOf(JUNE));
    // 10 metres at ₹123.45: ₹1,234.50 more stock in company 3 at the close of 30 June 1995.
    await stockInJune(f.binA, '10', '123.4500');
    const expected = money(paise(before) + 123450n);
    expect(await bosValue(monthEndOf(JUNE))).toBe(expected);
    const requestId = newId();
    june = await executeCommand(accounts, { entityIds: [E], requestId }, recordStockValuation, {
      entityId: E,
      month: JUNE,
      shownValue: expected,
      tallyValue: '1000.00',
      note: 'Checked against the stock summary',
    });
    expect(june).toMatchObject({
      entityId: E,
      month: JUNE,
      monthEnd: '1995-06-30',
      version: 1,
      bosValue: expected,
      tallyValue: '1000.00',
      tallySource: 'entered',
      difference: money(paise(expected) - 100000n),
      note: 'Checked against the stock summary',
      reviseReason: null,
    });
    expect(june.recordedByName).not.toBeNull();
    // The audit row names the company, the month and the version, never a value or the note.
    const rows = await asMigrator(
      (m) => m<{ input_json: unknown; after_json: unknown }[]>`
        select input_json, after_json from audit_logs where request_id = ${requestId}`,
    );
    expect(rows).toEqual([
      {
        input_json: { entityId: E, month: JUNE },
        after_json: { monthEnd: '1995-06-30', version: 1 },
      },
    ]);
    // No event carries it anywhere.
    const events = await asOutboxPublisher(
      (p) => p<{ id: string }[]>`select id from outbox_events where aggregate_id = ${june.id}`,
    );
    expect(events).toEqual([]);
  });

  it('records nothing beside another value than the one the person compared', async () => {
    const input = { entityId: E, month: '1995-02', tallyValue: '1.00' };
    const now = await bosValue('1995-02-28');
    expect(
      await failure(accounts, recordStockValuation, {
        ...input,
        shownValue: money(paise(now) + 1n),
      }),
    ).toEqual({ code: 'conflict', reason: 'stock_value_changed' });
    const [kept] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from stock_valuation_checks
         where entity_id = ${E} and month_end = '1995-02-28'`,
    );
    expect(kept?.n).toBe(0);
  });

  it('refuses a second check of the same month, and a month not over yet', async () => {
    expect(
      await failure(accounts, recordStockValuation, {
        entityId: E,
        month: JUNE,
        shownValue: '0.00',
        tallyValue: '1.00',
      }),
    ).toEqual({ code: 'conflict', reason: 'stock_check_exists' });
    expect(
      await changedOf(accounts, recordStockValuation, {
        entityId: E,
        month: JUNE,
        shownValue: '0.00',
        tallyValue: '1.00',
      }),
    ).toEqual(asRecorded(june));
    const thisMonth = istCalendarDate(new Date()).slice(0, 7);
    expect(
      await failure(accounts, recordStockValuation, {
        entityId: E,
        month: thisMonth,
        shownValue: '0.00',
        tallyValue: '1.00',
      }),
    ).toEqual({ code: 'validation_failed', reason: 'stock_check_month_open' });
  });

  it('recordStockValuation is forbidden without finance.recon.write and finance.cost.read', async () => {
    for (const principal of [gm, inventory]) {
      expect(
        await failure(principal, recordStockValuation, {
          entityId: E,
          month: MAY,
          shownValue: '0.00',
          tallyValue: '1.00',
        }),
      ).toMatchObject({ code: 'forbidden' });
    }
  });

  it('recordStockValuation is forbidden for another company outside the request', async () => {
    expect(
      await failure(accountsOther, recordStockValuation, {
        entityId: E,
        month: MAY,
        shownValue: '0.00',
        tallyValue: '1.00',
      }),
    ).toMatchObject({ code: 'forbidden' });
  });

  describe('finance.stock_valuation.revise', () => {
    it('corrects Tally’s figure as the next version, keeping the BOS value as first recorded', async () => {
      // Stock dated into June after the check: the ledger's value moves, the check's does not.
      await stockInJune(f.binB, '1', '50.0000');
      expect(await bosValue(monthEndOf(JUNE))).toBe(money(paise(june.bosValue) + 5000n));
      const revised = await run<StockValuationCheckDto>(accounts, reviseStockValuation, {
        entityId: E,
        month: JUNE,
        version: 1,
        tallyValue: '1234.50',
        reason: 'Tally figure retyped from the stock summary',
      });
      expect(revised).toMatchObject({
        version: 2,
        bosValue: june.bosValue,
        tallyValue: '1234.50',
        difference: money(paise(june.bosValue) - 123450n),
        note: null,
        reviseReason: 'Tally figure retyped from the stock summary',
      });
      const history = await asPrincipal(accounts, (ctx) =>
        readStockValuationHistory(ctx, { entityId: E, month: JUNE }),
      );
      expect(history.versions.map((v) => [v.version, v.tallyValue])).toEqual([
        [2, '1234.50'],
        [1, '1000.00'],
      ]);
      expect(history.versions[1]).toEqual(june);
    });

    it('refuses a correction of a version no longer current, and of a month not checked', async () => {
      expect(
        await failure(accounts, reviseStockValuation, {
          entityId: E,
          month: JUNE,
          version: 1,
          tallyValue: '1.00',
          reason: 'Late correction',
        }),
      ).toEqual({ code: 'conflict', reason: 'stock_check_corrected' });
      // It says what is recorded now and by whom, which is the version to go on from.
      const history = await asPrincipal(accounts, (ctx) =>
        readStockValuationHistory(ctx, { entityId: E, month: JUNE }),
      );
      const [now] = history.versions;
      if (now === undefined) throw new Error('no version of June');
      expect(now.version).toBe(2);
      expect(
        await changedOf(accounts, reviseStockValuation, {
          entityId: E,
          month: JUNE,
          version: 1,
          tallyValue: '1.00',
          reason: 'Late correction',
        }),
      ).toEqual(asRecorded(now));
      expect(
        await failure(accounts, reviseStockValuation, {
          entityId: E,
          month: '1995-01',
          version: 1,
          tallyValue: '1.00',
          reason: 'No check yet',
        }),
      ).toEqual({ code: 'not_found', reason: 'stock_check_missing' });
    });

    it('reviseStockValuation is forbidden to the GM, and for another company outside the request', async () => {
      const input = {
        entityId: E,
        month: JUNE,
        version: 2,
        tallyValue: '1.00',
        reason: 'Not theirs',
      };
      expect(await failure(gm, reviseStockValuation, input)).toMatchObject({ code: 'forbidden' });
      expect(await failure(accountsOther, reviseStockValuation, input)).toMatchObject({
        code: 'forbidden',
      });
    });
  });
});

describe('two people at one month at the same instant', () => {
  const APRIL = '1995-04';

  it('keeps one record, then one correction, and tells the other what it is', async () => {
    const colleague = await createTestPrincipal('accounts', [E]);
    const shownValue = await bosValue(monthEndOf(APRIL));
    const meet = async (command: AnyCommand, first: object, second: object) => {
      const month = { entityId: E, month: APRIL };
      const held = await heldCommand<StockValuationCheckDto>(
        colleague,
        command,
        { ...month, ...first },
        { entityIds: [E] },
      );
      let changed: unknown;
      const met = await meets(held, async () => {
        changed = await changedOf(accounts, command, { ...month, ...second });
      });
      expect(met.waited).toBe(true);
      expect(changed).toEqual(asRecorded(met.held));
      return met.held;
    };
    const recorded = await meet(
      recordStockValuation,
      { shownValue, tallyValue: '700.00', note: 'As counted' },
      { shownValue, tallyValue: '800.00' },
    );
    expect(recorded).toMatchObject({ version: 1, tallyValue: '700.00' });
    const corrected = await meet(
      reviseStockValuation,
      { version: 1, tallyValue: '710.00', reason: 'Retyped' },
      { version: 1, tallyValue: '820.00', reason: 'Counted again' },
    );
    expect(corrected).toMatchObject({ version: 2, tallyValue: '710.00' });
    // The version it was told is the one a further press corrects.
    const kept = await run<StockValuationCheckDto>(accounts, reviseStockValuation, {
      entityId: E,
      month: APRIL,
      version: 2,
      tallyValue: '820.00',
      reason: 'Counted again',
    });
    expect(kept).toMatchObject({ version: 3, tallyValue: '820.00' });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from stock_valuation_checks
                  where entity_id = ${E} and month_end = ${monthEndOf(APRIL)}`;
      }),
    );
  });
});

describe('the stock valuation reads', () => {
  it('lists a company’s months newest first at their current version, a page at a time', async () => {
    await run<StockValuationCheckDto>(exec, recordStockValuation, {
      entityId: E,
      month: MAY,
      shownValue: await bosValue(monthEndOf(MAY)),
      tallyValue: '0.00',
    });
    const page = await asPrincipal(accounts, (ctx) =>
      listStockValuationChecks(ctx, { entityId: E, limit: 60 }),
    );
    const mine = page.items.filter((c) => c.monthEnd.startsWith('1995-'));
    expect(mine.map((c) => [c.month, c.version])).toEqual([
      [JUNE, 2],
      [MAY, 1],
    ]);
    const next: StockValuationCheckPageDto = await asPrincipal(accounts, (ctx) =>
      listStockValuationChecks(ctx, {
        entityId: E,
        limit: 1,
        cursor: encodeCursor(monthEndOf(JUNE)),
      }),
    );
    expect(next.items.map((c) => c.month)).toEqual([MAY]);
  });

  it('are forbidden without finance.cost.read, and for another company outside the request', async () => {
    for (const principal of [gm, inventory, accountsOther]) {
      await expect(
        asPrincipal(principal, (ctx) => listStockValuationChecks(ctx, { entityId: E })),
      ).rejects.toMatchObject({ code: 'forbidden' });
      await expect(
        asPrincipal(principal, (ctx): Promise<StockValuationHistoryDto> =>
          readStockValuationHistory(ctx, { entityId: E, month: JUNE }),
        ),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
  });
});
