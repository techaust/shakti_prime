import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { AttendanceDecisionKindSchema } from '../hr/people-reads';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';

// Home's day (docs/runs/phase7/vs-home.md): what stands at an hour of the person's day (a lane of
// marks), what waits for them (one shape for every kind) and the figures of a week, a month and a
// day's people. Every answer is one company's, read as the person acts in that company.

const count = z.number().int().min(0);

/** The most marks a lane carries; `more` counts the rest. */
export const HOME_LANE_MARKS_MAX = 12;
/** What a caller's lane has on a team's day: the first late call, and so many of the next to come. */
export const HOME_TEAM_NEXT_MAX = 2;
/**
 * The most callers a team's day answers, of whom Home shows a few: it chooses them with what else
 * is late for each, so it needs them all. `moreLanes` counts any beyond.
 */
export const HOME_TEAM_LANES_MAX = 50;
/** The rows a waiting line names on Home. */
export const HOME_WAITING_ROWS = 3;
/** The most rows a page of a waiting line's own list carries. */
export const HOME_WAITING_PAGE_MAX = 50;

/** What can wait for a person on Home. Each kind counts, names and lists one set of records. */
export const HOME_WAITING_KINDS = [
  'callbacks_late',
  'team_calls_late',
  'chats_waiting',
  'leads_new',
  'first_calls_late',
  'leads_without_owner',
  'leads_handed_over',
  'quotes_lapsing_today',
  'quotes_unanswered',
  'orders_payment_late',
  'orders_held',
  'customers_past_due',
  'projects_late',
  'dispatches_without_eway',
  'dispatches_to_collect',
  'purchase_orders_to_approve',
  'purchase_orders_late',
  'price_lists_unpriced',
  'people_not_in',
  'leave_to_decide',
  'claims_to_check',
  // The homes of the work (docs/runs/phase7/vs-home-work.md).
  'dispatches_to_send',
  'counts_to_check',
  'claims_at_supplier',
  'visits_to_book',
  'checks_to_sign',
  'approvals_to_send',
  'papers_to_file',
  'tally_records_unmatched',
  'tally_checks_held',
  'claims_to_pay',
  'credit_notes_to_write',
  'money_to_give_back',
  'dealers_over_limit',
  'attendance_to_decide',
] as const;
export const HomeWaitingKindSchema = z.enum(HOME_WAITING_KINDS);
export type HomeWaitingKind = z.infer<typeof HomeWaitingKindSchema>;

/**
 * Which rows a waiting read answers: the first three for Home's line, or a page of up to fifty
 * after `cursor` for the kind's own list. The count beside them is always the whole set's.
 */
export const HomeWaitingInput = z
  .object({
    limit: z.number().int().min(1).max(HOME_WAITING_PAGE_MAX).default(HOME_WAITING_ROWS),
    cursor: z.string().min(1).max(500).optional(),
  })
  .strict();
export type HomeWaitingInput = z.infer<typeof HomeWaitingInput>;

/** The late calls of a team, or of one person of it. */
export const HomeTeamCallsInput = HomeWaitingInput.extend({
  personId: IdSchema.optional(),
}).strict();
export type HomeTeamCallsInput = z.input<typeof HomeTeamCallsInput>;

/** A page of one waiting line's own list, in one company of the person's. */
export const HomeListInput = z
  .object({
    kind: HomeWaitingKindSchema,
    entityId: EntityIdSchema,
    cursor: z.string().min(1).max(500).optional(),
    /** One person's part of the team's late calls, the one kind that is counted by person. */
    personId: IdSchema.optional(),
  })
  .strict()
  .refine((list) => list.personId === undefined || list.kind === 'team_calls_late');
export type HomeListInput = z.input<typeof HomeListInput>;

/** A person by id and name. */
export const HomePersonDto = z.object({ id: IdSchema, name: z.string() }).strict();
export type HomePersonDto = z.infer<typeof HomePersonDto>;

/** A project's step: its key, and its title when the template gives one of its own. */
export const HomeStepDto = z.object({ key: z.string(), title: z.string().nullable() }).strict();
export type HomeStepDto = z.infer<typeof HomeStepDto>;

