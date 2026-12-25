import { DomainError, InvitedUserDto, InviteUserInput, newId } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { loadUserDto } from '../../queries/admin/user-dto';
import {
  assertUserInScope,
  insertEntityRoles,
  resolveEntityRoles,
  ROLE_TEAM_REASONS,
} from './shared';

/**
 * `admin.user.invite`: creates the principal, the `invited` user and one role per entity. The
 * server action then asks the auth module for a set-password link and mails it; the first
 * sign-in moves the user to `active`. There is no self sign-up. Inviting someone who is still
 * `invited` answers that user unchanged and says so (`alreadyInvited`), so the action sends them a
 * fresh link (AUDIT M26) and nobody takes what they just typed for saved; their roles change through
 * `admin.user.role.set`.
 */
export const inviteUser = defineCommand({
  name: 'admin.user.invite',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: InviteUserInput,
  output: InvitedUserDto,
  auditFields: ['displayName', 'email', 'phone', 'status', 'entityRoles'],
  unmaskedFields: [
    // An email address, whose name may be a number (91 and a mobile number) the mail needs whole.
    'email',
  ],
  // Two invites racing for one email: the second loses on the unique key, with the same answer.
  constraintReasons: { users_email_unique: 'invite_email_taken', ...ROLE_TEAM_REASONS },
  async handler(ctx, input) {
    const [taken] = await ctx.tx
      .select({ id: schema.users.id, status: schema.users.status })
      .from(schema.users)
      .where(eq(schema.users.email, input.email))
      .limit(1);
    if (taken?.status === 'invited') {
      await assertUserInScope(ctx, taken.id);
      // A fresh link for someone already invited: recorded, with nothing changed.
      ctx.audit({ aggregateType: 'user', aggregateId: taken.id, entityId: null });
      return { ...(await loadUserDto(ctx.tx, taken.id)), alreadyInvited: true };
    }
    if (taken) {
      throw new DomainError('conflict', 'email already belongs to a user', {
        reason: 'invite_email_taken',
        field: 'email',
      });
    }
    const rows = await resolveEntityRoles(ctx, input.entityRoles);

    const id = newId();
    await ctx.tx.insert(schema.principals).values({
      id,
      kind: 'user',
      displayName: input.displayName,
      createdBy: ctx.principal.id,
    });
    await ctx.tx.insert(schema.users).values({
      id,
      name: input.displayName,
      email: input.email,
      phone: input.phone ?? null,
      status: 'invited',
      createdBy: ctx.principal.id,
    });
    await insertEntityRoles(ctx, id, rows);
    ctx.audit({
      aggregateType: 'user',
      aggregateId: id,
      entityId: null,
      after: {
        displayName: input.displayName,
        email: input.email,
        phone: input.phone ?? null,
        status: 'invited',
        entityRoles: rows,
      },
    });

    for (const r of rows) {
      ctx.emit({
        type: 'admin.user.invited',
        entityId: r.entityId,
        aggregateType: 'user',
        aggregateId: id,
        payload: { roleId: r.roleId },
      });
    }
    return { ...(await loadUserDto(ctx.tx, id)), alreadyInvited: false };
  },
});
