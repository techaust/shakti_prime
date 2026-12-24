import type { DeliveredEvent } from '@shakti/contracts';
import {
  executeCommand,
  executeQuery,
  personLeaveCompanies,
  recordPersonLeaveUnavailability,
} from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';
import { systemWorkersPrincipal } from '../events/system-principal';

/**
 * The schedule's worker for the two events that move a person's leave as a whole
 * (docs/03-roadmap-appendix/phase5.md §6.4), as `system:workers`
 * (`projects.unavailability.record_person_leave`). `hr.employee.sign_in_changed` names the staff
 * record, which is one company's. `projects.visit_people.changed` names the person, who goes on
 * visits or not over every company, so their leave in each company that holds any is put right,
 * one company at a time. Every approved leave of theirs is brought in line with the record as it
 * stands now, so a repeat changes nothing.
 */
export async function handlePersonLeaveChanged(
  named: 'employee' | 'person',
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  const { requestId } = ctx;
  if (named === 'employee') {
    await executeCommand(
      ctx.principal,
      { entityIds: [event.entityId], requestId },
      recordPersonLeaveUnavailability,
      { entityId: event.entityId, employeeId: event.aggregateId },
    );
    return;
  }
  const companies = await executeQuery(
    ctx.principal,
    { entityIds: [event.entityId], requestId },
    (context) => personLeaveCompanies(context, event.aggregateId),
    { name: 'personLeaveCompanies' },
  );
  for (const entityId of companies) {
    await executeCommand(
      systemWorkersPrincipal(entityId),
      { entityIds: [entityId], requestId },
      recordPersonLeaveUnavailability,
      { entityId, personId: event.aggregateId },
    );
  }
}
