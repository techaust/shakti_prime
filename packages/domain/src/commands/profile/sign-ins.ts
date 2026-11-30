import {
  DomainError,
  EndOwnSessionInput,
  OwnSignInEndedDto,
  SignOutOwnPhoneInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';

/**
 * `profile.session.end` (SR1-L1, ASVS 3.3.4): the caller ends one of their own website sessions
 * from Settings › Profile, "Where you are signed in". The server action asks for the current
 * password first. Row security (`sessions_end_own`) lets a person end only a live session of
 * their own; the row stays, ended, for the administrators' sessions screen.
 */
export const endOwnSession = defineCommand({
  name: 'profile.session.end',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: EndOwnSessionInput,
  output: OwnSignInEndedDto,
  auditFields: ['revokedAt', 'revokedReason'],
  async handler(ctx, input) {
    const s = schema.sessions;
    const [row] = await ctx.tx
      .update(s)
      .set({ revokedAt: ctx.now, revokedReason: 'signed_out_by_user' })
      .where(
        and(eq(s.id, input.sessionId), eq(s.userId, ctx.principal.id), isNull(s.revokedAt)),
      )
      .returning({ id: s.id });
    if (!row) {
      throw new DomainError('not_found', 'no live session of the caller with that id', {
        reason: 'session_missing',
      });
    }
    ctx.audit({
      aggregateType: 'session',
      aggregateId: row.id,
      entityId: null,
      before: { revokedAt: null },
      after: { revokedAt: ctx.now, revokedReason: 'signed_out_by_user' },
    });
    return { id: row.id, revokedAt: ctx.now.toISOString() };
  },
});

/**
 * `profile.phone.sign_out` (SR1-L1): the caller signs one of their own phones out of the field
 * app, as `field.device.revoke` does for an administrator, after typing their current password.
 * Its refresh token stops working at once and its next call is refused with `device_revoked`.
 */
export const signOutOwnPhone = defineCommand({
  name: 'profile.phone.sign_out',
  permission: 'profile.write',
  minScope: 'own',
  peopleOnly: true,
  input: SignOutOwnPhoneInput,
  output: OwnSignInEndedDto,
  auditFields: ['revokedAt'],
  async handler(ctx, input) {
    const d = schema.mobileDevices;
    const [row] = await ctx.tx
      .update(d)
      .set({ revokedAt: ctx.now, revokedReason: 'revoked', revokedBy: ctx.principal.id })
      .where(and(eq(d.id, input.id), eq(d.userId, ctx.principal.id), isNull(d.revokedAt)))
      .returning({ id: d.id });
    if (!row) {
      throw new DomainError('not_found', 'no phone of the caller still signed in with that id', {
        reason: 'device_missing',
      });
    }
    ctx.audit({
      aggregateType: 'mobile_device',
      aggregateId: row.id,
      entityId: null,
      before: { revokedAt: null },
      after: { revokedAt: ctx.now },
    });
    return { id: row.id, revokedAt: ctx.now.toISOString() };
  },
});
