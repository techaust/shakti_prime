import { cache } from 'react';
import { inboxCount } from '../../actions/agents';
import { listTeamQueues } from '../../actions/calling';
import { loadConvertingBoard } from '../../actions/converting';
import { homeCaller } from '../../actions/home';
import { homeDayLanes, homeWaiting } from '../../actions/home-day';
import { sessionSectionEntities, testNow } from '../../actions/support';
import { firstFailure } from '../../screens/result';

// The answers several parts of one page need (its title, its day line and its lines), read once
// while the page renders and shared, so a part never waits for another's read twice.

export const readNow = cache(async () => (await testNow()) ?? new Date());
export const readWaiting = cache(homeWaiting);
export const readLanes = cache(homeDayLanes);
export const readCaller = cache(homeCaller);
export const readInbox = cache(inboxCount);

/** Every caller's queue of the lead's teams, a company at a time. */
export const readTeamQueues = cache(async () => {
  const entityIds = await sessionSectionEntities('lead');
  const answers = await Promise.all(entityIds.map((entityId) => listTeamQueues({ entityId })));
  const failure = firstFailure(...answers);
  return failure === undefined
    ? { ok: true as const, data: answers.flatMap((a) => (a.ok ? a.data : [])) }
    : { ok: false as const, failure };
});

/** What Converting asks of the person next, with the leads it asks it for. */
export const readSteps = cache(async () => {
  const entityIds = await sessionSectionEntities('converter');
  const answers = await Promise.all(entityIds.map((entityId) => loadConvertingBoard({ entityId })));
  const failure = firstFailure(...answers);
  if (failure !== undefined) return { ok: false as const, failure };
  const boards = answers.flatMap((a) => (a.ok ? [a.data] : []));
  const leads = new Map(boards.flatMap((b) => b.leads).map((l) => [l.opportunityId, l]));
  return {
    ok: true as const,
    data: boards.flatMap((b) => b.actions).map((a) => ({ ...a, lead: leads.get(a.opportunityId) })),
  };
});
