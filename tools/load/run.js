/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// The load test of the BOS (docs/04-architecture-appendix/load-test.md): k6 runs this file, with
//   LOAD_BASE_URL       the site (https://shaktiprime.com, only while its database holds made-up data
//                       alone), or a local `next start` (anything else is refused)
//   LOAD_ACCOUNTS_FILE  the absolute path of the file `tools/load/seed/load-data.ts accounts` wrote
//   LOAD_SCENARIO       ingestion (this machine only), callers, sales, import, search, or all
//                       (several, comma-separated; on a hosted site, all is every scenario but ingestion)
//   LOAD_DURATION       the run's length in minutes (10)
//   LOAD_RUNNER         where k6 runs, in words, for the record (`a developer machine`)
// for example: k6 run -e LOAD_BASE_URL=http://localhost:3000 -e LOAD_ACCOUNTS_FILE=$PWD/tools/load/.out/k6-input-local.json -e LOAD_SCENARIO=callers -e LOAD_DURATION=2 tools/load/run.js
// The thresholds are NFR-01's (`lib/nfr.js`); `handleSummary` writes the run's record to
// `tools/load/results/` (LOAD_RESULTS_DIR) as JSON and Markdown.
/* global __ENV */
import {
  BASE_OPTIONS,
  checkFirstSession,
  checkSite,
  durationMinutes,
  measureBaseline,
  TARGET,
  useBaseline,
} from './lib/k6.js';
import { CLIENT_TIME, thresholdsFor } from './lib/nfr.js';
import { summaryMarkdown } from './lib/summary.js';
import {
  callersActions,
  callersConfig,
  callersIteration,
  callersSetup,
} from './scenarios/callers.js';
import { importConfig, importIteration, importSetup } from './scenarios/import.js';
import { ingestionConfig, ingestionIteration } from './scenarios/ingestion.js';
import { salesActions, salesConfig, salesIteration, salesSetup } from './scenarios/sales.js';
import { searchActions, searchConfig, searchIteration, searchSetup } from './scenarios/search.js';

const SCENARIOS = {
  ingestion: { config: ingestionConfig, measures: ['ingestion'], actions: [] },
  callers: { config: callersConfig, measures: ['interaction'], actions: callersActions },
  sales: { config: salesConfig, measures: ['interaction'], actions: salesActions },
  import: { config: importConfig, measures: ['import'], actions: [] },
  search: { config: searchConfig, measures: ['interaction'], actions: searchActions },
};

/**
 * Ingestion runs only on this machine (the owner's decision of 30-11-2026, LT1's question 1): the
 * hosted site checks every enquiry's Turnstile answer with a real secret, which no run can answer.
 */
const LOCAL_ONLY = ['ingestion'];

/** The scenarios of the run; `all` is every scenario the target takes. */
function chosen() {
  const raw = (__ENV.LOAD_SCENARIO ?? '').trim();
  const names =
    raw === 'all'
      ? Object.keys(SCENARIOS).filter((n) => TARGET.kind === 'local' || !LOCAL_ONLY.includes(n))
      : raw.split(',').map((s) => s.trim());
  for (const name of names) {
    if (SCENARIOS[name] === undefined) {
      throw new Error(
        `LOAD_SCENARIO names ${JSON.stringify(name)}: choose from ${Object.keys(SCENARIOS).join(', ')} or all.`,
      );
    }
    if (TARGET.kind !== 'local' && LOCAL_ONLY.includes(name)) {
      throw new Error(
        `The ${name} scenario runs on this machine only: the hosted site checks every enquiry with a real Turnstile secret, which a load run cannot answer.`,
      );
    }
  }
  return [...new Set(names)];
}

const NAMES = chosen();
const MINUTES = durationMinutes();

/** NFR-01's thresholds for what this run measures, for the run and per scenario and interaction. */
function thresholds() {
  const measures = [...new Set(NAMES.flatMap((n) => SCENARIOS[n].measures))];
  const out = thresholdsFor(measures);
  for (const [metric, limits] of Object.entries(thresholdsFor(['interaction']))) {
    if (metric === 'checks' || out[metric] === undefined) continue;
    // The client's own time beside each scope, reported and never failing (`CLIENT_TIME`).
    const client = [CLIENT_TIME.threshold];
    out[CLIENT_TIME.metric] = client;
    for (const name of NAMES) {
      if (!SCENARIOS[name].measures.includes('interaction')) continue;
      out[`${metric}{scenario:${name}}`] = limits;
      out[`${CLIENT_TIME.metric}{scenario:${name}}`] = client;
      for (const action of SCENARIOS[name].actions) {
        out[`${metric}{action:${action}}`] = limits;
        out[`${CLIENT_TIME.metric}{action:${action}}`] = client;
      }
    }
  }
  return out;
}

export const options = {
  ...BASE_OPTIONS,
  scenarios: Object.fromEntries(NAMES.map((name) => [name, SCENARIOS[name].config(MINUTES)])),
  thresholds: thresholds(),
};

/**
 * Before the first scenario: the site's health, the file's first session, the network baseline from this runner, then the
 * actions each scenario calls.
 */
export function setup() {
  checkSite();
  checkFirstSession();
  return {
    startedAt: new Date().toISOString(),
    baselineMs: measureBaseline(),
    callers: NAMES.includes('callers') ? callersSetup() : null,
    sales: NAMES.includes('sales') ? salesSetup() : null,
    import: NAMES.includes('import') ? importSetup() : null,
    search: NAMES.includes('search') ? searchSetup() : null,
  };
}

export function ingestion(data) {
  useBaseline(data.baselineMs);
  ingestionIteration();
}

export function callers(data) {
  useBaseline(data.baselineMs);
  callersIteration(data.callers);
}

export function sales(data) {
  useBaseline(data.baselineMs);
  salesIteration(data.sales);
}

export function importRun(data) {
  useBaseline(data.baselineMs);
  importIteration(data.import);
}

export function search(data) {
  useBaseline(data.baselineMs);
  searchIteration(data.search);
}

export function handleSummary(data) {
  const startedAt = data.setup_data?.startedAt ?? new Date().toISOString();
  const stamp = startedAt.replace(/[:.]/g, '-');
  const dir = __ENV.LOAD_RESULTS_DIR ?? 'tools/load/results';
  const base = `${dir}/${NAMES.join('-')}-${TARGET.kind}-${stamp}`;
  const markdown = summaryMarkdown(data, {
    scenarios: NAMES.join(', '),
    origin: TARGET.origin,
    kind: TARGET.kind,
    duration: `${String(MINUTES)} minutes`,
    startedAt,
    runner: __ENV.LOAD_RUNNER ?? 'a developer machine',
    baselineMs: data.setup_data?.baselineMs ?? null,
  });
  return {
    stdout: `\n${markdown}\n`,
    [`${base}.md`]: markdown,
    [`${base}.json`]: JSON.stringify(data, null, 2),
  };
}
