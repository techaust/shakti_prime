// `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: the seed runs no publisher.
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

test('no seed file runs a publisher or names a nudge', () => {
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
      assert.equal(text.includes(name) && file !== 'options.ts', false, `${file} names ${name}`);
    }
  }
});
