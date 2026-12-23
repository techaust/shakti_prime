import {
  RecordLeaveUnavailabilityDto,
  RecordLeaveUnavailabilityInput,
  RecordPersonLeaveUnavailabilityInput,
  SettleLeaveUnavailabilityInput,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * The visit schedule follows HR's record of leave (docs/03-roadmap-appendix/phase4.md §2, phase5.md
 * §6.4). The commands are the platform's, two for the event workers and one for the daily run, as
 * `system:workers` with the platform-only `projects.unavailability.process`, and write only through
 * a definer (ADR 0020) that reads the person, the days and the state from the leave itself and
 * makes the time away equal it: midnight to midnight in India, from today on, for approved leave of
 * a person who signs in and goes on visits in any company (a Field Engineer, a member of a crew on
 * the board, or anybody with a visit still ahead), and nothing otherwise. So a repeat delivery, or
 * events in any order, end the same.
 *
 * No visit is moved: the board names one already booked on those days as a clash
 * (`findScheduleConflicts()`), and a cancelled leave's clash goes.
 */

interface ChangedRow {
  change: 'added' | 'removed';
  away_id: string;
  away_leave: string;
  away_person: string;
  away_from: Date | string;
  away_to: Date | string;
}

const AUDIT_FIELDS = ['awayKind', 'startsAt', 'endsAt'] as const;

/** Runs one of the definers and writes an audit row for each time away it added or removed. */
async function follow(ctx: CommandContext, entityId: number, call: SQL) {
  requireEntity(ctx, entityId);
  const rows = (await ctx.tx.execute(
    sql`select change, away_id::text as away_id, away_leave::text as away_leave,
               away_person::text as away_person, away_from, away_to
          from ${call}`,
  )) as unknown as ChangedRow[];
  for (const row of rows) {
    const away = {
      personId: row.away_person,
      leaveRequestId: row.away_leave,
      awayKind: 'leave',
      startsAt: new Date(row.away_from).toISOString(),
      endsAt: new Date(row.away_to).toISOString(),
    };
    ctx.audit({
      aggregateType: 'unavailability',
      aggregateId: row.away_id,
      entityId,
      ...(row.change === 'added' ? { after: away } : { before: away }),
    });
  }
  const recorded = rows.filter((r) => r.change === 'added').length;
  return { recorded, removed: rows.length - recorded };
}

/** `projects.unavailability.record_leave`: one leave, after its approval or its cancellation. */
export const recordLeaveUnavailability = defineCommand({
  name: 'projects.unavailability.record_leave',
  permission: 'projects.unavailability.process',
  minScope: 'entity',
  input: RecordLeaveUnavailabilityInput,
  output: RecordLeaveUnavailabilityDto,
  auditFields: AUDIT_FIELDS,
  // Run for every event of a leave: a call that changed nothing leaves no audit row.
  auditWhen: 'changed',
  handler: (ctx, input) =>
    follow(
      ctx,
      input.entityId,
      sql`app.record_leave_unavailability(${input.entityId}::smallint,
                                          ${input.leaveRequestId}::uuid)`,
    ),
});

/**
 * `projects.unavailability.record_person_leave`: every leave of one person in the company, after
 * their sign-in changed (named by their staff record) or after they may have started or stopped
 * going on visits (named by their sign-in).
 */
export const recordPersonLeaveUnavailability = defineCommand({
  name: 'projects.unavailability.record_person_leave',
  permission: 'projects.unavailability.process',
  minScope: 'entity',
  input: RecordPersonLeaveUnavailabilityInput,
  output: RecordLeaveUnavailabilityDto,
  auditFields: AUDIT_FIELDS,
  auditWhen: 'changed',
  handler: (ctx, input) =>
    follow(
      ctx,
      input.entityId,
      sql`app.record_person_leave_unavailability(
            ${input.entityId}::smallint,
            ${'employeeId' in input ? input.employeeId : null}::uuid,
            ${'personId' in input ? input.personId : null}::uuid)`,
    ),
});

/**
 * `projects.unavailability.settle_leave`: the daily run over a company. A visit passes with no
 * event, so the leave of a person whose last visit is over, and who has no other reason to be on
 * the board, comes off it here, as does leave that is over.
 */
export const settleLeaveUnavailability = defineCommand({
  name: 'projects.unavailability.settle_leave',
  permission: 'projects.unavailability.process',
  minScope: 'entity',
  input: SettleLeaveUnavailabilityInput,
  output: RecordLeaveUnavailabilityDto,
  auditFields: AUDIT_FIELDS,
  auditWhen: 'changed',
  handler: (ctx, input) =>
    follow(ctx, input.entityId, sql`app.settle_leave_unavailability(${input.entityId}::smallint)`),
});
