import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';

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

/** What is marked beside a day's status. */
export const ATTENDANCE_DAY_MARKS = [
  'late',
  'no_check_out',
  'regularised',
  'outside_geofence',
  'worked_on_day_off',
] as const;
export const AttendanceDayMarkSchema = z.enum(ATTENDANCE_DAY_MARKS);
export type AttendanceDayMark = z.infer<typeof AttendanceDayMarkSchema>;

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
    message: 'a check-in or check-out time',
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
 * `hr.attendance.review`: one decision on up to `CHECK_IN_REVIEW_MAX` check-ins waiting for
 * review, with a note, which a rejection always carries.
 */
export const ReviewCheckInsInput = z
  .object({
    eventIds: z
      .array(IdSchema)
      .min(1)
      .max(CHECK_IN_REVIEW_MAX)
      .refine((ids) => new Set(ids).size === ids.length, { message: 'each check-in once' }),
    decision: CheckInReviewDecisionSchema,
    note: NoteSchema.nullable().default(null),
  })
  .strict()
  .refine((r) => r.decision !== 'rejected' || r.note !== null, {
    message: 'a rejection carries a note',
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
