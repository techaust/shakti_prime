import { IncentiveAccrualStateSchema, IncentiveReleaseSchema, newId } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { transition, type Actor } from '../../state-machines/define-machine';
import {
  incentiveAccrualMachine,
  type IncentiveAccrualEvent,
} from '../../state-machines/machines/incentive-accrual';

// HR3: what the incentive commands share (docs/03-roadmap-appendix/phase5.md §8.3). Every read and
// write goes through the HR3 definers, which check the caller and the company again; these helpers
// only shape what they answer and ask.

/** The one value a definer answers, as `v`. */
export async function one<T>(ctx: CommandContext, query: SQL): Promise<T | null> {
  const [row] = (await ctx.tx.execute(query)) as unknown as { v: T | null }[];
  return row?.v ?? null;
}

/** A calendar month `2026-11` as its first day, `2026-11-01`. */
export const monthStart = (month: string): string => `${month}-01`;

/** The month after `month`, as its first day. */
export function nextMonthStart(month: string): string {
  const [year = 0, mon = 0] = month.split('-').map(Number);
  return mon === 12
    ? `${String(year + 1)}-01-01`
    : `${String(year)}-${String(mon + 1).padStart(2, '0')}-01`;
}

/** What `app.incentive_order_facts()` answers: an order and its earned accruals as they stand. */
export const OrderIncentiveFacts = z.object({
  orderId: z.string(),
  state: z.string(),
  /** A Tally receipt's link left it owing nothing (TC3's `finance.order.paid` moment). */
  paid: z.boolean(),
  accruals: z.array(
    z.object({
      id: z.string(),
      state: IncentiveAccrualStateSchema,
      /** The events that have moved it already (`released_on_event`), oldest first. */
      events: z.array(z.string()),
      partner: z.boolean(),
      releaseOn: IncentiveReleaseSchema.nullable(),
      commissionReleased: z.boolean(),
      commissionCancelled: z.boolean(),
    }),
  ),
});
export type OrderIncentiveFacts = z.infer<typeof OrderIncentiveFacts>;

/** One movement asked of a definer: which accrual, from the state the command saw. */
export interface Movement {
  id: string;
  accrualId: string;
  kind: Exclude<IncentiveAccrualEvent, 'accrue'>;
  from: z.infer<typeof IncentiveAccrualStateSchema>;
  eventId?: string;
  reason?: string;
}

/**
 * Each movement through the `incentive-accrual` machine as `actor` fires it, then one audit row per
 * accrual: its state before and after, never an amount.
 */
export function moveThroughMachine(
  ctx: CommandContext,
  actor: Actor,
  entityId: number,
  moves: readonly Omit<Movement, 'id'>[],
  facts: { partner: boolean; settledByCreditNote: boolean } = {
    partner: false,
    settledByCreditNote: false,
  },
): Movement[] {
  return moves.map((m) => {
    const { to } = transition(incentiveAccrualMachine, { state: m.from, ...facts }, m.kind, {
      actor,
      now: ctx.now,
      params: { reason: m.reason ?? null },
    });
    ctx.audit({
      aggregateType: 'incentive_accrual',
      aggregateId: m.accrualId,
      entityId,
      before: { state: m.from },
      after: m.reason === undefined ? { state: to } : { state: to, cancelReason: m.reason },
    });
    return { ...m, id: newId() };
  });
}

/** The platform's moves of an order's accruals (`app.incentive_move()`); answers how many moved. */
export async function recordMoves(
  ctx: CommandContext,
  entityId: number,
  moves: readonly Movement[],
): Promise<number> {
  if (moves.length === 0) return 0;
  const moved = await one<number>(
    ctx,
    sql`select app.incentive_move(${JSON.stringify({ entityId, rows: moves })}::jsonb) as v`,
  );
  return moved ?? 0;
}

/** Postgres's array literal for a list of ids. */
export const uuidArray = (ids: readonly string[]): SQL => sql`${`{${ids.join(',')}}`}::uuid[]`;

/** The platform as the machine knows it, for the job or worker named. */
export const platformActor = (job: string): Actor => ({ kind: 'system', job });
