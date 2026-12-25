import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  it('downloads the copy that is kept, and leaves no file behind', async () => {
    const calls: string[][] = [];
    const store = bucketCopies((args) => {
      calls.push(args);
      writeFileSync(args.at(-1) ?? '', 'bytes');
      return Promise.resolve();
    }, temporary);
    const found = await store.open(copy);
    if (found.state !== 'open') throw new Error('not open');
    expect(calls[0]?.slice(0, 6)).toEqual([
      's3api',
      'get-object',
      '--bucket',
      'shakti-prime-production-backups',
      '--key',
      // The one kept for 30 days, not the one that goes after a day.
      'clean-start/production/20261224T062305Z-41.dump',
    ]);
    found.done();
    expect(readdirSync(temporary)).toEqual([]);
  });

  it('takes the one that goes after a day only where it is asked for, by its version', async () => {
    const calls: string[] = [];
    const store = bucketCopies((args) => {
      calls.push(args.join(' '));
      if (args.includes('--version-id')) return Promise.resolve();
      return Promise.reject(Object.assign(new Error('exit 254'), { stderr: '(NoSuchKey)' }));
    }, temporary);
    expect(await store.open(copy)).toEqual({ state: 'missing' });
    expect(calls).toHaveLength(1);
    const found = await store.open(copy, true);
    expect(found.state).toBe('open');
    expect(calls[2]).toContain(`--key ${copy.key} --version-id ${copy.version} `);
    if (found.state === 'open') found.done();
    expect(readdirSync(temporary)).toEqual([]);
  });

  it('leaves no copy behind when it is stopped, and clears one that an earlier run left', async () => {
    mkdirSync(join(temporary, 'shakti-copy-earlier'));
    writeFileSync(join(temporary, 'shakti-copy-earlier', 'copy.dump'), 'a whole database');
    const store = join(dirname(fileURLToPath(import.meta.url)), 'copy-store.ts');
    const script = `import { writeFileSync, readdirSync } from 'node:fs';
      import { bucketCopies } from ${JSON.stringify(store)};
      const temporary = ${JSON.stringify(temporary)};
      void bucketCopies((args) => {
        writeFileSync(args.at(-1), 'a whole database');
        process.stdout.write(readdirSync(temporary).join());
        setInterval(() => undefined, 1000);
        return new Promise(() => undefined);
      }, temporary).open(${JSON.stringify(copy)});`;
    const run = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const there = await new Promise<string>((done) => {
      run.stdout.once('data', (chunk: Buffer) => {
        done(chunk.toString());
      });
    });
    // Its own folder alone: the earlier one is gone already.
    expect(there).toMatch(/^shakti-copy-\w{6}$/);
    run.kill('SIGINT');
    await new Promise((done) => run.once('close', done));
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
      ['[Errno 28] No space left on device', 'full'],
    ] as const) {
      expect(await failing(stderr).open(copy)).toEqual({ state });
    }
    expect(readdirSync(temporary)).toEqual([]);
  });
});
