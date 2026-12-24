import { RecordLeaveUnavailabilityDto, RecordLeaveUnavailabilityInput } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

interface WrittenRow {
  away_id: string;
  away_person: string;
  away_from: Date | string;
  away_to: Date | string;
}

/**
 * `projects.unavailability.record_leave` (docs/03-roadmap-appendix/phase4.md §2, phase5.md §6.4):
 * the platform's answer to `hr.leave.approved`, run by the event worker as `system:workers` with
 * the platform-only `projects.unavailability.process`. It writes the person's time away for the
 * leave's days only through `app.record_leave_unavailability()` (ADR 0020), which reads the person
 * and the days from the approved request: midnight to midnight in India, the first and last day
 * included. Leave is asked for in whole days, so it blocks whole days.
 *
 * Nothing is written for a person with no sign-in or no role in the company, who are on no board
 * there, nor twice for one leave, so a repeat delivery changes nothing. No visit is moved: the
 * board names one already booked on those days as a clash (`findScheduleConflicts()`).
 */
export const recordLeaveUnavailability = defineCommand({
  name: 'projects.unavailability.record_leave',
  permission: 'projects.unavailability.process',
  minScope: 'entity',
  input: RecordLeaveUnavailabilityInput,
  output: RecordLeaveUnavailabilityDto,
  auditFields: ['awayKind', 'startsAt', 'endsAt'],
  // Run for every approved leave: a call that wrote nothing leaves no audit row.
  auditWhen: 'changed',
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const rows = (await ctx.tx.execute(
      sql`select away_id::text as away_id, away_person::text as away_person, away_from, away_to
            from app.record_leave_unavailability(${input.entityId}::smallint,
                                                 ${input.leaveRequestId}::uuid)`,
    )) as unknown as WrittenRow[];
    for (const row of rows) {
      ctx.audit({
        aggregateType: 'unavailability',
        aggregateId: row.away_id,
        entityId: input.entityId,
        after: {
          personId: row.away_person,
          leaveRequestId: input.leaveRequestId,
          awayKind: 'leave',
          startsAt: new Date(row.away_from).toISOString(),
          endsAt: new Date(row.away_to).toISOString(),
        },
      });
    }
    return { recorded: rows.length };
  },
});