/**
 * One record of a waiting line and the words that name it. `id` is the record the row opens: a
 * lead (callbacks, first calls, leads), a chat, a quote, an order, a customer, a project, a
 * dispatch, a purchase order, a price list, an employee, a leave, a claim, a stock count, a
 * warranty claim, a paper, a record or a check of Tally, a check-in or a correction, as the kind
 * says. An approval, a quality check and a step without a visit open their project, `projectId`. A
 * field a kind does not have, or the reader may not see, is null.
 */
export const HomeWaitingRowDto = z
  .object({
    id: IdSchema,
    at: z.iso.datetime(),
    /** The document's number as it is printed. */
    number: z.string().nullable().default(null),
    /** The customer, the vendor, the person or the price list. */
    name: z.string().nullable().default(null),
    /** The village of the site. */
    place: z.string().nullable().default(null),
    /** Who looks after the record; null when nobody does. */
    person: HomePersonDto.nullable().default(null),
    /** Whole days late. */
    days: count.nullable().default(null),
    /** What the record is worth or owes; a purchase order's only with `procurement.rate.read`. */
    amount: MoneySchema.nullable().default(null),
    /**
     * Why an order is held for credit today, for whoever may read the dealer's credit or release it,
     * or an approver may not approve a purchase order; of a team's late call, which call it is; and
     * of goods to be collected, the first thing that keeps them, or that Accounts sees to one the
     * reader may not know (`DispatchHoldSchema`).
     */
    reason: z.string().nullable().default(null),
    /** How far a held order takes its dealer over the limit today, for the same people. */
    overBy: MoneySchema.nullable().default(null),
    /** A held order whose credit is in order by now: it can be confirmed, and nobody decides. */
    ready: z.boolean().default(false),
    /** Whether the reader may decide this very record, where the record itself settles it. */
    mayDecide: z.boolean().nullable().default(null),
    /** How many items and kits of a price list have no price. */
    missing: count.nullable().default(null),
    step: HomeStepDto.nullable().default(null),
    /** The customer of a lead, whose page opens it. */
    accountId: IdSchema.nullable().default(null),
    /** The project of an approval, a quality check or a step without a visit, whose page opens it. */
    projectId: IdSchema.nullable().default(null),
    /** How many items differ in a count that waits for its check; only for who may correct stock. */
    differ: count.nullable().default(null),
    /** The credit limit of a dealer who is over it. */
    creditLimit: MoneySchema.nullable().default(null),
    /** Which page decides an attendance's row: the check-in's or the correction's. */
    decision: AttendanceDecisionKindSchema.nullable().default(null),
    /** The first and the last day a leave asks for, or the one day a check-in or correction is of. */
    from: CalendarDateSchema.nullable().default(null),
    to: CalendarDateSchema.nullable().default(null),
  })
  .strict();
export type HomeWaitingRowDto = z.infer<typeof HomeWaitingRowDto>;

/**
 * What waits, of one kind in one company: how many records, when the first began to wait (or when
 * the first lapses, by `time`), and a page of them, the oldest first.
 */
export const HomeWaitingDto = z
  .object({
    kind: HomeWaitingKindSchema,
    entityId: EntityIdSchema,
    count,
    at: z.iso.datetime().nullable(),
    time: z.enum(['since', 'until']),
    /** Whether the limit the kind is judged by is set; null for a kind that has none. */
    limitSet: z.boolean().nullable().default(null),
    /** How many of them are past that limit, for a kind that also holds those that are not. */
    late: count.nullable().default(null),
    /** How many goods to be collected cannot leave yet; null for a kind nothing holds back. */
    held: count.nullable().default(null),
    /** How many of them are the whole group's, so that every company answers the same ones. */
    shared: count.default(0),
    rows: z.array(HomeWaitingRowDto).max(HOME_WAITING_PAGE_MAX),
    next: z.string().nullable(),
  })
  .strict();
export type HomeWaitingDto = z.infer<typeof HomeWaitingDto>;

/** The late first calls with who holds them; `person` is null for leads nobody owns. */
export const HomeFirstCallsDto = HomeWaitingDto.extend({
  people: z.array(
    z.object({ person: HomePersonDto.nullable(), count, at: z.iso.datetime() }).strict(),
  ),
}).strict();
export type HomeFirstCallsDto = z.infer<typeof HomeFirstCallsDto>;

/** Which call of a lead is late, in the `reason` of a row of `team_calls_late`. */
export const HOME_LATE_CALLS = ['callback', 'first_call'] as const;

