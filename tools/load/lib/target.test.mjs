/* eslint-disable no-restricted-syntax -- k6 and Node load these ES modules by their file name, so the imports carry .js; Turbopack never builds tools/load, and no file here reaches a fenced module. */
// `node --test tools/load/lib/*.test.mjs`: the address check every load script runs before its first request.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allowedFollowUp,
  BLOCKED_HOSTNAMES,
  checkTarget,
  PREVIEW_ORIGIN,
  TargetRefused,
} from './target.js';

test('the preview site is a target, with or without its closing slash', () => {
  assert.equal(PREVIEW_ORIGIN, 'https://preview.shaktiprime.com');
  assert.deepEqual(checkTarget(PREVIEW_ORIGIN), { kind: 'staging', origin: PREVIEW_ORIGIN });
  assert.deepEqual(checkTarget(`${PREVIEW_ORIGIN}/`), { kind: 'staging', origin: PREVIEW_ORIGIN });
  assert.deepEqual(checkTarget(' HTTPS://Preview.ShaktiPrime.com '), {
    kind: 'staging',
    origin: PREVIEW_ORIGIN,
  });
});

test('the check needs no URL, which k6 does not have', () => {
  const kept = globalThis.URL;
  delete globalThis.URL;
  try {
    assert.equal(checkTarget(PREVIEW_ORIGIN).kind, 'staging');
    assert.equal(checkTarget('http://localhost:3033').kind, 'local');
    assert.throws(() => checkTarget('https://www.shaktiprime.com'), TargetRefused);
    assert.throws(() => checkTarget('https://a.preview.shaktiprime.com'), TargetRefused);
  } finally {
    globalThis.URL = kept;
  }
});

test('another hosted site the owner names is a target, by its https address alone', () => {
  for (const origin of ['https://trial.example.net', 'https://load.example.in']) {
    assert.deepEqual(checkTarget(origin), { kind: 'staging', origin });
  }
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
    'https://shaktiprime.com.',
    'https://api.shaktiprime.com',
    'https://preview.shaktiprime.com.shaktiprime.com',
    'http://localhost:3000/?next=https://shaktiprime.com',
    'https://shakti-prime.example.net.shaktiprime.com',
  ]) {
    assert.throws(() => checkTarget(address), /production site/, address);
  }
});

test('the hosting’s default addresses are refused, since production answers on them too', () => {
  for (const address of [
    'https://main.d1a2b3c4d5e6f7.amplifyapp.com',
    'https://production.d1a2b3c4d5e6f7.amplifyapp.com',
    'https://amplifyapp.com',
    'https://D1A2B3C4D5E6F7.CloudFront.net/',
    'https://d1a2b3c4d5e6f7.cloudfront.net.',
  ]) {
    assert.throws(() => checkTarget(address), /Amplify or CloudFront default address/, address);
  }
  // A name that only ends in the same letters is another site.
  assert.deepEqual(checkTarget('https://notamplifyapp.com'), {
    kind: 'staging',
    origin: 'https://notamplifyapp.com',
  });
});

test('every other address is refused', () => {
  for (const address of [
    undefined,
    '',
    'http://preview.shaktiprime.com',
    'https://preview.shaktiprime.com:8443',
    'https://preview.shaktiprime.com/home',
    'https://user@preview.shaktiprime.com',
    'https://trial.example.net/path',
    'https://203.0.113.9',
    'https://intranet',
    'https://localhost:3000',
    'http://localhost',
    'http://localhost:0',
    'http://localhost:70000',
    'http://localhost.example.com:3000',
    'https://localhost.example.com',
    'http://10.0.0.5:3000',
    'http://0.0.0.0:3000',
    'ftp://localhost:21',
    'localhost:3000',
  ]) {
    assert.throws(() => checkTarget(address), TargetRefused, String(address));
  }
});

test('k6 is told to refuse production by name too', () => {
  assert.deepEqual(BLOCKED_HOSTNAMES, ['shaktiprime.com', 'www.shaktiprime.com']);
});

test('a signed upload address is followed only to the target or the preview bucket', () => {
  const local = checkTarget('http://localhost:3033');
  const preview = checkTarget(PREVIEW_ORIGIN);
  const bucket = 'https://shakti-prime-preview-files.s3.ap-south-1.amazonaws.com/1/import/a.csv';
  assert.equal(allowedFollowUp(local, 'http://localhost:3033/api/v1/files/local/abc'), true);
  assert.equal(allowedFollowUp(local, bucket), false);
  assert.equal(allowedFollowUp(local, 'http://localhost:3034/api/v1/files/local/abc'), false);
  assert.equal(allowedFollowUp(preview, `${bucket}?X-Amz-Signature=1`), true);
  assert.equal(
    allowedFollowUp(preview, 'https://s3.ap-south-1.amazonaws.com/shakti-prime-preview-files/k'),
    true,
  );
  for (const other of [
    'https://shakti-prime-production-files.s3.ap-south-1.amazonaws.com/k',
    'https://s3.ap-south-1.amazonaws.com/shakti-prime-production-files/k',
    'https://bucket.s3.ap-south-1.amazonaws.com/k',
    'https://s3.ap-south-1.amazonaws.com/shakti-prime-preview-files-x/k',
    'https://shakti-prime-preview-files.s3.ap-south-1.amazonaws.com.example.com/k',
    'http://shakti-prime-preview-files.s3.ap-south-1.amazonaws.com/k',
    'https://shaktiprime.com/api/v1/files/local/abc',
    undefined,
  ]) {
    assert.equal(allowedFollowUp(preview, other), false, String(other));
  }
});
