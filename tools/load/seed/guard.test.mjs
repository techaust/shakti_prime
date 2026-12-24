// `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: Triage comes back on whatever
// ends the volume, and on the hosted site only once the queue is quiet or the time limit has passed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  leftToDeliver,
  STOP_SIGNALS,
  StopRequested,
  stopSignal,
  waitForDelivery,
  withTriagePaused,
} from './guard.ts';

function recorder(write) {
  const steps = [];
  const failures = [];
  return {
    steps,
    failures,
    run: {
      pause: () => Promise.resolve(void steps.push('pause')),
      write: async () => {
        steps.push('write');
        await write();
      },
      resume: () => Promise.resolve(void steps.push('resume')),
      resumeFailed: (error) => failures.push(error),
    },
  };
}

test('Triage is switched on again after the writes succeed', async () => {
  const r = recorder(() => Promise.resolve());
  await withTriagePaused(r.run);
  assert.deepEqual(r.steps, ['pause', 'write', 'resume']);
});

test('Triage is switched on again when the writes fail, and the failure is not lost', async () => {
  const lost = new Error('connection dropped');
  const r = recorder(() => Promise.reject(lost));
  await assert.rejects(withTriagePaused(r.run), (error) => error === lost);
  assert.deepEqual(r.steps, ['pause', 'write', 'resume']);
});

test('a stop asked for between writes ends them, and Triage is switched on again', async () => {
  const stop = stopSignal();
  let written = 0;
  const r = recorder(async () => {
    for (let i = 0; i < 10; i++) {
      stop.check();
      written += 1;
      if (i === 2) stop.requested = true;
      await Promise.resolve();
    }
  });
  await assert.rejects(withTriagePaused(r.run), StopRequested);
  assert.equal(written, 3);
  assert.deepEqual(r.steps, ['pause', 'write', 'resume']);
});

test('any stop signal asks for the stop, a closed terminal’s among them', () => {
  assert.deepEqual([...STOP_SIGNALS], ['SIGINT', 'SIGTERM', 'SIGHUP']);
  for (const signal of STOP_SIGNALS) {
    const stop = stopSignal();
    assert.equal(stop.signalled(signal), 'stopping');
    assert.equal(stop.requested, true);
    assert.throws(() => stop.check(), StopRequested);
  }
});

test('only a second Ctrl-C ends the run at once', () => {
  const answers = (...signals) => {
    const stop = stopSignal();
    return signals.map((signal) => stop.signalled(signal));
  };
  assert.deepEqual(answers('SIGINT', 'SIGINT'), ['stopping', 'at_once']);
  // What a closed terminal can send for the one event, after a Ctrl-C too.
  assert.deepEqual(answers('SIGHUP', 'SIGHUP', 'SIGTERM', 'SIGTERM'), [
    'stopping',
    ...Array(3).fill('already_stopping'),
  ]);
  assert.deepEqual(answers('SIGINT', 'SIGHUP', 'SIGTERM', 'SIGINT'), [
    'stopping',
    'already_stopping',
    'already_stopping',
    'at_once',
  ]);
  assert.deepEqual(answers('SIGTERM', 'SIGINT', 'SIGINT'), [
    'stopping',
    'already_stopping',
    'at_once',
  ]);
});

test('the resume is told whether Triage was switched off everywhere', async () => {
  const told = [];
  const run = (over) => ({
    pause: () => Promise.resolve(),
    write: () => Promise.resolve(),
    resume: (paused) => Promise.resolve(void told.push(paused)),
    resumeFailed: () => undefined,
    ...over,
  });
  await withTriagePaused(run({}));
  const fails = () => Promise.reject(new Error('refused'));
  await assert.rejects(withTriagePaused(run({ write: fails })), /refused/);
  await assert.rejects(withTriagePaused(run({ pause: fails })), /refused/);
  assert.deepEqual(told, [true, true, false]);
});

