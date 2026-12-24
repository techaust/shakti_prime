/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// `node --test tools/load/lib/*.test.mjs`: the address check every load script runs before its first request.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ACCOUNTS_HOURS,
  allowedFollowUp,
  BLOCKED_HOSTNAMES,
  checkAccounts,
  checkTarget,
  SITE_ORIGIN,
  TargetRefused,
} from './target.js';

test('the one hosted site is a target by its own address, with or without its closing slash', () => {
  assert.equal(SITE_ORIGIN, 'https://shaktiprime.com');
  for (const address of [SITE_ORIGIN, `${SITE_ORIGIN}/`, ' HTTPS://ShaktiPrime.com ']) {
    assert.deepEqual(checkTarget(address), { kind: 'hosted', origin: SITE_ORIGIN });
  }
});

test('the check needs no URL, which k6 does not have', () => {
  const kept = globalThis.URL;
  delete globalThis.URL;
  try {
    assert.equal(checkTarget(SITE_ORIGIN).kind, 'hosted');
    assert.equal(checkTarget('http://localhost:3033').kind, 'local');
    assert.throws(() => checkTarget('https://www.shaktiprime.com'), TargetRefused);
  } finally {
    globalThis.URL = kept;
  }
});

test('a server on this machine is a target, named with its port', () => {
  assert.deepEqual(checkTarget('http://localhost:3033'), {
    kind: 'local',
    origin: 'http://localhost:3033',
  });
  assert.equal(checkTarget('http://127.0.0.1:3000/').kind, 'local');
  assert.equal(checkTarget('http://[::1]:3000').kind, 'local');
});

test('every other address is refused: another name under the domain, the hosting’s own, any other site', () => {
  for (const address of [
    undefined,
    '',
    'https://www.shaktiprime.com',
    'https://preview.shaktiprime.com',
    'https://api.shaktiprime.com',
    'https://shaktiprime.com.',
    'https://shaktiprime.com.example.com',
    'https://notshaktiprime.com',
    'https://main.d1a2b3c4d5e6f7.amplifyapp.com',
    'https://D1A2B3C4D5E6F7.CloudFront.net/',
    'https://trial.example.net',
    'http://shaktiprime.com',
    'https://shaktiprime.com:8443',
    'https://shaktiprime.com/home',
    'https://user@shaktiprime.com',
    'https://203.0.113.9',
    'https://localhost:3000',
    'http://localhost',
    'http://localhost:0',
    'http://localhost:70000',
    'http://localhost.example.com:3000',
    'http://10.0.0.5:3000',
    'http://0.0.0.0:3000',
    'ftp://localhost:21',
    'localhost:3000',
  ]) {
    assert.throws(() => checkTarget(address), TargetRefused, String(address));
  }
});

test('k6 is told to refuse every other name under the domain too', () => {
  assert.deepEqual(BLOCKED_HOSTNAMES, ['*.shaktiprime.com']);
});

test('an accounts file is taken only for its own site, with the project whose mark was read, for 12 hours', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const hosted = checkTarget(SITE_ORIGIN);
  const madeAt = (hours) => new Date(now - hours * 3_600_000).toISOString();
  const good = { origin: SITE_ORIGIN, projectRef: 'a'.repeat(20), madeAt: madeAt(1) };
  checkAccounts(good, hosted, now);
  checkAccounts({ ...good, madeAt: madeAt(ACCOUNTS_HOURS) }, hosted, now);
  for (const [other, words] of [
    [null, /for undefined/],
    [{ ...good, origin: 'http://localhost:3033' }, /not https:\/\/shaktiprime\.com/],
    [{ ...good, projectRef: undefined }, /whose mark was read/],
    [{ ...good, projectRef: 'short' }, /whose mark was read/],
    [{ ...good, madeAt: madeAt(ACCOUNTS_HOURS + 0.1) }, /last 12 hours/],
    [{ ...good, madeAt: madeAt(-1) }, /last 12 hours/],
    [{ ...good, madeAt: undefined }, /last 12 hours/],
    [{ ...good, madeAt: 'yesterday' }, /last 12 hours/],
  ]) {
    assert.throws(() => checkAccounts(other, hosted, now), words);
  }
  // A run on this machine needs neither; the site's own check of a session still holds.
  const local = checkTarget('http://localhost:3033');
  checkAccounts({ origin: local.origin }, local, now);
  assert.throws(() => checkAccounts(good, local, now), TargetRefused);
});

test('a signed upload address is followed only to the target or its files bucket', () => {
  const local = checkTarget('http://localhost:3033');
  const hosted = checkTarget(SITE_ORIGIN);
  const bucket = 'https://shakti-prime-production-files.s3.ap-south-1.amazonaws.com/1/import/a.csv';
  assert.equal(allowedFollowUp(local, 'http://localhost:3033/api/v1/files/local/abc'), true);
  assert.equal(allowedFollowUp(local, bucket), false);
  assert.equal(allowedFollowUp(local, 'http://localhost:3034/api/v1/files/local/abc'), false);
  assert.equal(allowedFollowUp(hosted, `${bucket}?X-Amz-Signature=1`), true);
  assert.equal(
    allowedFollowUp(hosted, 'https://s3.ap-south-1.amazonaws.com/shakti-prime-production-files/k'),
    true,
  );
  for (const other of [
    'https://shakti-prime-production-backups.s3.ap-south-1.amazonaws.com/k',
    'https://bucket.s3.ap-south-1.amazonaws.com/k',
    'https://s3.ap-south-1.amazonaws.com/shakti-prime-production-files-x/k',
    'https://shakti-prime-production-files.s3.ap-south-1.amazonaws.com.example.com/k',
    'http://shakti-prime-production-files.s3.ap-south-1.amazonaws.com/k',
    'https://www.shaktiprime.com/api/v1/files/local/abc',
    undefined,
  ]) {
    assert.equal(allowedFollowUp(hosted, other), false, String(other));
  }
});
