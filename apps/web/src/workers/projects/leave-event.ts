import type { DeliveredEvent, RecordLeaveUnavailabilityDto } from '@shakti/contracts';
import { executeCommand, recordLeaveUnavailability } from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';

/**
 * The schedule's worker for one `hr.leave.approved` or `hr.leave.changed` event
 * (docs/03-roadmap-appendix/phase5.md §6.4), as `system:workers` of the event's company
 * (`projects.unavailability.record_leave`, platform-only `projects.unavailability.process`): the
 * person's time away is made to equal the leave. The command reads the leave itself, not the event,
 * so a repeat delivery changes nothing and a cancellation may arrive before the approval.
 */
export async function handleLeaveEvent(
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
