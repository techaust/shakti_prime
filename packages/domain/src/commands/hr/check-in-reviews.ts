import {
  CheckInReviewsDto,
  DomainError,
  newId,
  ReviewCheckInsInput,
  type CheckInReviewDecision,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, inArray } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertManagesEmployee } from '../../hr/approver-scope';
import { attendancePerson } from '../../hr/attendance-load';

/**
 * `hr.attendance.review` (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): one decision on up
 * to a hundred check-ins F4 marked for review, so HR can accept a day's check-ins at once while no
 * office is set. An accepted check-in counts towards its day; a rejected one never does. The
 * decision is recorded beside the check-in (which never changes) and is final: a wrong one is
 * corrected by regularising the day. A decider decides in their scope (HR and the Executive for
 * anyone, anyone else for the people they manage), never on their own check-in. Audited with the
 * decision and the note, never a position or a distance. People only; no event.
 */
export const reviewCheckIns = defineCommand({
  name: 'hr.attendance.review',
  permission: 'hr.attendance.read',
  minScope: 'team',
  peopleOnly: true,
  input: ReviewCheckInsInput,
  output: CheckInReviewsDto,
  auditFields: ['decision', 'reviewNote'],
  constraintReasons: { attendance_event_reviews_event_unique: 'check_in_reviewed' },
  async handler(ctx, input) {
    const ev = schema.attendanceEvents;
    const rv = schema.attendanceEventReviews;
    const events = await ctx.tx
      .select({
        id: ev.id,
        entityId: ev.entityId,
        employeeId: ev.employeeId,
        needsReview: ev.needsReview,
        reviewed: rv.id,
      })
      .from(ev)
      .leftJoin(rv, eq(rv.eventId, ev.id))
      .where(inArray(ev.id, input.eventIds));
    if (events.length !== input.eventIds.length) {
      throw new DomainError('not_found', 'a check-in is not readable', {
        reason: 'check_in_missing',
      });
    }
    for (const e of events) {
      if (!ctx.entityIds.includes(e.entityId)) {
        throw new DomainError('forbidden', 'company outside the request scope', {
          reason: 'config_company_scope',
        });
      }
      if (!e.needsReview) {
        throw new DomainError('validation_failed', `check-in ${e.id} is not for review`, {
          reason: 'check_in_not_for_review',
        });
      }
      if (e.reviewed !== null) {
        throw new DomainError('conflict', `check-in ${e.id} is already decided`, {
          reason: 'check_in_reviewed',
        });
      }
    }
    for (const employeeId of new Set(events.map((e) => e.employeeId))) {
      const person = await attendancePerson(ctx.tx, employeeId);
      if (person === undefined) {
        throw new DomainError('not_found', `employee ${employeeId} is not readable`, {
          reason: 'employee_missing',
        });
      }
      if (person.userId === ctx.principal.id) {
        throw new DomainError('forbidden', 'nobody decides their own check-in', {
          reason: 'check_in_own_review',
        });
      }
      await assertManagesEmployee(ctx, 'hr.attendance.manage', person.managerId, {
        message: 'the check-in is outside the decider scope',
        reason: 'check_in_outside_scope',
      });
    }
    const rows = await ctx.tx
      .insert(rv)
      .values(
        events.map((e) => ({
          id: newId(),
          entityId: e.entityId,
          eventId: e.id,
          decision: input.decision,
          note: input.note,
          decidedBy: ctx.principal.id,
          decidedAt: ctx.now,
        })),
      )
      .returning();
    for (const row of rows) {
      ctx.audit({
        aggregateType: 'attendance_event',
        aggregateId: row.eventId,
        entityId: row.entityId,
        before: null,
        after: { decision: row.decision, reviewNote: row.note },
      });
    }
    return {
      reviews: rows
        .map((row) => ({
          eventId: row.eventId,
          entityId: row.entityId,
          decision: row.decision as CheckInReviewDecision,
          note: row.note,
          decidedAt: row.decidedAt.toISOString(),
        }))
        .sort((a, b) => input.eventIds.indexOf(a.eventId) - input.eventIds.indexOf(b.eventId)),
    };
  },
});
