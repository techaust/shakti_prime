import {
  DomainError,
  LeadPersonDto,
  ListLeadAssigneesInput,
  type LeadPersonDto as LeadPerson,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { checkPermission, isAgent } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { listCallerProfiles } from './caller-profiles';
import { openLeadsByPerson } from './open-leads';

/**
 * Who a manager may give a lead to in one company, with what helps to choose: whether each person is
 * present, and how many open leads they have, of their limit where one is set. The people are those
 * `listLeadAssignees()` offers a manager (active, their role works on leads, in the caller's company
 * or team). Those present come first, then by name. Read in a request narrowed to the company, so
 * that row security applies the team the caller leads there.
 */
export async function listLeadPeople(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<LeadPerson[]> {
  const { entityId } = parseQueryInput(ListLeadAssigneesInput, rawInput, 'crm.lead.people');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'a lead is given out by people, not agents');
  }
  checkPermission(ctx.principal, 'crm.lead.assign', 'team');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const people = await listCallerProfiles(ctx, { entityId });
  const counted = await openLeadsByPerson(ctx, {
    ownerIds: people.map((p) => p.userId),
    entityIds: [entityId],
  });
  const openOf = new Map(counted.map((row) => [row.ownerId, row.leads]));
  const away = (p: LeadPerson) => Number(p.presence === 'away');
  return (
    people
      .map((p) =>
        LeadPersonDto.parse({
          id: p.userId,
          name: p.name,
          teamId: p.teamId,
          presence: p.presence,
          openLeads: openOf.get(p.userId) ?? 0,
          maxOpen: p.maxOpen,
        }),
      )
      // The profiles come by name, and the sort keeps that order within each group.
      .sort((a, b) => away(a) - away(b))
  );
}
