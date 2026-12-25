import { z } from 'zod';
import { AttendanceEventTypeSchema } from '../api/attendance';
import { StockCheckMonthSchema } from '../finance/stock-valuation';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import { AttendanceSiteDto } from './attendance';

// HR2 attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01):
// each day of a person's attendance as `classifyAttendanceDay()` decides it, the decisions on the
// check-ins F4 marked for review, and a request to correct a day, which changes it only once
// approved.

/**
 * The states of a request to correct a day (the `regularisation` machine): asked for, then
 * approved or rejected by a decider, or cancelled by the person who asked while it waits.
 */
export const REGULARISATION_STATES = ['requested', 'approved', 'rejected', 'cancelled'] as const;
export const RegularisationStateSchema = z.enum(REGULARISATION_STATES);
export type RegularisationState = z.infer<typeof RegularisationStateSchema>;

/** A decision on a check-in under review: it counts once accepted, and never once rejected. */
export const CHECK_IN_REVIEW_DECISIONS = ['accepted', 'rejected'] as const;
export const CheckInReviewDecisionSchema = z.enum(CHECK_IN_REVIEW_DECISIONS);
export type CheckInReviewDecision = z.infer<typeof CheckInReviewDecisionSchema>;

/**
 * A day's status, the first that applies in this order (`classifyAttendanceDay()`): not yet due
 * (before joining, after leaving, a day to come, or today before its window ends with nothing
 * recorded), on leave, a holiday, a weekly day off, a check-in waiting for review, absent, a half
 * day, late, present.
 */
export const ATTENDANCE_DAY_STATUSES = [
  'not_due',
  'on_leave',
  'holiday',
  'weekly_off',
  'waiting_review',
  'absent',
  'half_day',
  'late',
  'present',
] as const;
export const AttendanceDayStatusSchema = z.enum(ATTENDANCE_DAY_STATUSES);
export type AttendanceDayStatus = z.infer<typeof AttendanceDayStatusSchema>;

/**
 * What keeps a person from having to come on a day, the first that applies: approved leave, a
 * holiday, a weekly day off. The statuses of those names once the day is over.
 */
export const ATTENDANCE_DAYS_OFF = ['on_leave', 'holiday', 'weekly_off'] as const;
export const AttendanceDayOffSchema = z.enum(ATTENDANCE_DAYS_OFF);
export type AttendanceDayOff = z.infer<typeof AttendanceDayOffSchema>;

/** What is marked beside a day's status. */
export const ATTENDANCE_DAY_MARKS = [
  'late',
  'no_check_out',
  'regularised',
  'outside_geofence',
  'worked_on_day_off',
  'no_place',
  // A check-in at a job whose site is not entered: nobody can say how far it was made from it.
  'no_job_site',
] as const;
export const AttendanceDayMarkSchema = z.enum(ATTENDANCE_DAY_MARKS);
export type AttendanceDayMark = z.infer<typeof AttendanceDayMarkSchema>;

/**
 * Where a person is on a day, for the team's day, the staff list and Home
 * (`attendancePresence()`): came in on time or late; a check-in still waiting for a decision; on
 * leave; a day off or a holiday; their shift starts later; no shift, so nobody knows when they
 * should come; their shift has begun and nothing is recorded, which today is "not yet". Someone who
 * came in on a day off is in.
 */
export const ATTENDANCE_PRESENCES = [
  'in',
  'late',
  'waiting',
  'away',
  'day_off',
  'later',
  'no_shift',
  'not_in',
] as const;
export const AttendancePresenceSchema = z.enum(ATTENDANCE_PRESENCES);
export type AttendancePresence = z.infer<typeof AttendancePresenceSchema>;

/** The shortest and longest reason or note on a request or a review. */
export const ATTENDANCE_NOTE_MIN = 3;
export const ATTENDANCE_NOTE_MAX = 300;
/** The most check-ins one review decides at once. */
export const CHECK_IN_REVIEW_MAX = 100;

const NoteSchema = z.string().trim().min(ATTENDANCE_NOTE_MIN).max(ATTENDANCE_NOTE_MAX);

/**
 * `hr.regularisation.request`: the times a day should have had, with a reason. A person asks for
 * their own day; HR (`hr.attendance.manage`) for anyone on the staff. At least one time is given;
 * each is inside the day's window, and the check-in comes before the check-out.
 */
