/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// What every scenario shares in k6: the target, checked when the script loads and again against
// the site's health route before the first scenario starts; the load accounts' sessions; the calls
// to server actions and pages; and the metrics named after NFR-01 (`nfr.js`).
/* global __ENV, open */
import { check, fail } from 'k6';
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';
import {
  actionBody,
  actionIds,
  actionResult,
  laterScriptPaths,
  scriptPaths,
} from './next-action.js';
import { BASELINE_TRIPS, CLIENT_TIME, median, netOfBaseline, requirement } from './nfr.js';
import { allowedFollowUp, BLOCKED_HOSTNAMES, checkAccounts, checkTarget } from './target.js';

// The address check runs as the script loads, before any request: a refused address stops k6
// with the reason, and there is no option that skips it.
export const TARGET = checkTarget(__ENV.LOAD_BASE_URL);

/** The file `tools/load/seed/load-data.ts accounts` wrote: sessions, fixtures and website keys. */
function readAccounts() {
  const path = __ENV.LOAD_ACCOUNTS_FILE;
  if (path === undefined || path === '') {
    throw new Error('LOAD_ACCOUNTS_FILE is not set: name the file the load seed wrote.');
  }
  const input = JSON.parse(open(path));
  checkAccounts(input, TARGET, Date.now());
  return input;
}

export const ACCOUNTS = readAccounts();

/** The options every run starts from: no redirects followed, no other name under the domain. */
export const BASE_OPTIONS = {
  maxRedirects: 0,
  blockHostnames: BLOCKED_HOSTNAMES,
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max', 'count'],
  setupTimeout: '5m',
};

export const metrics = {
  interaction: new Trend(requirement('interaction').metric, true),
  interactionClient: new Trend(CLIENT_TIME.metric, true),
  ingestion: new Trend(requirement('ingestion').metric, true),
  import: new Trend(requirement('import').metric, true),
  refused: new Counter('load_answers_refused'),
};

/** Whole seconds in a k6 duration string: `LOAD_DURATION` is in minutes. */
export function durationMinutes() {
  const minutes = Number(__ENV.LOAD_DURATION ?? '10');
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 240) {
    throw new Error('LOAD_DURATION is the run’s length in minutes, from 1 to 240.');
  }
  return minutes;
}

/** A random version 4 UUID, for idempotency keys. */
export function uuid() {
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += hex[8 + Math.floor(Math.random() * 4)];
    else out += hex[Math.floor(Math.random() * 16)];
  }
  return out;
}

/**
 * The request parameters of a signed-in call: the session cookie and a cookie jar of its own, so
 * the cookie the run was given is the only one sent (a refreshed one the server sets is dropped
 * with the jar), and no redirect is followed.
 */
function signedIn(cookie, tags, headers = {}) {
  return {
    headers: { cookie, ...headers },
    jar: new http.CookieJar(),
    redirects: 0,
    tags,
    timeout: '120s',
  };
}

/** The site answers its health route: the address is a BOS and it is up. Run in `setup()`. */
export function checkSite() {
  const res = http.get(`${TARGET.origin}/api/v1/health`, {
    redirects: 0,
    tags: { name: 'health' },
  });
  let ok = false;
  try {
    ok = res.status === 200 && res.json('status') === 'ok';
  } catch {
    ok = false;
  }
  if (!ok) fail(`${TARGET.origin} did not answer its health check (status ${String(res.status)})`);
}

/**
 * The first account of the file opens its home screen, before any scenario starts: a site whose
 * database was started fresh knows no session of an earlier file, and sends it to sign in.
 */
export function checkFirstSession() {
  const [first] = [...ACCOUNTS.callers, ...ACCOUNTS.converters, ...ACCOUNTS.importers];
  const status = first === undefined ? 0 : openPage(first.cookie, '/home').status;
  if (status !== 200) {
    fail(`the site refused the first session (status ${String(status)}): nothing was started`);
  }
}

/**
 * The network's share of every call, measured once before the scenarios start: the median of
 * `BASELINE_TRIPS` round trips from this runner to the health route, which touches nothing (no
 * database, no session). It is the trip to the site and back plus the platform's own handling.
 */
export function measureBaseline() {
  const times = [];
  for (let i = 0; i < BASELINE_TRIPS; i++) {
    const res = http.get(`${TARGET.origin}/api/v1/health`, {
      redirects: 0,
      tags: { name: 'baseline' },
    });
    if (res.status === 200) times.push(res.timings.duration);
  }
  if (times.length < BASELINE_TRIPS / 2) fail('the health route did not answer the baseline trips');
  return Math.round(median(times) * 10) / 10;
}

