import { z } from 'zod';
import { AgentNameSchema } from '../api/worker-jobs';
import { MoneySchema, SignedMoneySchema } from '../catalogue/enums';
import { SegmentSchema } from '../crm/enums';
import { EntityIdSchema } from '../ids';

/**
 * RP1a's parts of the home pages (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01, BLUEPRINT
 * §8.10): the Executive's sales by segment, cash and collections, and agents' runs and AI spend;
 * the General Manager's service limits. Counts and selling values only: no cost or margin (RP1b
 * adds those under `finance.cost.read`).
 */

const count = z.number().int().min(0);

/** Orders confirmed this month in one segment: how many, and their value. */
export const SegmentSalesDto = z
  .object({ segment: SegmentSchema, orders: count, ordersValue: MoneySchema })
  .strict();
export type SegmentSalesDto = z.infer<typeof SegmentSalesDto>;

/** One company's orders confirmed this month by segment, segments with none left out. */
export const SalesBySegmentHomeDto = z
  .object({ entityId: EntityIdSchema, segments: z.array(SegmentSalesDto) })
  .strict();
export type SalesBySegmentHomeDto = z.infer<typeof SalesBySegmentHomeDto>;

/** The Executive's sales by segment: per company, and the group's total per segment. */
export const SalesBySegmentOverviewDto = z
  .object({ companies: z.array(SalesBySegmentHomeDto), total: z.array(SegmentSalesDto) })
  .strict();
export type SalesBySegmentOverviewDto = z.infer<typeof SalesBySegmentOverviewDto>;

/**
 * One company's money still to come in today (the ageing view's totals): all of it, and the part
 * more than `beyondDays` days past its due date; and (TC3) the money received this month in India,
 * the Tally receipts linked to its orders by their voucher dates, a receipt's undoing taken off.
 */
export const CashHomeDto = z
  .object({
    entityId: EntityIdSchema,
    outstanding: MoneySchema,
    beyond: MoneySchema,
    beyondDays: z.number().int().min(1),
    // TC3's part (point 10).
    receivedThisMonth: SignedMoneySchema,
  })
  .strict();
export type CashHomeDto = z.infer<typeof CashHomeDto>;

export const CashTotalDto = CashHomeDto.omit({ entityId: true }).strict();
export type CashTotalDto = z.infer<typeof CashTotalDto>;

export const CashOverviewDto = z
  .object({ companies: z.array(CashHomeDto), total: CashTotalDto })
  .strict();
export type CashOverviewDto = z.infer<typeof CashOverviewDto>;

/**
 * One agent in one company: its runs this month, and what its model calls came to today and this
 * month; and (AU1) its suggestions people decided in the promotion report's window, those approved
 * as proposed, and that share (null with none decided). The three are null for a viewer the
 * promotion report does not open.
 */
export const AgentHomeDto = z
  .object({
    entityId: EntityIdSchema,
    agent: AgentNameSchema,
    runsMonthToDate: count,
    spendToday: MoneySchema,
    spendMonthToDate: MoneySchema,
    // AU1's part (point 10).
    decided: count.nullable(),
    unedited: count.nullable(),
    uneditedShare: z.number().min(0).max(1).nullable(),
  })
  .strict();
export type AgentHomeDto = z.infer<typeof AgentHomeDto>;

export const AgentsOverviewDto = z
  .object({
    agents: z.array(AgentHomeDto),
    /** The promotion report's window the decisions are counted over, in days. */
    decisionDays: z.number().int().min(1),
    spendToday: MoneySchema,
    spendMonthToDate: MoneySchema,
  })
  .strict();
export type AgentsOverviewDto = z.infer<typeof AgentsOverviewDto>;

/**
 * One service figure: how many, and the time of the oldest (or, for what lapses soon, of the
 * first to lapse); `at` is null when there are none.
 */
export const SlaFigureDto = z.object({ count, at: z.iso.datetime().nullable() }).strict();
export type SlaFigureDto = z.infer<typeof SlaFigureDto>;

/**
 * The General Manager's service limits in one company, each only where the viewer's grants read
 * it (null otherwise): callbacks due now, orders held for credit, quotes lapsing within the
 * expiry notice's window, reservations lapsing within the reminder's days, and purchase orders
 * past their expected date by the workshop's days, and (D2) dispatches ready above the e-way bill
 * threshold with no e-way bill recorded, the oldest by when it became ready, and (TC3) the Tally
 * vouchers waiting in the review queue, the oldest by when it began to wait. First calls past the
 * pipeline's limit are the response times beside them.
 */
export const ManagerSlaDto = z
  .object({
    entityId: EntityIdSchema,
    callbacksDue: SlaFigureDto.nullable(),
    ordersHeld: SlaFigureDto.nullable(),
    quotesLapsing: SlaFigureDto.nullable(),
    reservationsLapsing: SlaFigureDto.nullable(),
    purchaseOrdersOverdue: SlaFigureDto.nullable(),
    // D2's part (point 10).
    ewayBillsMissing: SlaFigureDto.nullable(),
    // TC3's part (point 10).
    vouchersUnlinked: SlaFigureDto.nullable(),
  })
  .strict();
export type ManagerSlaDto = z.infer<typeof ManagerSlaDto>;
