import { cache } from 'react';
import { inboxCount } from '../../actions/agents';
import { homeCaller } from '../../actions/home';
import { homeDayLanes, homeSteps, homeTeamQueues, homeWaiting } from '../../actions/home-day';
import { testNow } from '../../actions/support';

// The answers several parts of one page need (its title, its day line and its lines), read once
// while the page renders and shared, so a part never waits for another's read twice.

export const readNow = cache(async () => (await testNow()) ?? new Date());
export const readWaiting = cache(homeWaiting);
export const readLanes = cache(homeDayLanes);
export const readCaller = cache(homeCaller);
export const readInbox = cache(inboxCount);

export const readTeamQueues = cache(homeTeamQueues);

/** What Converting asks of the person next, with the leads it asks it for. */
export const readSteps = cache(async () => {
  const boards = await homeSteps();
  if (!boards.ok) return boards;
  const leads = new Map(boards.data.flatMap((b) => b.leads).map((l) => [l.opportunityId, l]));
  return {
    ok: true as const,
    data: {
      steps: boards.data
        .flatMap((b) => b.actions)
        .map((a) => ({ ...a, lead: leads.get(a.opportunityId) })),
      /** Converting reads so many leads and no more, so there may be more steps than it answered. */
      cut: boards.data.some((b) => b.truncated),
    },
  };
});
