import type { DeliveredEvent, RecordLeaveUnavailabilityDto } from '@shakti/contracts';
import { executeCommand, recordPersonLeaveUnavailability } from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';

/**
 * The schedule's worker for the two events that move a person's leave as a whole
 * (docs/03-roadmap-appendix/phase5.md §6.4), as `system:workers` of the event's company
 * (`projects.unavailability.record_person_leave`): `hr.employee.sign_in_changed` names the staff
 * record, and `projects.visit_people.changed` the person. Every approved leave of theirs, past
 * leave too, is brought in line with the record as it stands now, so a repeat changes nothing.
 */
export async function handlePersonLeaveChanged(
  named: 'employee' | 'person',
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<RecordLeaveUnavailabilityDto> {
  return executeCommand(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    recordPersonLeaveUnavailability,
    named === 'employee'
      ? { entityId: event.entityId, employeeId: event.aggregateId }
      : { entityId: event.entityId, personId: event.aggregateId },
  );
}
