import { CloseLeftSignInsDto, CloseLeftSignInsInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';

/** At most this many sign-ins are closed in one call; the next day's run takes the rest. */
export const CLOSE_LEFT_SIGN_INS_LIMIT = 100;

interface LeftRow {
  user_id: string;
  status_before: string;
  status_after: string;
  left_on: string | null;
  revoked_sessions: number;
}

/**
 * `hr.sign_in.close_left`: the sign-ins of the people who left the company, or left the group and
 * hold a role in it, closed from the day after their last day, as the platform (`system:workers`,
 * the platform-only `hr.signins.close`), where `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is
 * `close`. The definer finds the people itself, so no caller names one, and closes a sign-in as
 * *Suspend* does: the sign-ins and the phones end with it. Whoever is on no staff list any more has
 * left, whatever roles they hold elsewhere. It leaves whoever another company still has on its
 * staff list, and whoever is an Executive, whose sign-in HR's staff list does not close; they stay
 * among what waits for the Executives. At either setting it puts right what a closed sign-in's
 * status says: Left once the person has left, Suspended once they are back on a staff list. One
 * audit row a person says what became of it and that they left.
 */
export const closeLeftSignIns = defineCommand({
  name: 'hr.sign_in.close_left',
  permission: 'hr.signins.close',
  minScope: 'entity',
  input: CloseLeftSignInsInput,
  output: CloseLeftSignInsDto,
  auditFields: ['status', 'revokedSessions', 'left'],
  // Run on a timer: a call that closed nothing leaves no audit row (DATA-6).
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const close = WORKSHOP_DEFAULTS.hr.signInAfterLeaving === 'close';
    const rows = (await ctx.tx.execute(
      sql`select user_id, status_before, status_after, left_on::text as left_on, revoked_sessions
            from app.close_left_sign_ins(${input.entityId}::smallint, ${CLOSE_LEFT_SIGN_INS_LIMIT},
                                         ${close})`,
    )) as unknown as LeftRow[];
    const open = (r: LeftRow) => r.status_before === 'active' || r.status_before === 'invited';
    const closed = rows.filter((r) => open(r) && r.status_after !== r.status_before);
    for (const row of rows.filter((r) => r.status_after !== r.status_before)) {
      ctx.audit({
        aggregateType: 'user',
        aggregateId: row.user_id,
        entityId: null,
        before: { status: row.status_before },
        after: {
          status: row.status_after,
          ...(open(row) ? { revokedSessions: row.revoked_sessions } : {}),
          // The last day stands on HR's own row: this one is of no company, and every company reads it.
          ...(row.left_on === null ? {} : { left: true }),
        },
      });
    }
    for (const row of closed) {
      ctx.emit({
        type: 'admin.user.suspended',
        entityId: input.entityId,
        aggregateType: 'user',
        aggregateId: row.user_id,
        payload: { revokedSessions: row.revoked_sessions },
      });
    }
    return {
      closedUserIds: closed.map((r) => r.user_id),
      keptUserIds: rows.filter((r) => r.status_after === r.status_before).map((r) => r.user_id),
    };
  },
});
