import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { DispatchStateSchema } from '../inventory/dispatch';
import { QcInspectionStateSchema } from '../projects/qc';
import { VisitStandingSchema } from '../projects/schedule';
import { StaffRoleKeySchema } from '../roles';
import { CalendarDateSchema } from '../tax/engine';
import { HomeMarkDto, HomePersonDto, HomeStepDto, HomeWaitingDto } from './home-day';

// What the homes of the work read beside a waiting line (docs/runs/phase7/vs-home-work.md): the
// Store Manager's, the Inventory Manager's, the Project Manager's, the Field Engineer's, Accounts'
// and HR's. Every answer is one company's, read as the person acts in that company.

const count = z.number().int().min(0);

/** The purchase orders the table of goods coming in names. */
export const HOME_GOODS_IN_ROWS = 10;
/** The customers *Who to ask first* names. */
export const HOME_WHO_TO_ASK_ROWS = 5;
/** The names of others on leave beside one request for leave. */
export const HOME_AWAY_NAMES = 3;

/** An order on its way from a vendor. No amount: whoever reads stock reads this. */
export const HomeGoodsInRowDto = z
  .object({
    id: IdSchema,
    poNo: z.string(),
    vendorName: z.string(),
    hubName: z.string(),
    /** The item of its first line, and how many other lines it has. */
    firstItem: z.string(),
    moreItems: count,
    expectedAt: CalendarDateSchema.nullable(),
    /** The days since that day, once the order is late by the workshop's days; null before. */
    daysLate: z.number().int().min(1).nullable(),
  })
  .strict();
export type HomeGoodsInRowDto = z.infer<typeof HomeGoodsInRowDto>;

/**
 * Goods coming in: every order sent to its vendor and not yet received whole, the first of them by
 * the day they are due, and what stands on today's line: what came in, at its hour, and what is
 * expected today, which has no hour. A mark opens its purchase order.
 */
export const HomeGoodsInDto = z
  .object({
    entityId: EntityIdSchema,
    count,
    /** How many of them are late by the workshop's days. */
    late: count,
    rows: z.array(HomeGoodsInRowDto).max(HOME_GOODS_IN_ROWS),
    today: z.array(HomeMarkDto),
    /** What came in or is expected today and the line has no room for. */
    more: count,
  })
  .strict();
export type HomeGoodsInDto = z.infer<typeof HomeGoodsInDto>;

export const HomeScheduleInput = z
  .object({ day: z.enum(['today', 'tomorrow']).default('today') })
  .strict();
export type HomeScheduleInput = z.input<typeof HomeScheduleInput>;

/** A visit of the schedule's day. A time kept and not confirmed is one too, as on the schedule. */
export const HomeScheduledVisitDto = z
  .object({
    id: IdSchema,
    projectId: IdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    state: z.enum(['proposed', 'confirmed', 'done']),
    name: z.string().nullable(),
    place: z.string().nullable(),
    step: HomeStepDto,
    /**
     * The schedule marks it for this person: they are on two visits, away, have no time to travel,
     * or can go on no visit. A visit that is done never is.
     */
    clashes: z.boolean(),
    /** Why this person can go on no visit: they left the company, or cannot sign in yet. */
    gone: VisitStandingSchema.exclude(['goes']).nullable(),
    /** The other visits it clashes with for them; none where they are away then. */
    clashesWith: z.array(IdSchema),
  })
  .strict();
export type HomeScheduledVisitDto = z.infer<typeof HomeScheduledVisitDto>;

/**
 * One day of the visit schedule: how many visits it has, how many of them clash and are not over yet,
 * as the schedule's own band counts them, and a lane for each person who has a visit or is away. A crew's visit stands in the
 * lane of everybody in it. Why a person is away is not said.
 */
export const HomeScheduleDto = z
  .object({
    entityId: EntityIdSchema,
    day: CalendarDateSchema,
    visits: count,
    clashing: count,
    lanes: z.array(
      z
        .object({
          person: HomePersonDto,
          visits: z.array(HomeScheduledVisitDto),
          away: z.array(
            z.object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }).strict(),
          ),
        })
        .strict(),
    ),
    /** People with a visit or time away that day whom the lanes leave out. */
    moreLanes: count,
  })
  .strict();
export type HomeScheduleDto = z.infer<typeof HomeScheduleDto>;

export const HomeJobInput = z.object({ projectId: IdSchema }).strict();
export type HomeJobInput = z.input<typeof HomeJobInput>;

