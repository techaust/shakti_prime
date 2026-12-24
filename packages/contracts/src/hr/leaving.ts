import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';
import { CalendarDateSchema } from '../tax/engine';

/*
 * When a person leaves (docs/03-roadmap-appendix/phase5.md §6.4): their staff record ends in one
 * company, and their sign-in, which is one for the group, stays open until somebody closes it.
 */

/** Whether a person on the staff can still sign in once they are marked as left, for HR. */
export const EmployeeSignInInput = z.object({ id: IdSchema }).strict();
export type EmployeeSignInInput = z.input<typeof EmployeeSignInInput>;
export const EmployeeSignInDto = z.object({ canSignIn: z.boolean() }).strict();
export type EmployeeSignInDto = z.infer<typeof EmployeeSignInDto>;

/**
 * A company the person left, and their last day there: one of the request, or one in the archive
 * where that was the only staff list they were ever on.
 */
export const LeftCompanyDto = z
  .object({ entityId: EntityIdSchema, employeeId: IdSchema, leftOn: CalendarDateSchema })
  .strict();
export type LeftCompanyDto = z.infer<typeof LeftCompanyDto>;

/**
 * A person who left, their last day reached, and can still sign in and open the records of the
 * company they left, or of any other they hold a role in once no staff list has them any more.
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

/** `hr.sign_in.close_left` (the platform, once a day): the people who left one company. */
export const CloseLeftSignInsInput = z.object({ entityId: EntityIdSchema }).strict();
export type CloseLeftSignInsInput = z.input<typeof CloseLeftSignInsInput>;

/** Whose sign-ins were closed, and whose stayed open because nobody else holds as many companies. */
export const CloseLeftSignInsDto = z
  .object({ closedUserIds: z.array(IdSchema), keptUserIds: z.array(IdSchema) })
  .strict();
export type CloseLeftSignInsDto = z.infer<typeof CloseLeftSignInsDto>;
