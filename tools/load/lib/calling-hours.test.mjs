/* eslint-disable no-restricted-syntax -- Node loads this ES module by its file name, so the import carries .js; Turbopack never builds tools/load. */
// `node --test tools/load/lib/*.test.mjs`: a local run's callers work inside the calling hours at
// any hour, and no hosted run's clock is ever moved.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insideCallingHours, toCallingHours } from './calling-hours.js';

test('from any moment the shift leads to 11 AM in India, forward and within a day', () => {
  for (let minute = 0; minute < 24 * 60; minute += 7) {
    const now = Date.UTC(2026, 11, 22, 0, minute, 13);
    const shift = toCallingHours(now);
    assert.ok(shift >= 0 && shift < 86_400_000);
    assert.equal(new Date(now + shift).toISOString().slice(11), '05:30:00.000Z');
  }
});

const input = {
  kind: 'local',
  origin: 'http://localhost:3000',
  callers: [{ cookie: 'session=a; other=b', entityId: 1 }],
  converters: [{ cookie: 'session=c', entityId: 1 }],
};

test('only the callers’ clocks move, and a second time replaces the first', () => {
  const now = Date.UTC(2026, 11, 22, 4, 30);
  const once = insideCallingHours(input, now);
  assert.equal(once.callers[0].cookie, 'session=a; other=b; bos-test-clock=3600000');
  assert.deepEqual(once.converters, input.converters);
  assert.equal(
    insideCallingHours(once, now + 60_000).callers[0].cookie,
    'session=a; other=b; bos-test-clock=3540000',
  );
});

test('a hosted run’s file is refused', () => {
  assert.throws(() => insideCallingHours({ ...input, kind: 'staging' }, 0), /on this machine/);
});