/** What a job of the engineer's own needs: the goods that left for it, and its step's checklist. */
export const HomeJobDto = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    /** The deliveries that have left the hub, the latest first. */
    goods: z.array(
      z
        .object({
          dispatchNo: z.number().int(),
          state: DispatchStateSchema,
          departedAt: z.iso.datetime().nullable(),
          deliveredAt: z.iso.datetime().nullable(),
        })
        .strict(),
    ),
    /**
     * The checklist of the step the job stands at; null when that step has none. The phone keeps
     * the answers until they are sent, so here a check is sent or it is not.
     */
    check: z
      .object({ step: HomeStepDto, points: count, sent: QcInspectionStateSchema.nullable() })
      .strict()
      .nullable(),
  })
  .strict();
export type HomeJobDto = z.infer<typeof HomeJobDto>;

/** A customer with money past its date, as Payments due lists them. */
export const HomeWhoToAskRowDto = z
  .object({
    accountId: IdSchema,
    name: z.string().nullable(),
    /** The order, when the customer owes on one alone; else how many orders. */
    order: z.object({ id: IdSchema, soNo: z.string() }).strict().nullable(),
    orders: z.number().int().min(1),
    oldestDueOn: CalendarDateSchema,
    daysLate: z.number().int().min(1),
    lastReminderOn: CalendarDateSchema.nullable(),
    /** All they owe today, a part not yet late included, as the page they open says. */
    owed: MoneySchema,
  })
  .strict();
export type HomeWhoToAskRowDto = z.infer<typeof HomeWhoToAskRowDto>;

/** Who to ask first: the customers with money past its date, the longest late first. */
export const HomeWhoToAskDto = z
  .object({
    entityId: EntityIdSchema,
    /** How many there are, and what of their money is past its date. */
    customers: count,
    pastDue: MoneySchema,
    rows: z.array(HomeWhoToAskRowDto).max(HOME_WHO_TO_ASK_ROWS),
  })
  .strict();
export type HomeWhoToAskDto = z.infer<typeof HomeWhoToAskDto>;

const summed = z.object({ count, total: MoneySchema }).strict();

/**
 * What the day's money comes to: the claims to check and to pay, the credit notes to write, the
 * money to give back to customers,
 * the receipts in Tally that have no order, and the reminders sent to customers today. A purchase in Tally has no order either, and is
 * never in the sum: its amount is a supplier's rate.
 */
export const HomeMoneyWorkDto = z
  .object({
    entityId: EntityIdSchema,
    claimsToCheck: summed,
    claimsToPay: summed,
    /** The credit notes to write in Tally, for who sees to payments; none for anybody else. */
    creditNotes: summed,
    /** The orders with money to give back, for who settles it; none for anybody else. */
    toGiveBack: summed,
    receiptsUnmatched: summed,
    reminders: z
      .object({
        count,
        /** When the first and the last of today were sent. */
        from: z.iso.datetime().nullable(),
        to: z.iso.datetime().nullable(),
      })
      .strict(),
  })
  .strict();
export type HomeMoneyWorkDto = z.infer<typeof HomeMoneyWorkDto>;

/** What an approver weighs beside a request for leave. The kind of leave and its note never. */
export const HomeLeaveBesideDto = z
  .object({
    id: IdSchema,
    /** The working days it takes, and what the person has left of that leave before it. */
    days: z.number(),
    left: z.number(),
    /** Who else of the company is away on some day of it, of those the reader may see. */
    away: z.object({ count, names: z.array(z.string()).max(HOME_AWAY_NAMES) }).strict(),
  })
  .strict();
export type HomeLeaveBesideDto = z.infer<typeof HomeLeaveBesideDto>;

/** The leave to decide with what an approver weighs beside each request shown. */
export const HomeLeaveAskedDto = z
  .object({ waiting: HomeWaitingDto, beside: z.array(HomeLeaveBesideDto) })
  .strict();
export type HomeLeaveAskedDto = z.infer<typeof HomeLeaveAskedDto>;

/** The check-ins and the corrections to decide: one queue, as Attendance has it. */
export const HomeAttendanceToDecideDto = HomeWaitingDto.extend({
  checkIns: count,
  corrections: count,
}).strict();
export type HomeAttendanceToDecideDto = z.infer<typeof HomeAttendanceToDecideDto>;

export const HomeNotInInput = z.object({ employeeIds: z.array(IdSchema).max(50) }).strict();
export type HomeNotInInput = z.input<typeof HomeNotInInput>;

/**
 * The role a person holds in the company, for the table of who is not in yet; null for one who
 * signs in and has no role there, such as a person of another company of the group.
 */
export const HomePersonRoleDto = z
  .object({ employeeId: IdSchema, roleKey: StaffRoleKeySchema.nullable() })
  .strict();
export type HomePersonRoleDto = z.infer<typeof HomePersonRoleDto>;
