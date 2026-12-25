import {
  DomainError,
  newId,
  RecordStockValuationInput,
  ReviseStockValuationInput,
  StockValuationCheckDto,
  type MoneyChangeDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, desc, eq } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand, type Requirement } from '../../command/define-command';
import { raced } from '../../command/raced';
import { toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { readStockValuation } from '../../queries/inventory/stock';
import { monthEndOf, readStockValuationHistory } from '../../queries/finance/stock-valuation';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * The monthly stock valuation check (docs/03-roadmap-appendix/phase5.md §7.3, FIN-06). Accounts
 * set Tally's closing stock value for a company's month beside the BOS's own value at the close of
 * the month's last day (`readStockValuation`, H1), with the difference and a note. Adjustments are
 * made in Tally (BLUEPRINT §8.8); the BOS keeps the record only.
 *
 * Both commands need `finance.recon.write` (reconciling with Tally) and `finance.cost.read` (the
 * values) for the company, and `inventory.stock.read` for it, which the valuation reads the
 * company's movements with: without it the BOS value would be read short. People only. The values
 * stay in the check's own DTO: the audit row records the company, the month and the version of the
 * input (`auditInput`, so neither Tally's figure nor the note reaches it, even for a refused call)
 * and of the change, and no event is written.
 */

const ALSO_REQUIRES: readonly Requirement[] = [
  { permission: 'finance.cost.read', minScope: 'entity' },
  { permission: 'inventory.stock.read', minScope: 'entity' },
];

const t = schema.stockValuationChecks;

/** The month's last day, once the month is over in India; refused while it is still running. */
function closedMonthEnd(ctx: CommandContext, month: string): string {
  const monthEnd = monthEndOf(month);
  if (monthEnd >= istCalendarDate(ctx.now)) {
    throw new DomainError('validation_failed', `month ${month} is not over`, {
      reason: 'stock_check_month_open',
    });
  }
  return monthEnd;
}

async function currentVersion(ctx: CommandContext, entityId: number, monthEnd: string) {
  const [row] = await ctx.tx
    .select({ id: t.id, version: t.version, bosValue: t.bosValue })
    .from(t)
    .where(and(eq(t.entityId, entityId), eq(t.monthEnd, monthEnd)))
    .orderBy(desc(t.version))
    .limit(1);
  return row;
}

async function readBack(
  ctx: CommandContext,
  entityId: number,
  month: string,
  id: string,
): Promise<StockValuationCheckDto> {
  const history = await readStockValuationHistory(ctx, { entityId, month });
  const check = history.versions.find((v) => v.id === id);
  if (!check) throw new DomainError('internal', `stock check ${id} was not read back`);
  return check;
}

/**
 * The refusal of a month that a colleague recorded or corrected since the page was read: with what
 * is recorded now and by whom, as the month's own page says it, so the person can go on from there.
 */
async function monthMoved(
  ctx: CommandContext,
  { entityId, month }: { entityId: number; month: string },
  reason: 'stock_check_exists' | 'stock_check_corrected',
): Promise<DomainError> {
  const [now] = (await readStockValuationHistory(ctx, { entityId, month })).versions;
  return new DomainError('conflict', `the check of ${month} is not as it was shown`, {
    reason,
    ...(now === undefined
      ? {}
      : {
          changed: {
            what: 'month_stock',
            version: now.version,
            bosValue: now.bosValue,
            tallyValue: now.tallyValue,
            note: now.note,
            by: now.recordedByName,
          } satisfies MoneyChangeDto,
        }),
  });
}

/** One version of a month is written once: the second of two at once is told of the first. */
const VERSION_UNIQUE = 'stock_valuation_checks_version_unique';

/**
 * `finance.stock_valuation.record`: the first check of a company's month, once the month is over.
 * The BOS value is read now, at the close of the month's last day, and kept as read; the person set
 * Tally's figure beside the one they were shown, so another one is refused, not kept.
 */
export const recordStockValuation = defineCommand({
  name: 'finance.stock_valuation.record',
  permission: 'finance.recon.write',
  minScope: 'entity',
  alsoRequires: ALSO_REQUIRES,
  peopleOnly: true,
  input: RecordStockValuationInput,
  output: StockValuationCheckDto,
  auditInput: ({ entityId, month }) => ({ entityId, month }),
  auditFields: ['monthEnd', 'version'],
  constraintReasons: { [VERSION_UNIQUE]: 'stock_check_exists' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const monthEnd = closedMonthEnd(ctx, input.month);
    if ((await currentVersion(ctx, input.entityId, monthEnd)) !== undefined) {
      throw await monthMoved(ctx, input, 'stock_check_exists');
    }
    const valuation = await readStockValuation(ctx, { entityId: input.entityId, asOf: monthEnd });
    if (toPaise(valuation.total) !== toPaise(input.shownValue)) {
      throw new DomainError('conflict', `the stock of ${input.month} is not worth what was shown`, {
        reason: 'stock_value_changed',
      });
    }
    const id = newId();
    const first = {
      id,
      entityId: input.entityId,
      monthEnd,
      version: 1,
      bosValue: valuation.total,
      tallyValue: input.tallyValue,
      tallySource: 'entered',
      note: input.note ?? null,
      createdBy: ctx.principal.id,
    };
    await raced(
      ctx,
      VERSION_UNIQUE,
      () => ctx.tx.insert(t).values(first),
      () => monthMoved(ctx, input, 'stock_check_exists'),
    );
    ctx.audit({
      aggregateType: 'stock_valuation_check',
      aggregateId: id,
      entityId: input.entityId,
      after: { monthEnd, version: 1 },
    });
    return readBack(ctx, input.entityId, input.month, id);
  },
});

/**
 * `finance.stock_valuation.revise`: a corrected Tally figure or note for a month already checked,
 * as the next version, with the reason. Refused when the version corrected is no longer the
 * current one, with what a colleague made of it. The BOS value is carried over as first recorded; every earlier version is kept.
 */
export const reviseStockValuation = defineCommand({
  name: 'finance.stock_valuation.revise',
  permission: 'finance.recon.write',
  minScope: 'entity',
  alsoRequires: ALSO_REQUIRES,
  peopleOnly: true,
  input: ReviseStockValuationInput,
  output: StockValuationCheckDto,
  auditInput: ({ entityId, month, version }) => ({ entityId, month, version }),
  auditFields: ['monthEnd', 'version'],
  constraintReasons: { [VERSION_UNIQUE]: 'stock_check_corrected' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const monthEnd = monthEndOf(input.month);
    const current = await currentVersion(ctx, input.entityId, monthEnd);
    if (current === undefined) {
      throw new DomainError('not_found', `month ${input.month} has no check`, {
        reason: 'stock_check_missing',
      });
    }
    if (current.version !== input.version) {
      throw await monthMoved(ctx, input, 'stock_check_corrected');
    }
    const id = newId();
    const version = current.version + 1;
    const next = {
      id,
      entityId: input.entityId,
      monthEnd,
      version,
      bosValue: current.bosValue,
      tallyValue: input.tallyValue,
      tallySource: 'entered',
      note: input.note ?? null,
      reviseReason: input.reason,
      createdBy: ctx.principal.id,
    };
    await raced(
      ctx,
      VERSION_UNIQUE,
      () => ctx.tx.insert(t).values(next),
      () => monthMoved(ctx, input, 'stock_check_corrected'),
    );
    ctx.audit({
      aggregateType: 'stock_valuation_check',
      aggregateId: id,
      entityId: input.entityId,
      before: { monthEnd, version: current.version },
      after: { monthEnd, version },
    });
    return readBack(ctx, input.entityId, input.month, id);
  },
});
