// `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: the seed runs no publisher, but
// for the one that delivers the volume's events on this machine (`drain.ts`).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { commitInBatches, LOAD_CLIENT, SEED_OPTIONS } from './options.ts';

const here = dirname(fileURLToPath(import.meta.url));

test('the seed’s options carry the audit client and no outbox nudge', () => {
  assert.deepEqual(SEED_OPTIONS, { client: LOAD_CLIENT });
  assert.equal('onCommitted' in SEED_OPTIONS, false);
});

test('the import is committed batch by batch with those options, to the end', async () => {
  const seen = [];
  const states = ['committing', 'committing', 'committed'];
  const job = await commitInBatches((options) => {
    seen.push(options);
    return Promise.resolve({ state: states[seen.length - 1] ?? 'committed' });
  });
  assert.equal(job.state, 'committed');
  assert.equal(seen.length, 3);
  for (const options of seen) assert.equal(options, SEED_OPTIONS);
  await assert.rejects(
    commitInBatches(() => Promise.resolve({ state: 'committing' }), 2),
    /still committing/,
  );
});

test('no seed file but the local drain runs a publisher or names a nudge', () => {
  const files = readdirSync(here).filter((f) => f.endsWith('.ts'));
  assert.ok(files.includes('volume.ts'));
  for (const file of files) {
    const text = readFileSync(join(here, file), 'utf8');
    for (const name of [
      'onCommitted',
      'nudgeOutbox',
      'publishOutbox',
      'runImportCommit',
      'scheduleImportCommit',
      'workers/outbox',
      'workers/imports',
    ]) {
      if (file === 'options.ts') continue;
      if (file === 'drain.ts' && ['publishOutbox', 'workers/outbox'].includes(name)) continue;
      assert.equal(text.includes(name), false, `${file} names ${name}`);
    }
  }
});

test('the drain is for this machine only, and never hands an event to QStash', () => {
  const drain = readFileSync(join(here, 'drain.ts'), 'utf8');
  // Refused before the first read or run, and each run named its own publisher: `publishOutbox`
  // left to choose takes QStash where the environment names it.
  const refusal = drain.indexOf("if (deps.kind !== 'local') throw");
  assert.ok(refusal > 0 && refusal < drain.indexOf('await '.concat('eventsWaiting(')));
  assert.equal(drain.split('publishOutbox({').length - 1, 1);
  assert.match(drain, /publishOutbox\(\{\s*publisher: inProcessEventPublisher\(/);
  const calls = readFileSync(join(here, 'load-data.ts'), 'utf8');
  assert.equal(calls.split('drainLocalOutbox(').length - 1, 1);
  assert.match(
    calls,
    /if \(kind === 'local' && !paused\) \{[^{}]*\} else if \(kind === 'local'\) \{\s*try \{\s*const answer = await drainLocalOutbox\(/,
  );
  // A stop reaches the end of the run, and every signal of the list has the handler.
  assert.match(calls, /if \(answer === 'stopped'\) exitCode = 130;/);
  assert.match(calls, /for \(const signal of STOP_SIGNALS\) process\.on\(signal, onSignal\);/);
  assert.match(
    calls,
    /for \(const output of \[process\.stdout, process\.stderr\]\) \{\s*output\.on\('error', \(\) => \{\s*onSignal\('SIGHUP'\);/,
  );
});