// The baseline this virtual user subtracts, from the run's `setup()` (`useBaseline`).
let baselineMs = 0;

/** Sets the network baseline of the run in this virtual user. */
export function useBaseline(ms) {
  baselineMs = typeof ms === 'number' && ms > 0 ? ms : 0;
}

/**
 * Records one interaction: the client's time as k6 measured it, and the same time less the
 * network baseline, which is what NFR-01's 300 ms at the 95th percentile is held to.
 */
export function recordInteraction(clientMs, action) {
  metrics.interactionClient.add(clientMs, { action });
  metrics.interaction.add(netOfBaseline(clientMs, baselineMs), { action });
}

/** Opens a page as a signed-in person; answers the response. Tagged by its path, not its query. */
export function openPage(cookie, path, tags = {}) {
  const name = `page ${path.split('?')[0]}`;
  return http.get(`${TARGET.origin}${path}`, signedIn(cookie, { name, ...tags }));
}

/** The most script files a discovery reads before it gives up. */
const MAX_SCRIPTS = 400;

/**
 * The ids of the named server actions, read from the scripts of a page the person can open. Fails
 * the run when one is missing: the page no longer calls it, and the scenario must change with it.
 */
export function discoverActions(cookie, path, names) {
  const page = openPage(cookie, path, { name: `discover ${path.split('?')[0]}` });
  if (page.status !== 200) {
    fail(`${path} answered ${String(page.status)} to the load account: is its session live?`);
  }
  // The page's scripts first, then those they load later, until every name is found.
  const ids = {};
  const queue = scriptPaths(page.body);
  const seen = new Set(queue);
  while (queue.length > 0 && names.some((n) => ids[n] === undefined) && seen.size <= MAX_SCRIPTS) {
    const script = queue.shift();
    const js = http.get(`${TARGET.origin}${script}`, { redirects: 0, tags: { name: 'script' } });
    if (js.status !== 200) continue;
    Object.assign(ids, actionIds(js.body));
    for (const later of laterScriptPaths(js.body)) {
      if (!seen.has(later)) {
        seen.add(later);
        queue.push(later);
      }
    }
  }
  const found = {};
  for (const name of names) {
    if (ids[name] === undefined) fail(`no server action ${name} on ${path}`);
    found[name] = ids[name];
  }
  return found;
}

/**
 * Calls a server action from a page, as the browser does, and answers its `ActionResult`. The
 * call's time is an interaction (NFR-01's 300 ms at the 95th percentile) unless `timed` is false;
 * a refused answer or an error counts against the checks.
 */
export function callAction(cookie, page, ids, name, args, options = {}) {
  const id = ids[name];
  if (id === undefined) fail(`the action ${name} was not discovered`);
  const tags = { name: `action ${name}`, action: name };
  const res = http.post(
    `${TARGET.origin}${page}`,
    actionBody(args),
    signedIn(cookie, tags, {
      accept: 'text/x-component',
      'content-type': 'text/plain;charset=UTF-8',
      'next-action': id,
      origin: TARGET.origin,
    }),
  );
  let result;
  try {
    result = res.status === 200 ? actionResult(res.body) : undefined;
  } catch {
    result = undefined;
  }
  const answered = result !== undefined && result !== null && typeof result.ok === 'boolean';
  const accepted = answered && (result.ok || (options.expectRefusal ?? []).includes(result.error));
  check(res, { [`${name} answered as expected`]: () => accepted });
  if (answered && !result.ok) metrics.refused.add(1, { action: name, error: String(result.error) });
  if (options.timed !== false) recordInteraction(res.timings.duration, name);
  return result ?? { ok: false, error: `status ${String(res.status)}` };
}

/** Sends bytes to the signed address an upload was given: the target itself, or the site's bucket. */
export function sendUpload(upload, body) {
  if (!allowedFollowUp(TARGET, upload.uploadUrl)) {
    fail('the upload address is neither this site nor its files bucket: refusing to send there');
  }
  const res = http.request(upload.method, upload.uploadUrl, body, {
    headers: upload.headers,
    redirects: 0,
    tags: { name: 'upload' },
    timeout: '120s',
  });
  check(res, { 'upload stored': (r) => r.status >= 200 && r.status < 300 });
  return res.status >= 200 && res.status < 300;
}

/** A pause of about `seconds`, from half to one and a half times it, as people pause. */
export function thinkTime(seconds) {
  return seconds * (0.5 + Math.random());
}
