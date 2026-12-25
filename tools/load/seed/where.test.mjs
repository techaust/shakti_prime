/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// Where the load data may go (`where.ts`), with the database's own answer given by the test.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { register } from 'tsx/esm/api';
import { FILES_BUCKET, SITE_ORIGIN } from '../lib/target.js';

// The rule is the demo data loader's, in TypeScript with its imports written as the app's are.
register();
const { refusedTarget, whereTheLoadGoes } = await import('./where.ts');

const REF = 'abcdefghijklmnopqrst';
const pooler = (role) =>
  `postgresql://${role}.${REF}:pw@aws-1-ap-south-1.pooler.supabase.com:6543/postgres`;
const HOSTED = {
  DATABASE_URL: pooler('app_user'),
  DATABASE_URL_AUTH: pooler('auth_service'),
  BETTER_AUTH_URL: SITE_ORIGIN,
  FILES_BUCKET,
};
const LOCAL = {
  DATABASE_URL: 'postgres://app_user:pw@127.0.0.1:54322/postgres',
  DATABASE_URL_AUTH: 'postgres://auth_service:pw@127.0.0.1:54322/postgres',
  BETTER_AUTH_URL: 'http://localhost:3000',
};

/** The database's two answers, and which questions it was asked. */
function database(answers = {}) {
  const asked = [];
  const say = (question) => () => {
    asked.push(question);
    return answers[question] ?? Promise.resolve();
  };
  return { asked, ask: { madeUpOnly: say('mark'), notLive: say('live') } };
}
const say = () => undefined;

test('a hosted database is asked for its mark each time, and one here whether the group works in it', async () => {
  const hosted = database();
  const there = await whereTheLoadGoes(HOSTED, REF, say, hosted.ask);
  assert.deepEqual(there, { target: { kind: 'hosted', projectRef: REF }, origin: SITE_ORIGIN });
  assert.deepEqual(hosted.asked, ['mark']);
  const local = database();
  const here = await whereTheLoadGoes(LOCAL, undefined, say, local.ask);
  assert.deepEqual(here, { target: { kind: 'local' }, origin: 'http://localhost:3000' });
  assert.deepEqual(local.asked, ['live']);
});

test('no load data goes where the database does not take it', async () => {
  for (const [env, question] of [
    [HOSTED, 'mark'],
    [LOCAL, 'live'],
  ]) {
    const no = database({ [question]: Promise.reject(new Error('the database says no')) });
    await assert.rejects(whereTheLoadGoes(env, REF, say, no.ask), /the database says no/);
  }
});

test('the list goes to the site’s own bucket and to no other', async () => {
  for (const bucket of [undefined, '', 'shakti-prime-production-backups', `${FILES_BUCKET}-x`]) {
    const refusal = await whereTheLoadGoes(
      { ...HOSTED, FILES_BUCKET: bucket },
      REF,
      say,
      database().ask,
    ).catch((error) => error);
    assert.equal(refusedTarget(refusal), true);
    assert.match(refusal.message, /FILES_BUCKET must be the site's bucket/);
  }
});
