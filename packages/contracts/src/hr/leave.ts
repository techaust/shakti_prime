import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { VisitsAsRead } from '../projects/visits-as-read';
import { CalendarDateSchema } from '../tax/engine';
import { LeaveAdjustKindSchema, LeaveMovementKindSchema, LeaveRequestStateSchema } from './enums';
import { isHalfDayStep, LEAVE_DAYS_PER_YEAR_MAX } from './people';

// HR1 leave (docs/03-roadmap-appendix/phase5.md §5, PRD HR-02): a request moves through the
// `leave-request` machine, and a balance is the sum of its movements, never a stored figure.

/**
 * The longest stretch one request covers, first and last day included: a bound against a typing
 * slip, not a leave rule (the rules are HR-2's).
 */
export const LEAVE_REQUEST_MAX_DAYS = 366;

/** A note a person or an approver writes on a request. */
const Note = z.string().trim().min(1).max(500);

/**
 * `hr.leave.request`: leave of one type from `fromDate` to `toDate`, both included. A person asks
 * for their own; HR may ask for anyone on the staff, such as someone with no sign-in.
 */
export const RequestLeaveInput = z
  .object({
    employeeId: IdSchema,
    leaveTypeId: IdSchema,
    fromDate: CalendarDateSchema,
    toDate: CalendarDateSchema,
    note: Note.nullable().default(null),
  })
  .strict();
export type RequestLeaveInput = z.input<typeof RequestLeaveInput>;

/** `hr.leave.approve` and `hr.leave.reject`: an approver's decision, with a note if they wish. */
export const DecideLeaveInput = z
  .object({ id: IdSchema, note: Note.nullable().default(null) })
  .strict();
export type DecideLeaveInput = z.input<typeof DecideLeaveInput>;

/**
 * `hr.leave.approve`: with the visits the question named that stand in those days (`seen`); not
 * sent, it named none, and an approval with a visit in it is refused with the visits.
 */
export const ApproveLeaveInput = DecideLeaveInput.extend({
  seen: VisitsAsRead.strict().optional(),
}).strict();
export type ApproveLeaveInput = z.input<typeof ApproveLeaveInput>;

/** The visits that stand in the days of a leave, for the question before it is approved. */
export const LeaveVisitsInput = z.object({ id: IdSchema }).strict();
export type LeaveVisitsInput = z.input<typeof LeaveVisitsInput>;

/**
 * `hr.leave.cancel`: a waiting request is taken back, by the person who asked or whose leave it is,
 * or by HR when somebody else asked for the person.
 */
export const CancelLeaveInput = z.object({ id: IdSchema }).strict();
export type CancelLeaveInput = z.input<typeof CancelLeaveInput>;

/** The part of approved leave to cancel: the days after `lastDayKept`, or all of it with null. */
const LeavePartToCancel = {
  id: IdSchema,
  lastDayKept: CalendarDateSchema.nullable(),
} as const;

/**
 * `hr.leave.withdraw`: HR cancels approved leave, whole or its days after a last day kept, with a
 * reason. `seenToDate` is the last day the screen showed, so leave that has changed since is not
 * cut a second time; `seenDaysKept` the days it said stay leave, so a holiday or a shift changed
 * meanwhile is not saved unseen.
 */
export const WithdrawLeaveInput = z
  .object({
    ...LeavePartToCancel,
    seenToDate: CalendarDateSchema,
    seenDaysKept: z.number().min(0).nullable().default(null),
    reason: z.string().trim().min(1).max(300),
  })
  .strict();
export type WithdrawLeaveInput = z.input<typeof WithdrawLeaveInput>;

/** `hr.leave.withdrawal`: what cancelling would do, read before HR confirms it. */
export const LeaveWithdrawalInput = z.object(LeavePartToCancel).strict();
export type LeaveWithdrawalInput = z.input<typeof LeaveWithdrawalInput>;

