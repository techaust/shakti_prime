import { describe, expect, it } from 'vitest';
import { bucketFiles, folderFiles } from './files-store';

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