export const RequestRegularisationInput = z
  .object({
    employeeId: IdSchema,
    onDate: CalendarDateSchema,
    checkInAt: z.iso.datetime({ offset: true }).nullable().default(null),
    checkOutAt: z.iso.datetime({ offset: true }).nullable().default(null),
    reason: NoteSchema,
  })
  .strict()
  .refine((r) => r.checkInAt !== null || r.checkOutAt !== null, {
    error: 'a check-in or check-out time',
    path: ['checkInAt'],
  });
export type RequestRegularisationInput = z.input<typeof RequestRegularisationInput>;

/** `hr.regularisation.approve` and `hr.regularisation.cancel`: one waiting request. */
export const RegularisationIdInput = z.object({ id: IdSchema }).strict();
export type RegularisationIdInput = z.input<typeof RegularisationIdInput>;

/** `hr.regularisation.reject`: a waiting request turned down, always with a note. */
export const RejectRegularisationInput = z.object({ id: IdSchema, note: NoteSchema }).strict();
export type RejectRegularisationInput = z.input<typeof RejectRegularisationInput>;

/** A request to correct a day as the commands answer it. */
export const RegularisationDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    onDate: CalendarDateSchema,
    checkInAt: z.iso.datetime().nullable(),
    checkOutAt: z.iso.datetime().nullable(),
    reason: z.string(),
    state: RegularisationStateSchema,
    requestedAt: z.iso.datetime(),
    decidedAt: z.iso.datetime().nullable(),
    decisionNote: z.string().nullable(),
  })
  .strict();
export type RegularisationDto = z.infer<typeof RegularisationDto>;

/**
 * The answer of `hr.regularisation.approve` and `hr.regularisation.reject`: the request as decided,
 * without the note its approver wrote, since the answer is kept for a repeated press: the words
 * stand on the request alone.
 */
export const RegularisationDecidedDto = RegularisationDto.omit({ decisionNote: true }).strict();
export type RegularisationDecidedDto = z.infer<typeof RegularisationDecidedDto>;

/**
 * When a day would start and end with a correction accepted, as the refusal of one that turns the
 * day round says it (`details.dayTimes`).
 */
export const CorrectedDayTimes = z.object({
  checkInAt: z.iso.datetime(),
  checkOutAt: z.iso.datetime(),
});
export type CorrectedDayTimes = z.infer<typeof CorrectedDayTimes>;

/**
 * `hr.attendance.review`: one decision on up to `CHECK_IN_REVIEW_MAX` check-ins waiting for
 * review, with a note, which a rejection always carries.
 */
export const ReviewCheckInsInput = z
  .object({
    eventIds: z
      .array(IdSchema)
      .min(1)
      .max(CHECK_IN_REVIEW_MAX)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'each check-in once' }),
    decision: CheckInReviewDecisionSchema,
    note: NoteSchema.nullable().default(null),
  })
  .strict()
  .refine((r) => r.decision !== 'rejected' || r.note !== null, {
    error: 'a rejection carries a note',
    path: ['note'],
  });
export type ReviewCheckInsInput = z.input<typeof ReviewCheckInsInput>;

/** A decision on one check-in. */
export const CheckInReviewDto = z
  .object({
    eventId: IdSchema,
    entityId: EntityIdSchema,
    decision: CheckInReviewDecisionSchema,
    note: z.string().nullable(),
    decidedAt: z.iso.datetime(),
  })
  .strict();
export type CheckInReviewDto = z.infer<typeof CheckInReviewDto>;

export const CheckInReviewsDto = z.object({ reviews: z.array(CheckInReviewDto) }).strict();
export type CheckInReviewsDto = z.infer<typeof CheckInReviewsDto>;

// The reads (packages/domain/src/queries/hr/attendance.ts), each under the viewer's own grants.

/** A calendar month, `YYYY-MM`. */
export const AttendanceMonthSchema = StockCheckMonthSchema;

/** The people a team view shows on a page, by name. */
export const ATTENDANCE_PAGE_SIZE = 50;

const CursorSchema = z.string().min(1).max(400).nullable().default(null);

/** One check-in of a day as the screens show it: never a position or the selfie's bytes. */
export const AttendanceCheckInDto = z
  .object({
    id: IdSchema,
    type: AttendanceEventTypeSchema,
    occurredAt: z.iso.datetime(),
    needsReview: z.boolean(),
    review: CheckInReviewDecisionSchema.nullable(),
    withinGeofence: z.boolean(),
    distanceM: z.number().int().min(0).nullable(),
    /** The office or hub measured from; null at a site or with none. */
    placeName: z.string().nullable(),
    atSite: z.boolean(),
  })
  .strict();
