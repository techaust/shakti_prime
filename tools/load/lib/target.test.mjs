/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// `node --test tools/load/lib/*.test.mjs`: the address check every load script runs before its first request.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowedFollowUp,
  BLOCKED_HOSTNAMES,
  checkTarget,
  STAGING_ORIGIN,
  TargetRefused,
} from './target.js';

test('the staging site is a target, with or without its closing slash', () => {
  assert.deepEqual(checkTarget(STAGING_ORIGIN), { kind: 'staging', origin: STAGING_ORIGIN });
  assert.deepEqual(checkTarget(`${STAGING_ORIGIN}/`), { kind: 'staging', origin: STAGING_ORIGIN });
  assert.deepEqual(checkTarget(' HTTPS://Shakti-Prime-Staging.vercel.app '), {
    kind: 'staging',
    origin: STAGING_ORIGIN,
  });
});

test('a next start on this machine is a target, on a loopback address with its port', () => {
  for (const origin of ['http://localhost:3033', 'http://127.0.0.1:3000', 'http://[::1]:4000']) {
    assert.deepEqual(checkTarget(origin), { kind: 'local', origin });
  }
});

test('production is refused, however it is written', () => {
  for (const address of [
    'https://shaktiprime.com',
    'https://www.shaktiprime.com',
    'https://SHAKTIPRIME.COM/',
    'http://localhost:3000/?next=https://shaktiprime.com',
    'https://shakti-prime-staging.vercel.app.shaktiprime.com',
  ]) {
    assert.throws(() => checkTarget(address), TargetRefused, address);
  }
});

test('every other address is refused', () => {
  for (const address of [
    undefined,
    '',
    'https://shakti-prime-dev.vercel.app',
    'https://shakti-prime-staging.vercel.app.example.com',
    'https://shakti-prime.vercel.app',
    'http://shakti-prime-staging.vercel.app',
    'https://shakti-prime-staging.vercel.app:8443',
    'https://shakti-prime-staging.vercel.app/home',
    'https://user@shakti-prime-staging.vercel.app',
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

test('k6 is told to refuse production by name too', () => {
  assert.deepEqual(BLOCKED_HOSTNAMES, ['shaktiprime.com', '*.shaktiprime.com']);
});

test('a signed upload address is followed only to the target or staging’s own bucket', () => {
  const local = checkTarget('http://localhost:3033');
  const staging = checkTarget(STAGING_ORIGIN);
  const bucket = 'https://shakti-prime-staging-files.s3.ap-south-1.amazonaws.com/1/import/a.csv';
  assert.equal(allowedFollowUp(local, 'http://localhost:3033/api/v1/files/local/abc'), true);
  assert.equal(allowedFollowUp(local, bucket), false);
  assert.equal(allowedFollowUp(local, 'http://localhost:3034/api/v1/files/local/abc'), false);
  assert.equal(allowedFollowUp(staging, `${bucket}?X-Amz-Signature=1`), true);
  assert.equal(
    allowedFollowUp(staging, 'https://s3.ap-south-1.amazonaws.com/shakti-prime-staging-files/k'),
    true,
  );
  for (const other of [
    'https://shakti-prime-dev-files.s3.ap-south-1.amazonaws.com/k',
    'https://shakti-prime-production-files.s3.ap-south-1.amazonaws.com/k',
    'https://bucket.s3.ap-south-1.amazonaws.com/k',
    'https://s3.ap-south-1.amazonaws.com/shakti-prime-staging-files-x/k',
    'https://shakti-prime-staging-files.s3.ap-south-1.amazonaws.com.example.com/k',
    'http://shakti-prime-staging-files.s3.ap-south-1.amazonaws.com/k',
    'https://shaktiprime.com/api/v1/files/local/abc',
    undefined,
  ]) {
    assert.equal(allowedFollowUp(staging, other), false, String(other));
  }
});
