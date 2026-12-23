/* eslint-disable no-restricted-syntax -- Node loads this ES module by its file name, so the import carries .js; Turbopack never builds tools/load. */
// `node --test tools/load/lib/*.test.mjs`: the harness is called working only when every call of
// every scenario was answered as expected at least once, and no more than one answer in a hundred
// was not, whatever the time each took.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { EXPECTED_CHECKS, harnessVerdict, SCENARIO_ACTIONS } from './harness.js';

const scenarios = new URL('../scenarios/', import.meta.url);

test('the actions expected are the ones the scenarios name', () => {
  for (const file of readdirSync(scenarios)) {
    const source = readFileSync(new URL(file, scenarios), 'utf8');
    const lists = [...source.matchAll(/^const (?:[A-Z]+_)?ACTIONS = \[([^\]]*)\]/gm)];
    const named = lists.flatMap((list) => [...list[1].matchAll(/'(\w+)'/g)].map((m) => m[1]));
    assert.deepEqual(named, SCENARIO_ACTIONS[file.replace(/\.js$/, '')] ?? [], file);
  }
});

const works = { problems: [], warnings: [] };
const passed = (name) => ({ name, passes: 3, fails: 0 });
const record = (checks) => ({ root_group: { checks, groups: [] }, metrics: {} });
/** A run of 200 answers or more: every check passed three times, and one of them for the rest. */
const longRun = (changed = {}) =>
  record(
    EXPECTED_CHECKS.map((name) => ({
      ...(name.startsWith('searchPalette') ? { name, passes: 160, fails: 0 } : passed(name)),
      ...changed[name],
    })),
  );

test('a run whose every check passed works, its checks a list or by name', () => {
  const checks = EXPECTED_CHECKS.map(passed);
  assert.deepEqual(harnessVerdict(record(checks)), works);
  assert.deepEqual(
    harnessVerdict(record(Object.fromEntries(checks.map((c) => [c.name, c])))),
    works,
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
  assert.deepEqual(harnessVerdict(slow), works);
});

test('one dropped connection in a run is a warning', () => {
  assert.deepEqual(harnessVerdict(longRun({ 'upload stored': { passes: 1, fails: 1 } })), {
    problems: [],
    warnings: ['failed 1 of 2: upload stored'],
  });
});

test('one answer in a hundred is let pass, and one more is not', () => {
  const run = (fails) =>
    record([
      ...EXPECTED_CHECKS.map((name) => ({ name, passes: 1, fails: 0 })),
      { name: 'the rest', passes: 200 - EXPECTED_CHECKS.length - fails, fails },
    ]);
  assert.deepEqual(harnessVerdict(run(2)), {
    problems: [],
    warnings: ['failed 2 of 180: the rest'],
  });
  assert.deepEqual(harnessVerdict(run(3)), {
    problems: [
      '3 of 200 answers were not as expected, more than one in a hundred',
      'failed 3 of 180: the rest',
    ],
    warnings: [],
  });
});

test('a call never made, or never answered as expected, is named however long the run', () => {
  const run = longRun({
    'logCall answered as expected': { passes: 0 },
    'createQuote answered as expected': { passes: 0, fails: 1 },
  });
  assert.deepEqual(harnessVerdict(run), {
    problems: [
      'never passed: logCall answered as expected',
      'never passed: createQuote answered as expected',
    ],
    warnings: ['failed 1 of 1: createQuote answered as expected'],
  });
  assert.equal(harnessVerdict({}).problems.length, EXPECTED_CHECKS.length);
});

test('the script passes a tolerated answer with a warning, and fails on a problem or no record', () => {
  const dir = mkdtempSync(join(tmpdir(), 'load-harness-'));
  const script = fileURLToPath(new URL('../check-harness.mjs', import.meta.url));
  const run = () => {
    const env = { ...process.env, GITHUB_ACTIONS: 'true' };
    return spawnSync(process.execPath, [script, dir], { encoding: 'utf8', env });
  };
  const write = (data) => {
    writeFileSync(join(dir, 'run.json'), JSON.stringify(data));
  };
  try {
    assert.equal(run().status, 1);
    write(longRun({ 'upload stored': { passes: 1, fails: 1 } }));
    const tolerated = run();
    assert.equal(tolerated.status, 0);
    assert.match(tolerated.stdout, /^::warning::failed 1 of 2: upload stored$/m);
    write(longRun({ 'upload stored': { passes: 0, fails: 1 } }));
    const broken = run();
    assert.equal(broken.status, 1);
    assert.match(broken.stderr, /never passed: upload stored/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
