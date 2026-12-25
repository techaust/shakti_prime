import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';
import { CalendarDateSchema } from '../tax/engine';

/*
 * When a person leaves (docs/03-roadmap-appendix/phase5.md §6.4): their staff record ends in one
 * company, and their sign-in, which is one for the group, stays open until somebody closes it.
 */

/**
 * What HR is told before it marks a person as left:
 * - `none`: no sign-in is linked to the record, so nobody would hear that somebody who can sign in
 *   left, and HR links it first if the person has one;
 * - `open`: they can sign in now, and marking them as left does not close it;
 * - `closed`: their sign-in opens nothing.
 */
export const LEAVING_SIGN_INS = ['none', 'open', 'closed'] as const;
export const EmployeeLeavingInput = z.object({ id: IdSchema }).strict();
export type EmployeeLeavingInput = z.input<typeof EmployeeLeavingInput>;
export const EmployeeLeavingDto = z
  .object({
    signIn: z.enum(LEAVING_SIGN_INS),
    /** Whether an Executive but the person themselves works where they do, who then closes it. */
    someoneTold: z.boolean(),
  })
  .strict();
export type EmployeeLeavingDto = z.infer<typeof EmployeeLeavingDto>;

/** A company of the request where a person who left still holds a role. */
export const LeftCompanyDto = z
  .object({
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    /** Their staff record there that ended, and its last day; null where that company has none. */
    employeeId: IdSchema.nullable(),
    leftOn: CalendarDateSchema.nullable(),
  })
  .strict();
export type LeftCompanyDto = z.infer<typeof LeftCompanyDto>;

/** A person who left, their last day reached, and can still sign in. */
export const LeftSignInDto = z
  .object({
    userId: IdSchema,
    name: z.string(),
    /** By the last day, the earliest first, and then those with none. */
    companies: z.array(LeftCompanyDto).min(1),
    /**
     * Whether another company still has them on its staff list: their role in the companies they
     * left is what goes then, not their sign-in.
     */
    onStaffElsewhere: z.boolean(),
    /**
     * Their sign-in was taken off a staff record that ended within 30 days: the record's person may
     * be them or somebody else, which only whoever knows them can say.
     */
    takenOff: z.boolean(),
    /** As `UserDto.canChangeAccess`: whether every company they work in is in the request. */
    canChangeAccess: z.boolean(),
  })
  .strict();
export type LeftSignInDto = z.infer<typeof LeftSignInDto>;

/**
 * What the list says of the person that *Suspend* beside them rests on: no company has them on its
 * staff list any more. The press sends it as it was read (`seen`), since HR may have put them back.
 */
export const LeftSignInFacts = z.object({ onStaffElsewhere: z.boolean() });
export type LeftSignInFacts = z.infer<typeof LeftSignInFacts>;

/** At most this many people are listed; `more` says there are others. */
export const LEFT_SIGN_INS_LIMIT = 100;
export const LeftSignInsDto = z
  .object({ people: z.array(LeftSignInDto), more: z.boolean() })
  .strict();
export type LeftSignInsDto = z.infer<typeof LeftSignInsDto>;

/** Somebody whose sign-in the night closed because they left, in one company of the request. */
export const NightClosedDto = z
  .object({
    entityId: EntityIdSchema,
    userId: IdSchema,
    name: z.string(),
    /** Their staff record there, for *Put back*; null for a reader of a company that has none. */
    employeeId: IdSchema.nullable(),
    /** That company has put them back on its staff list since. */
    backOnStaff: z.boolean(),
    /** Their sign-in is still closed, which an Executive opens. */
    stillClosed: z.boolean(),
    /**
     * As `UserDto.canChangeAccess`, for a reader who manages people: whether every company they work
     * in is in the request, which *Reactivate* needs. Never true for HR alone.
     */
    canChangeAccess: z.boolean(),
  })
  .strict();
export type NightClosedDto = z.infer<typeof NightClosedDto>;

/** `hr.sign_in.close_left` (the platform, once a night): the people with a role in one company. */
export const CloseLeftSignInsInput = z.object({ entityId: EntityIdSchema }).strict();
export type CloseLeftSignInsInput = z.input<typeof CloseLeftSignInsInput>;

export const CloseLeftSignInsDto = z
  .object({
    /** Suspended before they left, and reads Left now. */
    settledUserIds: z.array(IdSchema),
    closedUserIds: z.array(IdSchema),
    /** Executives, whose sign-in only another Executive closes. */
    keptUserIds: z.array(IdSchema),
  })
  .strict();
export type CloseLeftSignInsDto = z.infer<typeof CloseLeftSignInsDto>;

/** What still stands in a person's name, before or after they are let go. */
export const PersonStandingInput = z.object({ userId: IdSchema }).strict();
export type PersonStandingInput = z.input<typeof PersonStandingInput>;

const CompanyCount = z
  .object({ entityId: EntityIdSchema, count: z.number().int().min(1) })
  .strict();

/**
 * By company of the request, a company with nothing left out; each part null for a reader without
 * the right to all of it, so no smaller number is ever shown as the whole.
 */
export const PersonStandingDto = z
  .object({
    openLeads: z.array(CompanyCount).nullable(),
    /** Visits still to come that they are booked on. */
    visits: z.array(CompanyCount).nullable(),
    /** What the people who work under them asked and nobody has decided yet. */
    leaveToDecide: z.array(CompanyCount).nullable(),
    correctionsToDecide: z.array(CompanyCount).nullable(),
    claimsToDecide: z.array(CompanyCount).nullable(),
    /** Teams they lead that have no other lead who can sign in. */
    teams: z
      .array(z.object({ teamId: IdSchema, entityId: EntityIdSchema, name: z.string() }).strict())
      .nullable(),
  })
  .strict();
export type PersonStandingDto = z.infer<typeof PersonStandingDto>;
