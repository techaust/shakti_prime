import { CloseLeftSignInsDto, CloseLeftSignInsInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';

/** At most this many sign-ins are closed in one call; the next day's run takes the rest. */
export const CLOSE_LEFT_SIGN_INS_LIMIT = 100;

interface LeftRow {
  user_id: string;
  closed: boolean;
  status_before: string;
  left_on: string;
  revoked_sessions: number;
}

/**
 * `hr.sign_in.close_left`: the sign-ins of the people who left the company, closed from the day
 * after their last day, as the platform (`system:workers`, the platform-only `hr.signins.close`).
 * It does nothing while `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `tell`. The definer finds the
 * people itself, so no caller names one, and closes a sign-in as *Suspend* does: the sign-ins and
 * the phones end with it. Whoever is on no staff list any more has left, whatever roles they hold
 * elsewhere. It leaves whoever another company still has on its staff list, and the last Executive
 * of as many companies; they stay among what waits for the Executives. One audit row a person says
 * what closed it and the last day it was closed for.
 */
export const closeLeftSignIns = defineCommand({
  name: 'hr.sign_in.close_left',
  permission: 'hr.signins.close',
  minScope: 'entity',
  input: CloseLeftSignInsInput,
  output: CloseLeftSignInsDto,
  auditFields: ['status', 'revokedSessions', 'leftOn'],
  // Run on a timer: a call that closed nothing leaves no audit row (DATA-6).
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    if (WORKSHOP_DEFAULTS.hr.signInAfterLeaving !== 'close') {
      return { closedUserIds: [], keptUserIds: [] };
    }
    const rows = (await ctx.tx.execute(
      sql`select user_id, closed, status_before, left_on::text as left_on, revoked_sessions
            from app.close_left_sign_ins(${input.entityId}::smallint, ${CLOSE_LEFT_SIGN_INS_LIMIT})`,
    )) as unknown as LeftRow[];
    const closed = rows.filter((r) => r.closed);
    for (const row of closed) {
      ctx.audit({
        aggregateType: 'user',
        aggregateId: row.user_id,
        entityId: null,
        before: { status: row.status_before },
        after: {
          status: 'offboarded',
          revokedSessions: row.revoked_sessions,
          leftOn: row.left_on,
        },
      });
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
      keptUserIds: rows.filter((r) => !r.closed).map((r) => r.user_id),
    };
  },
});