export type AttendanceCheckInDto = z.infer<typeof AttendanceCheckInDto>;

/** One day as `classifyAttendanceDay()` decided it. */
export const AttendanceDayDto = z
  .object({
    date: CalendarDateSchema,
    status: AttendanceDayStatusSchema,
    /** Leave, a holiday or a day off, known on the day itself and before it. */
    dayOff: AttendanceDayOffSchema.nullable(),
    /** Where the person is, as their team's day and the staff list say it; null off the staff. */
    presence: AttendancePresenceSchema.nullable(),
    marks: z.array(AttendanceDayMarkSchema),
    firstInAt: z.iso.datetime().nullable(),
    lastOutAt: z.iso.datetime().nullable(),
    minutesWorked: z.number().int().min(0).nullable(),
    checkIns: z.array(AttendanceCheckInDto),
    /**
     * Absent in this company, while in another of theirs the person came in, was on leave or had
     * the day off: no absence to them.
     */
    elsewhere: z.boolean(),
    /** A request to correct the day still waiting, which the person may take back. */
    waitingRegularisationId: IdSchema.nullable(),
  })
  .strict();
export type AttendanceDayDto = z.infer<typeof AttendanceDayDto>;

/** A month in numbers (`attendanceTotals()`): HR4's sheet reads the same. */
export const AttendanceTotalsDto = z
  .object({
    daysPresent: z.number().min(0),
    present: z.number().int().min(0),
    late: z.number().int().min(0),
    halfDays: z.number().int().min(0),
    absent: z.number().int().min(0),
    onLeave: z.number().int().min(0),
    holidays: z.number().int().min(0),
    weeklyOff: z.number().int().min(0),
    waitingReview: z.number().int().min(0),
  })
  .strict();
export type AttendanceTotalsDto = z.infer<typeof AttendanceTotalsDto>;

/** My attendance: one of the caller's own staff records (the first when none is named). */
export const ReadMyAttendanceMonthInput = z
  .object({ month: AttendanceMonthSchema, employeeId: IdSchema.optional() })
  .strict();
export type ReadMyAttendanceMonthInput = z.input<typeof ReadMyAttendanceMonthInput>;

export const MyAttendanceMonthDto = z
  .object({
    month: AttendanceMonthSchema,
    /** The caller's own staff records, one per company. */
    records: z.array(z.object({ employeeId: IdSchema, entityId: EntityIdSchema }).strict()),
    employeeId: IdSchema.nullable(),
    days: z.array(AttendanceDayDto),
    totals: AttendanceTotalsDto.nullable(),
    /** The working days so far by the person's own shift, present or not (`workingDaysIn()`). */
    workingDays: z.number().int().min(0).nullable(),
    /**
     * Those of them on leave, counted as leave is asked for: `totals.onLeave` holds the days off
     * inside a leave too, as the CA's sheet does.
     */
    leaveDays: z.number().int().min(0).nullable(),
    /** Today in India, the last day that may be corrected. */
    today: CalendarDateSchema,
  })
  .strict();
export type MyAttendanceMonthDto = z.infer<typeof MyAttendanceMonthDto>;

/** Team attendance, one day: a page of the people the caller's grant covers. */
export const ReadTeamAttendanceDayInput = z
  .object({ entityId: EntityIdSchema, date: CalendarDateSchema, cursor: CursorSchema })
  .strict();
export type ReadTeamAttendanceDayInput = z.input<typeof ReadTeamAttendanceDayInput>;

export const TeamAttendanceDayRowDto = z
  .object({
    employeeId: IdSchema,
    name: z.string(),
    isSelf: z.boolean(),
    /** Null for someone who joins later: `readAttendanceDayCounts` leaves them out too. */
    presence: AttendancePresenceSchema.nullable(),
    status: AttendanceDayStatusSchema,
    marks: z.array(AttendanceDayMarkSchema),
    firstInAt: z.iso.datetime().nullable(),
    /** Where they came in: the office or hub's name, or a visit's site; neither when not known. */
    placeName: z.string().nullable(),
    atSite: z.boolean(),
    lastOutAt: z.iso.datetime().nullable(),
    minutesWorked: z.number().int().min(0).nullable(),
  })
  .strict();
