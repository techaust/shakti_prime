// `run.js` itself, loaded as k6 loads it (`k6-stand-in.mjs`): that a run asks each of the checks
// `target.js` holds, before its first request, and carries k6's own two bans.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SITE_ORIGIN } from './target.js';

const here = fileURLToPath(new URL('./', import.meta.url));
const HOUR = 3_600_000;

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
  const code = `const run = await import('../run.js');
const out = await (async () => { ${then} })();
console.log('RESULT ' + JSON.stringify(out ?? null));`;
  const ran = spawnSync(
    process.execPath,
    ['--import', './k6-stand-in.mjs', '--input-type=module', '--eval', code],
    {
      cwd: here,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        LOAD_BASE_URL: SITE_ORIGIN,
        LOAD_ACCOUNTS_FILE: 'accounts.json',
        LOAD_SCENARIO: 'search',
        STAND_IN_ACCOUNTS: JSON.stringify(input),
        ...env,
      },
    },
  );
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