/**
 * The late calls of a team, one a lead: a callback whose time has passed, or no call at all past
 * the first-call limit; with who has to make them, the most first.
 */
export const HomeTeamCallsDto = HomeWaitingDto.extend({
  people: z.array(
    z
      .object({
        person: HomePersonDto,
        count,
        /** How many of them are first calls. */
        first: count,
        at: z.iso.datetime(),
      })
      .strict(),
  ),
}).strict();
export type HomeTeamCallsDto = z.infer<typeof HomeTeamCallsDto>;

/**
 * The customers with a payment past its due date and what they owe of it, by days past the date
 * at the ageing view's own limits (`bucketDays`). Money not yet due is never in it.
 */
export const HomePastDueDto = HomeWaitingDto.extend({
  asOf: CalendarDateSchema,
  amount: MoneySchema,
  bucketDays: z.tuple([count, count, count]),
  buckets: z
    .object({
      first: MoneySchema,
      second: MoneySchema,
      third: MoneySchema,
      beyond: MoneySchema,
    })
    .strict(),
}).strict();
export type HomePastDueDto = z.infer<typeof HomePastDueDto>;

/** The lanes of the day line. */
export const HOME_LANES = ['callbacks', 'quotes', 'visits', 'left', 'to_leave'] as const;
export const HomeLaneKeySchema = z.enum(HOME_LANES);
export type HomeLaneKey = z.infer<typeof HomeLaneKeySchema>;

export const HomeMarkToneSchema = z.enum(['done', 'to_come', 'late', 'proposed']);
export type HomeMarkTone = z.infer<typeof HomeMarkToneSchema>;

/**
 * One thing on the day line at a time the product records. `opens` is the record it leads to: the
 * lead of a callback, the quote, the project of a visit, the dispatch.
 */
export const HomeMarkDto = z
  .object({
    id: IdSchema,
    opens: IdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime().nullable().default(null),
    /** The thing holds for the whole day, with no hour of its own today. */
    allDay: z.boolean().default(false),
    tone: HomeMarkToneSchema,
    number: z.string().nullable().default(null),
    name: z.string().nullable().default(null),
    place: z.string().nullable().default(null),
    /** Who makes the visit: the engineer or the crew. */
    who: z.string().nullable().default(null),
    step: HomeStepDto.nullable().default(null),
    /** The customer of a callback's lead. */
    accountId: IdSchema.nullable().default(null),
  })
  .strict();
export type HomeMarkDto = z.infer<typeof HomeMarkDto>;

/** A line of the day in one company, of one caller when `person` names them. */
export const HomeLaneDto = z
  .object({
    lane: HomeLaneKeySchema,
    entityId: EntityIdSchema,
    person: HomePersonDto.nullable().default(null),
    marks: z.array(HomeMarkDto).max(HOME_LANE_MARKS_MAX),
    more: count,
    /** How many things of the whole lane are late; only a caller's lane of a team says it. */
    late: count.default(0),
  })
  .strict();
export type HomeLaneDto = z.infer<typeof HomeLaneDto>;

/** The day line as the page puts it together: the day in India and its lanes. */
export const HomeDayDto = z
  .object({ day: CalendarDateSchema, lanes: z.array(HomeLaneDto) })
  .strict();
export type HomeDayDto = z.infer<typeof HomeDayDto>;

/** The person's own callbacks: today's on the line, the late ones, and the next still to come. */
export const HomeCallbacksDto = z
  .object({
    entityId: EntityIdSchema,
    lane: HomeLaneDto,
    late: HomeWaitingDto,
    next: HomeWaitingRowDto.nullable(),
  })
  .strict();
export type HomeCallbacksDto = z.infer<typeof HomeCallbacksDto>;

/** A team's callbacks still open today, a lane a caller. */
export const HomeTeamCallbacksDto = z
  .object({
    entityId: EntityIdSchema,
    lanes: z.array(HomeLaneDto).max(HOME_TEAM_LANES_MAX),
    moreLanes: count,
  })
  .strict();
export type HomeTeamCallbacksDto = z.infer<typeof HomeTeamCallbacksDto>;

/** The quotes of the person's own leads that end today, on the line and as a waiting line. */
export const HomeQuotesTodayDto = z
  .object({ entityId: EntityIdSchema, lane: HomeLaneDto, waiting: HomeWaitingDto })
  .strict();
