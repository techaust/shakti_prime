import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bucketCopies } from './copy-store';

// The backup bucket's copies through a stand-in for the AWS command line; no request is made.

const copy = {
  key: 'backups/production/2026/12/24/20261224T062305Z-41.dump',
  version: 'made-up.Version_1',
  sha256: '0'.repeat(64),
  keptAt: new Date('2026-12-24T06:23:05Z'),
};
let temporary: string;
beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), 'clean-start-store-'));
});
afterEach(() => {
  rmSync(temporary, { recursive: true, force: true });
});

const failing = (stderr: string) =>
  bucketCopies(() => Promise.reject(Object.assign(new Error('exit 254'), { stderr })), temporary);

describe('bucketCopies', () => {
  it('downloads the version named, and leaves no file behind', async () => {
    const calls: string[][] = [];
    const store = bucketCopies((args) => {
      calls.push(args);
      writeFileSync(args.at(-1) ?? '', 'bytes');
      return Promise.resolve();
    }, temporary);
    const found = await store.open(copy);
    if (found.state !== 'open') throw new Error('not open');
    expect(calls[0]?.slice(0, 8)).toEqual([
      's3api',
      'get-object',
      '--bucket',
      'shakti-prime-production-backups',
      '--key',
      copy.key,
      '--version-id',
      copy.version,
    ]);
    found.done();
    expect(readdirSync(temporary)).toEqual([]);
  });

  it('tells a copy that is not there from one that does not open, and takes any other word as shut', async () => {
    for (const [stderr, state] of [
      ['An error occurred (NoSuchKey) when calling the GetObject operation', 'missing'],
      ['An error occurred (NoSuchVersion) when calling the GetObject operation', 'missing'],
      ['An error occurred (AccessDenied) when calling the GetObject operation', 'shut'],
      ['An error occurred (KMS.DisabledException) when calling the GetObject operation', 'shut'],
      ['Unable to locate credentials', 'shut'],
      ['', 'shut'],
    ] as const) {
      expect(await failing(stderr).open(copy)).toEqual({ state });
    }
    expect(readdirSync(temporary)).toEqual([]);
  });
});
