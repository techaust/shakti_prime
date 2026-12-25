import { CloseLeftSignInsDto, CloseLeftSignInsInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { requireEntity } from '../crm/opportunity-shared';

/** At most this many people are taken in one call; the next night's run takes the rest. */
export const CLOSE_LEFT_SIGN_INS_LIMIT = 100;

interface LeftRow {
  user_id: string;
  closed: boolean;
  status_before: string | null;
  revoked_sessions: number;
}

/**
 * `hr.sign_in.close_left`: the night's turn at the sign-ins of the people who left, for those with a
 * role in one company, as the platform (`system:workers`, the platform-only `hr.signins.close`).
 * - Somebody suspended already reads Left from their last day on (`app.settle_left_statuses()`),
 *   whatever the setting: it opens and closes nothing.
 * - Where `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `close`, and only there, the sign-ins still
 *   open are closed from the day after the last day, as *Suspend* does: the sessions and the phones
 *   end with them. The definer finds the people itself, so no caller names one, and leaves an
 *   Executive, whom only another Executive closes, and whoever a company still has on its staff
 *   list; they stay among what waits for the Executives.
 * One audit row a person says what changed, and of whoever it closed that it was because they left;
 * the day stands on HR's own row. One event a person, of the company whose turn it was: the run sees
 * that company alone, and the person's other companies are not its to name.
 */
export const closeLeftSignIns = defineCommand({
  name: 'hr.sign_in.close_left',
  permission: 'hr.signins.close',
  minScope: 'entity',
  input: CloseLeftSignInsInput,
  output: CloseLeftSignInsDto,
  auditFields: ['status', 'revokedSessions', 'personLeft'],
  // Run on a timer: a call that changed nothing leaves no audit row (DATA-6).
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const settled = (await ctx.tx.execute(
      sql`select s as user_id
            from app.settle_left_statuses(${input.entityId}::smallint, ${CLOSE_LEFT_SIGN_INS_LIMIT}) s`,
    )) as unknown as { user_id: string }[];
    for (const row of settled) {
      ctx.audit({
        aggregateType: 'user',
        aggregateId: row.user_id,
        entityId: null,
        before: { status: 'suspended' },
        after: { status: 'offboarded' },
      });
    }
    const settledUserIds = settled.map((r) => r.user_id);
    if (WORKSHOP_DEFAULTS.hr.signInAfterLeaving !== 'close') {
      return { settledUserIds, closedUserIds: [], keptUserIds: [] };
    }
    const rows = (await ctx.tx.execute(
      sql`select user_id, closed, status_before, revoked_sessions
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
          personLeft: true,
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
      settledUserIds,
      closedUserIds: closed.map((r) => r.user_id),
      keptUserIds: rows.filter((r) => !r.closed).map((r) => r.user_id),
    };
  },
});
