/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// ⌘K search: each virtual user is a load caller typing into the palette (`searchPalette`, the
// shell's search on every screen), a text every couple of seconds: a made-up name, surname,
// village or the last four digits of a phone. Each search is an interaction held to NFR-01's
// 300 ms at the 95th percentile.
/* global __ENV, __VU, __ITER */
import { sleep } from 'k6';
import { madeUpSearch } from '../lib/made-up.js';
import { ACCOUNTS, callAction, discoverActions, thinkTime } from '../lib/k6.js';

const PAGE = '/home';
const ACTIONS = ['searchPalette'];

export const searchActions = ACTIONS;

export function searchConfig(minutes) {
  const users = Math.min(Number(__ENV.LOAD_SEARCHERS ?? '100'), ACCOUNTS.callers.length);
  if (users === 0) throw new Error('the accounts file holds no load callers');
  return {
    executor: 'constant-vus',
    exec: 'search',
    vus: users,
    duration: `${String(minutes * 60)}s`,
  };
}

export function searchSetup() {
  return discoverActions(ACCOUNTS.callers[0].cookie, PAGE, ACTIONS);
}

export function searchIteration(ids) {
  const me = ACCOUNTS.callers[(__VU - 1) % ACCOUNTS.callers.length];
  callAction(me.cookie, PAGE, ids, 'searchPalette', [{ q: madeUpSearch(__VU * 7919 + __ITER) }]);
  sleep(thinkTime(Number(__ENV.LOAD_SEARCH_SECONDS ?? '2')));
}