/** One leave request as the commands answer it. */
export const LeaveRequestDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    leaveTypeId: IdSchema,
    fromDate: CalendarDateSchema,
    toDate: CalendarDateSchema,
    days: z.number(),
    note: z.string().nullable(),
    state: LeaveRequestStateSchema,
    decidedAt: z.iso.datetime().nullable(),
    decisionNote: z.string().nullable(),
    /**
     * When HR last cancelled days of this approved leave, why, and the last day it was approved to;
     * null on leave never cut. A `cancelled` request without them was taken back while it waited.
     */
    withdrawnAt: z.iso.datetime().nullable(),
    withdrawReason: z.string().nullable(),
    approvedToDate: CalendarDateSchema.nullable(),
  })
  .strict();
export type LeaveRequestDto = z.infer<typeof LeaveRequestDto>;

/**
 * The answer of `hr.leave.approve` and `hr.leave.reject`: the leave as decided, without the note its
 * approver wrote, since the answer is kept for a repeated press: the words stand on the leave alone.
 */
export const LeaveDecidedDto = LeaveRequestDto.omit({ decisionNote: true }).strict();
export type LeaveDecidedDto = z.infer<typeof LeaveDecidedDto>;

/**
 * The cancelled working days that are gone or today, by India's calendar: without a check-in, each
 * then counts as Absent.
 */
export const LEAVE_DAYS_ABSENT = ['none', 'gone', 'today', 'gone_and_today'] as const;

/** What cancelling approved leave does, worked out once for the question and for the command. */
export const LeaveWithdrawalDto = z
  .object({
    /** The leave's last day as it stood when this was worked out. */
    leaveToDate: CalendarDateSchema,
    /** The first and the last day cancelled. */
    cancelledFrom: CalendarDateSchema,
    cancelledTo: CalendarDateSchema,
    /** `none` for somebody with no shift, whose days are never counted as Absent. */
    daysAbsent: z.enum(LEAVE_DAYS_ABSENT),
    /** Whether the leave stood on the visit schedule, so its days are free for visits again. */
    onSchedule: z.boolean(),
    /** The working days given back; 0 when only days off were cancelled. */
    daysReturned: z.number().min(0),
    /** The working days that stay leave; 0 when all of it is cancelled. */
    daysKept: z.number().min(0),
    /** The person's balance of the leave type once the days are back. */
    balanceAfter: z.number(),
    /**
     * The last day of each month with a cancelled day whose salary sheet is already made, the
     * earliest first; null for a caller who may not read the sheets.
     */
    sheetMonths: z.array(CalendarDateSchema).nullable(),
  })
  .strict();
export type LeaveWithdrawalDto = z.infer<typeof LeaveWithdrawalDto>;

/**
 * `hr.leave.withdraw`'s answer: the leave as it now stands, and what the cancellation did. It leaves
 * the reason and the approver's note out, since the answer is kept for a repeated press: the words
 * stand on the leave alone.
 */
export const LeaveWithdrawnDto = LeaveWithdrawalDto.extend({
  request: LeaveDecidedDto.omit({ withdrawReason: true }),
}).strict();
export type LeaveWithdrawnDto = z.infer<typeof LeaveWithdrawnDto>;

/**
 * `hr.leave.adjust`: HR grants days of a leave type to a person, or corrects their balance either
 * way, always with a reason.
 */
export const AdjustLeaveInput = z
  .object({
    employeeId: IdSchema,
    leaveTypeId: IdSchema,
    kind: LeaveAdjustKindSchema,
    days: z
      .number()
      .min(-LEAVE_DAYS_PER_YEAR_MAX)
      .max(LEAVE_DAYS_PER_YEAR_MAX)
      .refine((d) => d !== 0, { error: 'a movement changes the balance' })
      .refine(isHalfDayStep, { error: 'whole or half days' }),
    reason: z.string().trim().min(1).max(300),
  })
  .strict()
  .refine((a) => a.kind !== 'grant' || a.days > 0, {
    error: 'a grant adds days',
    path: ['days'],
  });
export type AdjustLeaveInput = z.input<typeof AdjustLeaveInput>;

/** One movement of a leave balance. */
export const LeaveMovementDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    leaveTypeId: IdSchema,
    kind: LeaveMovementKindSchema,
    days: z.number(),
    leaveRequestId: IdSchema.nullable(),
    reason: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type LeaveMovementDto = z.infer<typeof LeaveMovementDto>;
