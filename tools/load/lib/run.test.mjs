/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// `run.js` itself, loaded as k6 loads it: that a run asks each of the checks `target.js` holds,
// before its first request, and carries k6's own two bans. Node has no k6, so the scripts are copied
// to a folder of their own beside a package `k6` that only writes down what is asked of it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SITE_ORIGIN } from './target.js';

const HOUR = 3_600_000;
const folder = mkdtempSync(join(tmpdir(), 'load-run-'));
after(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** k6's modules as `run.js` and its scenarios import them; STAND_IN_HOME is what `/home` answers. */
const K6 = {
  'index.js': `export const check = () => true;
export const sleep = () => undefined;
export function fail(why) { throw new Error(why); }`,
  'crypto.js': `export default { sha256: () => '' };`,
  'metrics.js': `export class Trend { add() {} }
export class Counter { add() {} }`,
  'http.js': `globalThis.asked = [];
function answer(method, address) {
  globalThis.asked.push(method + ' ' + address);
  const status = address.endsWith('/home') ? Number(process.env.STAND_IN_HOME ?? '200') : 200;
  return { status, body: '', headers: {}, timings: { duration: 1 }, json: () => 'ok' };
}
export default {
  CookieJar: class {},
  get: (address) => answer('GET', address),
  post: (address) => answer('POST', address),
  request: (method, address) => answer(method, address),
};`,
};

const here = fileURLToPath(new URL('../', import.meta.url));
for (const part of ['run.js', 'lib', 'scenarios']) {
  cpSync(join(here, part), join(folder, part), { recursive: true });
}
writeFileSync(join(folder, 'package.json'), '{ "type": "module" }');
const k6 = join(folder, 'node_modules', 'k6');
mkdirSync(k6, { recursive: true });
writeFileSync(
  join(k6, 'package.json'),
  JSON.stringify({ name: 'k6', type: 'module', exports: { '.': './index.js', './*': './*.js' } }),
);
for (const [name, source] of Object.entries(K6)) writeFileSync(join(k6, name), source);

const accounts = (change = {}) => ({
  origin: SITE_ORIGIN,
  projectRef: 'abcdefghijklmnopqrst',
  madeAt: new Date(Date.now() - HOUR).toISOString(),
  callers: [{ cookie: 'made-up-session' }],
  converters: [],
  importers: [],
  ...change,
});

/** Loads the run with this accounts file and does what `then` says; answers what it printed. */
function load(input, then, env = {}) {
  const code = `globalThis.__ENV = process.env;
globalThis.__VU = 0;
globalThis.__ITER = 0;
globalThis.open = () => process.env.STAND_IN_ACCOUNTS;
const run = await import('./run.js');
const out = await (async () => { ${then} })();
console.log('RESULT ' + JSON.stringify(out ?? null));`;
  const ran = spawnSync(process.execPath, ['--input-type=module', '--eval', code], {
    cwd: folder,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      LOAD_BASE_URL: SITE_ORIGIN,
      LOAD_ACCOUNTS_FILE: 'accounts.json',
      LOAD_SCENARIO: 'search',
      STAND_IN_ACCOUNTS: JSON.stringify(input),
      ...env,
    },
  });
  const line = ran.stdout.split('\n').find((text) => text.startsWith('RESULT '));
  return {
    status: ran.status,
    stderr: ran.stderr,
    result: line === undefined ? undefined : JSON.parse(line.slice('RESULT '.length)),
  };
}

test('a run follows no redirect and calls no other name under the domain', () => {
  const { result, stderr } = load(accounts(), 'return run.options;');
  assert.ok(result, stderr);
  assert.equal(result.maxRedirects, 0);
  assert.deepEqual(result.blockHostnames, [`*.${new URL(SITE_ORIGIN).hostname}`]);
});

test('a run refuses its accounts file as it loads: an old one, one of no project, another site’s', () => {
  for (const [change, why] of [
    [{ madeAt: new Date(Date.now() - 13 * HOUR).toISOString() }, /was not made in the last/],
    [{ projectRef: undefined }, /does not name the project/],
    [{ origin: 'http://localhost:3000' }, /The accounts file is for/],
  ]) {
    const { status, stderr } = load(accounts(change), 'return run.options;');
    assert.notEqual(status, 0);
    assert.match(stderr, why);
  }
});

test('a run stops at a first session the site does not know, with nothing else asked of it', () => {
  const setup = `try { run.setup(); } catch (error) { return { why: error.message, asked }; }`;
  const { result, stderr } = load(accounts(), setup, { STAND_IN_HOME: '307' });
  assert.ok(result, stderr);
  assert.match(result.why, /refused the first session \(status 307\): nothing was started/);
  assert.deepEqual(result.asked, [`GET ${SITE_ORIGIN}/api/v1/health`, `GET ${SITE_ORIGIN}/home`]);
});