export type HomeQuotesTodayDto = z.infer<typeof HomeQuotesTodayDto>;

/** A company's visits of the day, as its schedule shows them; `proposed` ones nobody confirmed yet. */
export const HomeVisitsDto = z
  .object({
    entityId: EntityIdSchema,
    lane: HomeLaneDto,
    done: count,
    toCome: count,
    late: count,
    proposed: count,
  })
  .strict();
export type HomeVisitsDto = z.infer<typeof HomeVisitsDto>;

/** The person's own visits: today's, and the next ones after today. */
export const HomeOwnVisitsDto = z
  .object({
    entityId: EntityIdSchema,
    lane: HomeLaneDto,
    next: z.array(HomeMarkDto),
    /** The visits after today beyond those of `next`. */
    moreNext: count,
  })
  .strict();
export type HomeOwnVisitsDto = z.infer<typeof HomeOwnVisitsDto>;

/** A company's dispatches of the day: those that left today and those ready to leave. */
export const HomeDispatchesDto = z
  .object({
    entityId: EntityIdSchema,
    left: HomeLaneDto,
    toLeave: HomeLaneDto,
    /** How many reached the customer or the other hub today. */
    delivered: count,
  })
  .strict();
export type HomeDispatchesDto = z.infer<typeof HomeDispatchesDto>;

const weeks = <T extends z.ZodType>(figure: T) =>
  z.object({ thisWeek: figure, lastWeek: figure }).strict().nullable();

/**
 * This week from Monday to today beside last week to the same day of the week, both days whole. A
 * figure is null for a reader without its grant; `firstCallsInTime` also when no limit is set.
 */
export const HomeWeekDto = z
  .object({
    entityId: EntityIdSchema,
    from: CalendarDateSchema,
    lastFrom: CalendarDateSchema,
    /** How many days of the week are counted: 1 on Monday to 7 on Sunday. */
    days: z.number().int().min(1).max(7),
    ordersConfirmed: weeks(count),
    firstCallLimitSet: z.boolean().nullable(),
    firstCallsInTime: weeks(z.object({ inTime: count, of: count }).strict()),
    visitsDone: weeks(count),
    dispatchesDelivered: weeks(count),
  })
  .strict();
export type HomeWeekDto = z.infer<typeof HomeWeekDto>;

/** Orders confirmed on one day of a month, counted and added up. */
export const HomeOrdersOnDayDto = z
  .object({ day: z.number().int().min(1).max(31), orders: count, value: MoneySchema })
  .strict();
export type HomeOrdersOnDayDto = z.infer<typeof HomeOrdersOnDayDto>;

const ordersAdded = z.object({ orders: count, value: MoneySchema }).strict();

/**
 * Orders confirmed by day, this month and last, with each month's sum up to `today`, the day of
 * the month (the whole of last month when it was shorter). Days with no order are left out.
 */
export const HomeOrdersByDayDto = z
  .object({
    entityId: EntityIdSchema,
    month: CalendarDateSchema,
    lastMonth: CalendarDateSchema,
    today: z.number().int().min(1).max(31),
    thisMonthDays: z.array(HomeOrdersOnDayDto),
    lastMonthDays: z.array(HomeOrdersOnDayDto),
    toDate: z.object({ thisMonth: ordersAdded, lastMonth: ordersAdded }).strict(),
  })
  .strict();
export type HomeOrdersByDayDto = z.infer<typeof HomeOrdersByDayDto>;

/**
 * A company's people today. The parts add up to `total`, everybody who works there today. Why a
 * person is on leave is never in it.
 */
export const HomePeopleDto = z
  .object({
    entityId: EntityIdSchema,
    day: CalendarDateSchema,
    total: count,
    /** Checked in and not out again, a check-in still under review included. */
    atWork: count,
    /** Checked in and out again. */
    goneHome: count,
    onLeave: count,
    /** A holiday of the company or the person's weekly day off. */
    dayOff: count,
    /** The shift begins later today. */
    startsLater: count,
    /** No shift is set, so nobody can say whether they are due. */
    noShift: count,
    /** The shift has begun and nothing is recorded, the earliest shift first. */
    notIn: HomeWaitingDto,
  })
  .strict();
export type HomePeopleDto = z.infer<typeof HomePeopleDto>;
