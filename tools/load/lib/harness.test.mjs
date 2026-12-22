/* eslint-disable no-restricted-syntax -- Node loads this ES module by its file name, so the import carries .js; Turbopack never builds tools/load. */
// `node --test tools/load/lib/*.test.mjs`: the harness is called working only when every call of
// every scenario was answered as expected, whatever the time each took.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXPECTED_CHECKS, harnessProblems, SCENARIO_ACTIONS } from './harness.js';

const scenarios = new URL('../scenarios/', import.meta.url);

test('the actions expected are the ones the scenarios name', () => {
  for (const file of readdirSync(scenarios)) {
    const source = readFileSync(new URL(file, scenarios), 'utf8');
    const lists = [...source.matchAll(/^const (?:[A-Z]+_)?ACTIONS = \[([^\]]*)\]/gm)];
    const named = lists.flatMap((list) => [...list[1].matchAll(/'(\w+)'/g)].map((m) => m[1]));
    assert.deepEqual(named, SCENARIO_ACTIONS[file.replace(/\.js$/, '')] ?? [], file);
  }
});

const passed = (name) => ({ name, passes: 3, fails: 0 });
const record = (checks) => ({ root_group: { checks, groups: [] }, metrics: {} });

test('a run whose every check passed works, its checks a list or by name', () => {
  const checks = EXPECTED_CHECKS.map(passed);
  assert.deepEqual(harnessProblems(record(checks)), []);
  assert.deepEqual(
    harnessProblems(record(Object.fromEntries(checks.map((c) => [c.name, c])))),
    [],
  );
});

test('slow answers do not stop it: a missed threshold is no problem of the harness', () => {
  const slow = {
    ...record(EXPECTED_CHECKS.map(passed)),
    metrics: {
      nfr01_p95_interaction_under_300ms: {
        values: { count: 9, 'p(95)': 9000 },
        thresholds: { 'p(95)<300': { ok: false } },
      },
    },
  };
  assert.deepEqual(harnessProblems(slow), []);
});

test('a call never made, never answered as expected, or failed once is named', () => {
  const checks = EXPECTED_CHECKS.filter((name) => !name.startsWith('logCall')).map((name) =>
    name.startsWith('createQuote')
      ? { name, passes: 0, fails: 2 }
      : name === 'upload stored'
        ? { name, passes: 2, fails: 1 }
        : passed(name),
  );
  assert.deepEqual(harnessProblems(record(checks)), [
    'never passed: logCall answered as expected',
    'never passed: createQuote answered as expected',
    'failed 2 of 2: createQuote answered as expected',
    'failed 1 of 3: upload stored',
  ]);
  assert.equal(harnessProblems({}).length, EXPECTED_CHECKS.length);
});
