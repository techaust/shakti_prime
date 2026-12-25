import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { awsAnswer, bucketFiles, folderFiles } from './files-store';
import { pgRestore } from './pg-tools';

// The files bucket through a stand-in for the AWS command line; no request is made.

const saying = (answer: string) => bucketFiles(() => Promise.resolve(answer));

describe('bucketFiles', () => {
  it('counts every version, an earlier one of a deleted file among them, and asks only to read', async () => {
    const calls: string[][] = [];
    const store = bucketFiles((args) => {
      calls.push(args);
      return Promise.resolve(
        JSON.stringify({ Versions: [{ Key: 'a' }, { Key: 'a' }], DeleteMarkers: [{ Key: 'a' }] }),
      );
    });
    expect(await store.left()).toEqual({ files: 2, more: false });
    expect(store.empty).toContain('Empty the bucket shakti-prime-production-files');
    expect(folderFiles('/tmp/a-rehearsal').empty).not.toMatch(/bucket|S3/);
    expect(calls[0]?.slice(0, 4)).toEqual([
      's3api',
      'list-object-versions',
      '--bucket',
      'shakti-prime-production-files',
    ]);
  });

  it('is empty only when AWS answers without a version, and says when there are more', async () => {
    expect(await saying('').left()).toEqual({ files: 0, more: false });
    expect(await saying('{"RequestCharged": null}').left()).toEqual({ files: 0, more: false });
    expect(await saying('{"Versions": [{}], "NextToken": "made-up"}').left()).toEqual({
      files: 1,
      more: true,
    });
  });

  it('refuses when the answer is a failure or cannot be read, and never takes it for none', async () => {
    const failing = bucketFiles(() => Promise.reject(new Error('AccessDenied')));
    for (const store of [failing, saying('not json'), saying('null'), saying('{"Versions": 3}')]) {
      await expect(store.left()).rejects.toMatchObject({ code: 'files-unreadable' });
    }
  });
});

describe('the programs a run starts', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'clean-start-programs-'));
    for (const name of ['aws', 'pg_restore']) {
      writeFileSync(
        join(folder, name),
        `#!/bin/bash\nexport -p > "${folder}/$(basename "$0").env"\necho 'pg_restore (PostgreSQL) 17.6'\n`,
      );
      chmodSync(join(folder, name), 0o755);
    }
    vi.stubEnv('PATH', `${folder}:${process.env.PATH ?? ''}`);
    vi.stubEnv('DATABASE_URL_MIGRATOR', 'made-up-address');
    vi.stubEnv('database_ca_cert', 'made-up-certificate');
    vi.stubEnv('AWS_PROFILE', 'made-up-profile');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(folder, { recursive: true, force: true });
  });
  const given = (name: string) => readFileSync(join(folder, `${name}.env`), 'utf8');

  it("the AWS command line gets the person's sign-in and never the database's address", async () => {
    await awsAnswer(['s3api']);
    expect(given('aws')).toContain('made-up-profile');
    expect(given('aws')).not.toMatch(/DATABASE_|made-up-(address|certificate)/i);
  });

  it('pg_restore gets the PATH, UTC and nothing else of this window', async () => {
    const read = await pgRestore(process.env);
    const data = async () => {
      for await (const chunk of read.data('a')) expect(chunk).toBeDefined();
    };
    for (const start of [() => read.list('a'), data]) {
      rmSync(join(folder, 'pg_restore.env'), { force: true });
      await start();
      expect(given('pg_restore')).toContain('TZ="UTC0"');
      expect(given('pg_restore')).not.toMatch(/DATABASE_|AWS_|made-up-/i);
    }
  });
});