test('what is left to deliver names Triage only when a new lead waits', () => {
  const leads = leftToDeliver({ events: 310, newLeads: 304 });
  assert.match(leads, /^310 events still wait/);
  assert.match(
    leads,
    /304 of them are new leads: .* may reach it and use its daily spending limit/,
  );
  assert.match(leads, /Run volume --leads 0 --import-rows 0/);
  const others = leftToDeliver({ events: 6, newLeads: 0 });
  assert.match(others, /^6 events still wait/);
  assert.doesNotMatch(others, /new leads|spending limit/);
});

test('a pause that fails part-way is still resumed', async () => {
  const steps = [];
  await assert.rejects(
    withTriagePaused({
      pause: () => Promise.reject(new Error('second company refused')),
      write: () => Promise.resolve(void steps.push('write')),
      resume: () => Promise.resolve(void steps.push('resume')),
      resumeFailed: () => undefined,
    }),
    /second company/,
  );
  assert.deepEqual(steps, ['resume']);
});

test('a resume that fails is reported, and thrown when the writes succeeded', async () => {
  const failures = [];
  const broken = new Error('database gone');
  const run = (write) => ({
    pause: () => Promise.resolve(),
    write,
    resume: () => Promise.reject(broken),
    resumeFailed: (error) => failures.push(error),
  });
  await assert.rejects(withTriagePaused(run(() => Promise.resolve())), (e) => e === broken);
  const first = new Error('writes failed first');
  await assert.rejects(withTriagePaused(run(() => Promise.reject(first))), (e) => e === first);
  assert.deepEqual(failures, [broken, broken]);
});

/** A clock that moves only when the wait sleeps. */
function clock() {
  let t = 0;
  return { now: () => t, sleep: (ms) => Promise.resolve(void (t += ms)) };
}

test('the wait ends once nothing has waited for the settle time', async () => {
  const c = clock();
  const counts = [30, 5, 0, 0, 0, 0];
  const seen = [];
  const answer = await waitForDelivery({
    waiting: () => Promise.resolve(counts.shift() ?? 0),
    settleMs: 3_000,
    limitMs: 60_000,
    pollMs: 1_000,
    log: (n) => seen.push(n),
    ...c,
  });
  assert.equal(answer, 'delivered');
  assert.deepEqual(seen, [30, 5]);
  assert.equal(c.now(), 5_000);
});

test('an event appearing again restarts the settle time', async () => {
  const c = clock();
  const counts = [0, 0, 2, 0, 0, 0];
  const answer = await waitForDelivery({
    waiting: () => Promise.resolve(counts.shift() ?? 0),
    settleMs: 2_000,
    limitMs: 60_000,
    pollMs: 1_000,
    ...c,
  });
  assert.equal(answer, 'delivered');
  assert.equal(c.now(), 5_000);
});

test('a stop asked for ends a wait that was given it, and only that one', async () => {
  const wait = (extra) => {
    const c = clock();
    const stop = stopSignal();
    const waiting = () => {
      if (c.now() >= 3_000) stop.requested = true;
      return Promise.resolve(c.now() >= 6_000 ? 0 : 7);
    };
    const run = { waiting, settleMs: 0, limitMs: 60_000, pollMs: 1_000, ...c, ...extra(stop) };
    return waitForDelivery(run).then((answer) => [answer, c.now()]);
  };
  assert.deepEqual(await wait((stop) => ({ stop })), ['stopped', 3_000]);
  assert.deepEqual(await wait(() => ({})), ['delivered', 6_000]);
});

test('the wait gives up at its limit, so Triage is switched on anyway', async () => {
  const c = clock();
  const answer = await waitForDelivery({
    waiting: () => Promise.resolve(7),
    settleMs: 1_000,
    limitMs: 10_000,
    pollMs: 1_000,
    ...c,
  });
  assert.equal(answer, 'timed_out');
  assert.equal(c.now(), 10_000);
});
