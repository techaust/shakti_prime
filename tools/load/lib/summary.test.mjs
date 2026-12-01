/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// `node --test tools/load/lib/*.test.mjs`: the thresholds and the run's record.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLIENT_TIME,
  failedImportMs,
  importLimitMs,
  median,
  netOfBaseline,
  REQUIREMENTS,
  requirement,
  thresholdsFor,
} from './nfr.js';
import { summaryMarkdown, summaryRows } from './summary.js';

test('each threshold is NFR-01’s figure, on a metric named after it', () => {
  assert.deepEqual(
    REQUIREMENTS.map((r) => [r.requirement, r.metric, r.threshold]),
    [
      ['NFR-01 p95 interaction < 300 ms', 'nfr01_p95_interaction_under_300ms', 'p(95)<300'],
      [
        'NFR-01 ingestion → assignment < 10 s',
        'nfr01_ingestion_to_assignment_under_10s',
        'max<10000',
      ],
      ['NFR-01 50k-row import < 5 min', 'nfr01_import_50k_rows_under_5min', 'max<300000'],
    ],
  );
  for (const r of REQUIREMENTS) assert.match(r.metric, /^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/);
});

test('a run is held to the requirements it measures and to its checks', () => {
  assert.deepEqual(thresholdsFor(['interaction']), {
    checks: ['rate>0.99'],
    nfr01_p95_interaction_under_300ms: ['p(95)<300'],
  });
  assert.deepEqual(Object.keys(thresholdsFor(['ingestion', 'import'])), [
    'checks',
    'nfr01_ingestion_to_assignment_under_10s',
    'nfr01_import_50k_rows_under_5min',
  ]);
  assert.throws(() => requirement('nothing'));
});

const data = {
  metrics: {
    nfr01_p95_interaction_under_300ms: {
      values: { count: 1200, 'p(95)': 212.34, max: 950 },
      thresholds: { 'p(95)<300': { ok: true } },
    },
    'nfr01_p95_interaction_under_300ms{action:listCallQueue}': {
      values: { count: 400, 'p(95)': 310.06 },
      thresholds: { 'p(95)<300': { ok: false } },
    },
    'load_interaction_client_ms{action:listCallQueue}': {
      values: { count: 400, 'p(95)': 512.06 },
      thresholds: { 'p(95)>=0': { ok: true } },
    },
    nfr01_import_50k_rows_under_5min: { values: { count: 0 } },
    checks: {
      values: { rate: 0.9975, passes: 3990, fails: 10 },
      thresholds: { 'rate>0.99': { ok: true } },
    },
    http_req_duration: { values: { 'p(95)': 1 } },
  },
};

test('the record has a row per requirement and interaction measured, and the checks', () => {
  assert.deepEqual(summaryRows(data), [
    {
      requirement: 'NFR-01 p95 interaction < 300 ms',
      scope: 'all',
      measured: 212.3,
      unit: 'ms',
      stat: 'p(95)',
      count: 1200,
      result: 'met',
    },
    {
      requirement: 'NFR-01 p95 interaction < 300 ms',
      scope: 'action listCallQueue',
      measured: 310.1,
      unit: 'ms',
      stat: 'p(95)',
      count: 400,
      result: 'missed',
    },
    {
      requirement: 'Client time of an interaction, network included (not held to a limit)',
      scope: 'action listCallQueue',
      measured: 512.1,
      unit: 'ms',
      stat: 'p(95)',
      count: 400,
      result: 'reported',
    },
    {
      requirement: 'Answers as expected (at least 99 %)',
      scope: 'all',
      measured: 99.8,
      unit: '%',
      stat: 'rate',
      count: 4000,
      result: 'met',
    },
  ]);
});

test('the Markdown names the run and holds the table', () => {
  const text = summaryMarkdown(data, {
    scenarios: 'callers',
    origin: 'http://localhost:3033',
    kind: 'local',
    duration: '10 minutes',
    startedAt: '2026-11-30T10:00:00.000Z',
    runner: 'a GitHub-hosted runner',
    baselineMs: 201.5,
  });
  assert.match(
    text,
    /Runner: a GitHub-hosted runner\. Network baseline: 201\.5 ms, the median of 20/,
  );
  assert.match(text, /client time less that baseline/);
  assert.match(text, /^### Load run: callers$/m);
  assert.match(
    text,
    /\| NFR-01 p95 interaction < 300 ms \| action listCallQueue \| 310\.1 ms \(p\(95\)\) \| 400 \| missed \|/,
  );
  assert.match(
    text,
    /\| Answers as expected \(at least 99 %\) \| all \| 99\.8 % \(rate\) \| 4000 \| met \|/,
  );
});

test('an interaction is held to its time net of the network baseline', () => {
  assert.equal(median([240, 200, 210, 900]), 225);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([]), 0);
  assert.equal(netOfBaseline(450, 200), 250);
  assert.equal(netOfBaseline(150, 200), 0);
  assert.equal(CLIENT_TIME.threshold, 'p(95)>=0');
});

test('a failed or timed-out import counts as over the limit', () => {
  assert.equal(importLimitMs(), 300_000);
  assert.equal(failedImportMs(12_000), 300_001);
  assert.equal(failedImportMs(600_000), 600_000);
});
