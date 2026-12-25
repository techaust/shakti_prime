import { cache } from 'react';
import { inboxCount } from '../../actions/agents';
import { homeCaller } from '../../actions/home';
import {
  homeDayLanes,
  homeFirstSteps,
  homeSteps,
  homeTeamQueues,
  homeWaiting,
} from '../../actions/home-day';
import {
  homeFieldDay,
  homeGoodsIn,
  homeLeaves,
  homeMoneyDay,
  homeOwnWork,
  homeRunningLow,
  homeScheduleToday,
  homeStaffToday,
  homeStore,
} from '../../actions/home-work';
import { testNow } from '../../actions/support';
import { stepsOf } from '../../screens/home-day';

// The answers several parts of one page need (its title, its day line and its lines), read once
// while the page renders and shared, so a part never waits for another's read twice.

export const readNow = cache(async () => (await testNow()) ?? new Date());
export const readWaiting = cache(homeWaiting);
export const readLanes = cache(homeDayLanes);
export const readCaller = cache(homeCaller);
export const readInbox = cache(inboxCount);
export const readFirstSteps = cache(homeFirstSteps);

export const readTeamQueues = cache(homeTeamQueues);

/** What Converting asks of the person next, with the leads it asks it for. */
export const readSteps = cache(async () => {
  const [boards, now] = await Promise.all([homeSteps(), readNow()]);
  return boards.ok ? { ok: true as const, data: stepsOf(boards.data, now) } : boards;
});

// The homes of the work (docs/runs/phase7/vs-home-work.md).
export const readGoodsIn = cache(homeGoodsIn);
export const readRunningLow = cache(homeRunningLow);
export const readStore = cache(homeStore);
export const readScheduleToday = cache(homeScheduleToday);
export const readFieldDay = cache(homeFieldDay);
export const readOwnWork = cache(homeOwnWork);
export const readMoneyDay = cache(homeMoneyDay);
export const readLeaves = cache(homeLeaves);
export const readStaffToday = cache(homeStaffToday);