export type TeamAttendanceDayRowDto = z.infer<typeof TeamAttendanceDayRowDto>;

export const TeamAttendanceDayDto = z
  .object({
    date: CalendarDateSchema,
    rows: z.array(TeamAttendanceDayRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type TeamAttendanceDayDto = z.infer<typeof TeamAttendanceDayDto>;

/** Team attendance, one month: each person's totals. */
export const ReadTeamAttendanceMonthInput = z
  .object({ entityId: EntityIdSchema, month: AttendanceMonthSchema, cursor: CursorSchema })
  .strict();
export type ReadTeamAttendanceMonthInput = z.input<typeof ReadTeamAttendanceMonthInput>;

export const TeamAttendanceMonthRowDto = z
  .object({
    employeeId: IdSchema,
    name: z.string(),
    isSelf: z.boolean(),
    totals: AttendanceTotalsDto,
  })
  .strict();
export type TeamAttendanceMonthRowDto = z.infer<typeof TeamAttendanceMonthRowDto>;

export const TeamAttendanceMonthDto = z
  .object({
    month: AttendanceMonthSchema,
    rows: z.array(TeamAttendanceMonthRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type TeamAttendanceMonthDto = z.infer<typeof TeamAttendanceMonthDto>;

/** The company's check-ins waiting for review, oldest first. */
export const ListCheckInsToReviewInput = z
  .object({ entityId: EntityIdSchema, cursor: CursorSchema })
  .strict();
export type ListCheckInsToReviewInput = z.input<typeof ListCheckInsToReviewInput>;

export const CheckInToReviewDto = z
  .object({
    id: IdSchema,
    employeeId: IdSchema,
    employeeName: z.string(),
    type: AttendanceEventTypeSchema,
    occurredAt: z.iso.datetime(),
    placeName: z.string().nullable(),
    atSite: z.boolean(),
    /** At a job whose site is not entered: there is nothing to measure from, so no distance. */
    noJobSite: z.boolean(),
    distanceM: z.number().int().min(0).nullable(),
    /** Null when no place was sent; then there is no distance either. */
    accuracyM: z.number().int().min(0).nullable(),
    /** The caller may accept or reject it: in their scope, never their own. */
    canDecide: z.boolean(),
    /** The selfie, only to HR and the Executive (`hr.attendance.manage`). */
    selfieFileId: IdSchema.nullable(),
  })
  .strict();
export type CheckInToReviewDto = z.infer<typeof CheckInToReviewDto>;

export const CheckInsToReviewDto = z
  .object({ rows: z.array(CheckInToReviewDto), nextCursor: z.string().nullable() })
  .strict();
export type CheckInsToReviewDto = z.infer<typeof CheckInsToReviewDto>;

/** Which requests: those waiting in a company (a decider's), or the caller's own. */
export const REGULARISATION_VIEWS = ['waiting', 'mine'] as const;
export const RegularisationViewSchema = z.enum(REGULARISATION_VIEWS);
export type RegularisationView = z.infer<typeof RegularisationViewSchema>;

export const ListRegularisationsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    view: RegularisationViewSchema,
    cursor: CursorSchema,
  })
  .strict()
  .refine((r) => r.view === 'mine' || r.entityId !== undefined, {
    error: "the waiting list is a company's",
    path: ['entityId'],
  });
export type ListRegularisationsInput = z.input<typeof ListRegularisationsInput>;

export const RegularisationRowDto = RegularisationDto.extend({
  employeeName: z.string(),
  /** The caller asked for it, so may take it back while it waits. */
  askedByMe: z.boolean(),
  /** The caller may approve or reject it: in their scope, never their own day or request. */
  canDecide: z.boolean(),
}).strict();
export type RegularisationRowDto = z.infer<typeof RegularisationRowDto>;

export const RegularisationListDto = z
  .object({ rows: z.array(RegularisationRowDto), nextCursor: z.string().nullable() })
  .strict();
export type RegularisationListDto = z.infer<typeof RegularisationListDto>;

/** HR › Offices: a company's offices and hubs, archived ones too. */
export const ListAttendanceSitesInput = z.object({ entityId: EntityIdSchema }).strict();
export type ListAttendanceSitesInput = z.input<typeof ListAttendanceSitesInput>;

export const AttendanceSiteListDto = z.object({ sites: z.array(AttendanceSiteDto) }).strict();
export type AttendanceSiteListDto = z.infer<typeof AttendanceSiteListDto>;
