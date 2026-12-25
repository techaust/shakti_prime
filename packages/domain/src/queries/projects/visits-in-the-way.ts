import {
  DomainError,
  LastDayVisitsInput,
  LeaveVisitsInput,
  ProjectLeaversVisitsInput,
  type VisitsInTheWayDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { checkPermission } from '../../command/run-command';
import { visitsInTheWay } from '../../projects/visits-in-the-way';
import { parseQueryInput } from '../parse-input';

/**
 * The visits that the questions before a decision name (docs/runs/phase7/fu-booked-and-away.md):
 * each question for whoever may make its decision, and each visit as far as they may read it. That
 * of a change of roles is `readRoleChange()`.
 */

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Before *Approve*: the visits that stand in the days of a leave, for whoever decides it. */
export async function readLeaveVisits(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<VisitsInTheWayDto> {
  const input = parseQueryInput(LeaveVisitsInput, rawInput, 'hr.leave.visits');
  checkPermission(ctx.principal, 'hr.leave.approve', 'team');
  return visitsInTheWay(ctx.tx, { by: 'leave', requestId: input.id });
}

/** Before a last day is saved: the visits after it, for HR. */
export async function readLastDayVisits(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<VisitsInTheWayDto> {
  const input = parseQueryInput(LastDayVisitsInput, rawInput, 'hr.employee.last_day_visits');
  checkPermission(ctx.principal, 'hr.employee.write', 'all');
  return visitsInTheWay(ctx.tx, { by: 'last_day', employeeId: input.id, day: input.leftOn });
}

/** Before people are taken off a project: their visits to come on it, for whoever changes them. */
export async function readProjectLeaversVisits(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<VisitsInTheWayDto> {
  const input = parseQueryInput(
    ProjectLeaversVisitsInput,
    rawInput,
    'projects.people.visits_of_leavers',
  );
  checkPermission(ctx.principal, 'projects.write', 'entity');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  return visitsInTheWay(ctx.tx, {
    by: 'project',
    entityId: input.entityId,
    projectId: input.projectId,
    people: input.personIds,
  });
}
