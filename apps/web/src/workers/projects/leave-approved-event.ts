import type { DeliveredEvent, RecordLeaveUnavailabilityDto } from '@shakti/contracts';
import { executeCommand, recordLeaveUnavailability } from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';

/**
 * The schedule's worker for one `hr.leave.approved` event (docs/03-roadmap-appendix/phase5.md
 * §6.4), as `system:workers` of the event's company (`projects.unavailability.record_leave`,
 * platform-only `projects.unavailability.process`): the leave's days become the person's time away.
 * The command reads the days from the leave itself, not from the event, and writes them once, so a
 * repeat delivery changes nothing.
 */
export async function handleLeaveApproved(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<RecordLeaveUnavailabilityDto> {
  return executeCommand(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    recordLeaveUnavailability,
    { entityId: event.entityId, leaveRequestId: event.aggregateId },
  );
}
