import { z } from 'zod';
import { EmailSchema } from '../../auth/enums';
import { E164Schema } from '../../crm/phone';
import { LeftSignInFacts, PersonStandingDto } from '../../hr/leaving';
import { EntityIdSchema, IdSchema } from '../../ids';
import { VisitsInTheWayDto } from '../../projects/schedule';
import { VisitsAsRead } from '../../projects/visits-as-read';
import { StaffRoleKeySchema } from '../../roles';

/** One role per entity. A user without a row for an entity cannot see it at all. */
export const EntityRoleInput = z
  .object({
    entityId: EntityIdSchema,
    roleKey: StaffRoleKeySchema,
    /**
     * The team in that company; null for none. Left out, a person keeps the team they are in there
     * and a new person has none, so a change of role alone never drops a team.
     */
    teamId: IdSchema.nullable().optional(),
  })
  .strict();
export type EntityRoleInput = z.infer<typeof EntityRoleInput>;

const EntityRolesInput = z
  .array(EntityRoleInput)
  .min(1)
  .max(32)
  .refine((rows) => new Set(rows.map((r) => r.entityId)).size === rows.length, {
    error: 'one role per entity',
  });

/**
 * `admin.user.invite`: creates a staff user in `invited` status with a role per entity. The
 * server action then sends the set-password link; the first sign-in activates the user.
 */
export const InviteUserInput = z
  .object({
    email: EmailSchema,
    displayName: z
      .string()
      .trim()
      .min(2, { error: 'person_name_invalid' })
      .max(120, { error: 'person_name_invalid' }),
    phone: E164Schema.optional(),
    entityRoles: EntityRolesInput,
  })
  .strict();
export type InviteUserInput = z.infer<typeof InviteUserInput>;

/** `admin.user.role.set`: replaces every entity role of a user and signs them out everywhere. */
export const SetUserRolesInput = z
  .object({
    userId: IdSchema,
    entityRoles: EntityRolesInput,
    /** The visits the question named that the new roles cannot open; not sent, it named none. */
    seen: VisitsAsRead.strict().optional(),
  })
  .strict();
export type SetUserRolesInput = z.infer<typeof SetUserRolesInput>;

/** The roles chosen for a person, before they are saved: what their question asks about. */
export const RoleChangeInput = z
  .object({ userId: IdSchema, entityRoles: EntityRolesInput })
  .strict();
export type RoleChangeInput = z.input<typeof RoleChangeInput>;

/**
 * What stands in a person's name that they could open or decide no more with the roles chosen, in
 * the companies where a role changes: their visits to come, and the rest by how much.
 */
export const RoleChangeDto = z
  .object({ visits: VisitsInTheWayDto, standing: PersonStandingDto })
  .strict();
export type RoleChangeDto = z.infer<typeof RoleChangeDto>;

/**
 * `admin.user.suspend`: blocks sign-in and revokes every session. Reversible with reactivate. Sent
 * from the list of who left, it carries what that list said of the person (`seen`).
 */
export const SuspendUserInput = z
  .object({
    userId: IdSchema,
    reason: z.string().trim().min(1).max(200).optional(),
    seen: LeftSignInFacts.strict().optional(),
  })
  .strict();
export type SuspendUserInput = z.infer<typeof SuspendUserInput>;

/** `admin.user.reactivate`: a suspended user may sign in again. */
export const ReactivateUserInput = z
  .object({
    userId: IdSchema,
  })
  .strict();
export type ReactivateUserInput = z.infer<typeof ReactivateUserInput>;

/**
 * `admin.user.two_factor.reset`: removes a lost authenticator app so the user enrols a new one at
 * the next sign-in. Every session of the user is revoked. Never for the caller's own account.
 */
export const ResetTwoFactorInput = z
  .object({
    userId: IdSchema,
  })
  .strict();
export type ResetTwoFactorInput = z.infer<typeof ResetTwoFactorInput>;

/** `admin.session.revoke`: forces one session out. The system reasons are never set by hand. */
export const RevokeSessionInput = z
  .object({
    sessionId: IdSchema,
    reason: z.literal('admin').default('admin'),
  })
  .strict();
export type RevokeSessionInput = z.infer<typeof RevokeSessionInput>;

/**
 * `admin.user.lock.clear`: clears every sign-in lock on a staff member's account (AUDIT M6), after
 * an Executive has confirmed who is asking. The lock lives in the shared store, not in the
 * database. Never for the caller's own account.
 */
export const ClearSignInLockInput = z.object({ userId: IdSchema }).strict();
export type ClearSignInLockInput = z.infer<typeof ClearSignInLockInput>;
