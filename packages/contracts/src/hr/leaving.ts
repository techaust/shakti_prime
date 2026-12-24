import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';
import { CalendarDateSchema } from '../tax/engine';
import { EmployeeDto } from './people';

/*
 * When a person leaves (docs/03-roadmap-appendix/phase5.md §6.4): their staff record ends in one
 * company, and their sign-in, which is one for the group, stays open until somebody closes it.
 */

/** Whether a person on the staff can still sign in once they are marked as left, for HR. */
export const EmployeeSignInInput = z.object({ id: IdSchema }).strict();
export type EmployeeSignInInput = z.input<typeof EmployeeSignInInput>;
export const EmployeeSignInDto = z
  .object({
    /**
     * Whether a sign-in is linked to the record. Without one the record does not say whether the
     * person has a sign-in, and nobody is told of it when they leave.
     */
    linked: z.boolean(),
    canSignIn: z.boolean(),
    /**
     * Whether an active Executive but the person themselves holds every company they work in, and so
     * may close their sign-in. Without one nobody can, and nobody is told.
     */
    executiveToClose: z.boolean(),
  })
  .strict();
export type EmployeeSignInDto = z.infer<typeof EmployeeSignInDto>;

/** A company the person left and their last day there; null for one outside the request. */
export const LeftCompanyDto = z
  .object({ entityId: EntityIdSchema.nullable(), employeeId: IdSchema, leftOn: CalendarDateSchema })
  .strict();
export type LeftCompanyDto = z.infer<typeof LeftCompanyDto>;

/**
 * A person who can still sign in and open the records of a company of the request which they left,
 * their last day reached, or in which they hold a role though no staff list has them any more.
 */
export const LeftSignInDto = z
  .object({
    userId: IdSchema,
    name: z.string(),
    /** By the last day, the earliest first. */
    companies: z.array(LeftCompanyDto).min(1),
    /**
     * Whether another company still has them on its staff list: their role in the company they left
     * is what goes then, not their sign-in.
     */
    onStaffElsewhere: z.boolean(),
    /** The roles they still hold in the request's companies, by company. */
    roles: z.array(z.object({ entityId: EntityIdSchema, roleKey: StaffRoleKeySchema }).strict()),
    /**
     * Whether no other active Executive holds as many companies: their sign-in is not closed until
     * somebody else is given the role in every company.
     */
    lastExecutive: z.boolean(),
    /** As `UserDto.canChangeAccess`: whether every company they work in is in the request. */
    canChangeAccess: z.boolean(),
  })
  .strict();
export type LeftSignInDto = z.infer<typeof LeftSignInDto>;

/** At most this many people are listed; `more` says there are others. */
export const LEFT_SIGN_INS_LIMIT = 100;
export const LeftSignInsDto = z
  .object({ people: z.array(LeftSignInDto), more: z.boolean() })
  .strict();
export type LeftSignInsDto = z.infer<typeof LeftSignInsDto>;

/** For so many days after a night the people whose sign-ins the platform closed are named. */
export const CLOSED_SIGN_INS_DAYS = 7;
/**
 * A person whose sign-in the platform closed in the night after they left, for the Executives and HR
 * of the company, who may put them back on the staff list if they did not leave.
 */
export const ClosedSignInDto = z
  .object({
    entityId: EntityIdSchema,
    employeeId: IdSchema,
    userId: IdSchema,
    name: z.string(),
    leftOn: CalendarDateSchema,
    closedAt: z.iso.datetime(),
  })
  .strict();
export type ClosedSignInDto = z.infer<typeof ClosedSignInDto>;
export const ClosedSignInsDto = z.object({ people: z.array(ClosedSignInDto) }).strict();
export type ClosedSignInsDto = z.infer<typeof ClosedSignInsDto>;

/** `hr.sign_in.close_left` (the platform, once a day): the people who left one company. */
export const CloseLeftSignInsInput = z.object({ entityId: EntityIdSchema }).strict();
export type CloseLeftSignInsInput = z.input<typeof CloseLeftSignInsInput>;

/** Whose sign-ins were closed, and whose stayed open because they are Executives. */
export const CloseLeftSignInsDto = z
  .object({ closedUserIds: z.array(IdSchema), keptUserIds: z.array(IdSchema) })
  .strict();
export type CloseLeftSignInsDto = z.infer<typeof CloseLeftSignInsDto>;

/** The longest reason for taking a person back on the staff list, in characters. */
export const REINSTATE_REASON_MAX = 300;

/**
 * `hr.employee.reinstate`: a person who was marked as left, by mistake or because they come back,
 * on the staff list again from `backOn`, on the record they had. The first day back is after the
 * last day they had, and today at the latest, or the very next day after a last day still to come.
 */
export const ReinstateEmployeeInput = z
  .object({
    id: IdSchema,
    backOn: CalendarDateSchema,
    reason: z.string().trim().min(1).max(REINSTATE_REASON_MAX),
  })
  .strict();
export type ReinstateEmployeeInput = z.input<typeof ReinstateEmployeeInput>;

/** Approved leave after the last day that was cancelled, and is not given back by itself. */
export const LeaveStillCancelledDto = z
  .object({
    leaveTypeName: z.string(),
    /** The days cancelled, both ends included. */
    fromDate: CalendarDateSchema,
    toDate: CalendarDateSchema,
  })
  .strict();
export type LeaveStillCancelledDto = z.infer<typeof LeaveStillCancelledDto>;

export const ReinstateEmployeeDto = z
  .object({
    employee: EmployeeDto,
    /** Whether they can sign in now; null for a person with no sign-in. Only an Executive opens one. */
    canSignIn: z.boolean().nullable(),
    leaveStillCancelled: z.array(LeaveStillCancelledDto),
  })
  .strict();
export type ReinstateEmployeeDto = z.infer<typeof ReinstateEmployeeDto>;
