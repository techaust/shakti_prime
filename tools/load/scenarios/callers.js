/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// Callers working their queues (NFR-02's 100 concurrent users): each virtual user is one load
// caller, signed in, on the Cold Caller workspace (`/calling`), doing what the screen does for a
// call: the queue, the lead, the call logged with an unanswered outcome (the lead comes back on
// the retry rule), now and then the workspace's search and the page itself. Every call is an
// interaction held to NFR-01's 300 ms at the 95th percentile.
/* global __ENV, __VU, __ITER */
import { sleep } from 'k6';
import { madeUpSearch } from '../lib/made-up.js';
import {
  ACCOUNTS,
  callAction,
  discoverActions,
  openPage,
  recordInteraction,
  thinkTime,
  uuid,
} from '../lib/k6.js';

const PAGE = '/calling';
const ACTIONS = ['listCallQueue', 'loadLeadPage', 'logCall', 'searchCallLeads'];

export function callersConfig(minutes) {
  const callers = ACCOUNTS.callers.length;
  if (callers === 0) throw new Error('the accounts file holds no load callers');
  const users = Math.min(Number(__ENV.LOAD_CALLERS ?? '100'), callers);
  return {
    executor: 'ramping-vus',
    exec: 'callers',
    startVUs: 0,
    // A tenth of the run to bring every caller in, as a morning shift starts.
    stages: [
      { duration: `${String(Math.max(1, Math.round(minutes * 6)))}s`, target: users },
      { duration: `${String(Math.round(minutes * 54))}s`, target: users },
    ],
    gracefulRampDown: '30s',
  };
}

export const callersActions = ACTIONS;

export function callersSetup() {
  return discoverActions(ACCOUNTS.callers[0].cookie, PAGE, ACTIONS);
}

/** One call by the caller this virtual user is. */
export function callersIteration(ids) {
  const me = ACCOUNTS.callers[(__VU - 1) % ACCOUNTS.callers.length];
  const think = Number(__ENV.LOAD_THINK_SECONDS ?? '5');
  if (__ITER % 10 === 0) {
    const page = openPage(me.cookie, PAGE);
    recordInteraction(page.timings.duration, 'page /calling');
  }
  const queue = callAction(me.cookie, PAGE, ids, 'listCallQueue', [{ limit: 50 }]);
  const items = queue.ok ? queue.data.items : [];
  if (items.length === 0) {
    sleep(thinkTime(think));
    return;
  }
  const item = items[Math.floor(Math.random() * Math.min(items.length, 10))];
  const ref = { entityId: item.entityId, opportunityId: item.opportunityId };
  const lead = callAction(me.cookie, PAGE, ids, 'loadLeadPage', [ref]);
  sleep(thinkTime(think));
  if (lead.ok && lead.data.can.log) {
    const retry = lead.data.dispositions.find((d) => d.nextAction === 'retry');
    if (retry !== undefined) {
      callAction(
        me.cookie,
        PAGE,
        ids,
        'logCall',
        [{ ...ref, dispositionId: retry.id, durationSeconds: 20 }, uuid()],
        // The lead can change under the caller (a colleague's call, the retry rule): the action
        // answers the catalogue reason (`errorKey()`), not the code.
        { expectRefusal: ['call_lead_closed', 'concurrent_change', 'conflict'] },
      );
    }
  }
  if (__ITER % 3 === 0) {
    callAction(me.cookie, PAGE, ids, 'searchCallLeads', [
      { q: madeUpSearch(__VU * 1000 + __ITER) },
    ]);
  }
  sleep(thinkTime(think));
}
