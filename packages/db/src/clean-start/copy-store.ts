import { execFile } from 'node:child_process';
import { mkdtempSync, rmdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { NamedCopy } from './copy';

/** What the store says of a copy: a file to read, not there, or there and not to be opened. */
export type FoundCopy =
  { state: 'open'; file: string; done: () => void } | { state: 'missing' } | { state: 'shut' };

export interface CopyStore {
  open(copy: NamedCopy): Promise<FoundCopy>;
}

/** The backup's bucket and region (infra/aws/backups.yaml). */
const BUCKET = 'shakti-prime-production-backups';
const REGION = 'ap-south-1';

type RunAws = (args: string[]) => Promise<unknown>;
/** The person's own AWS sign-in; the database's address and password are kept from it. */
const awsCommandLine: RunAws = (args) =>
  promisify(execFile)('aws', args, {
    env: Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('DATABASE_')),
    ),
  });

/**
 * The backup bucket, read with the AWS command line as the person is signed in to it. The copy is
 * downloaded into a folder only this person reads, and removed once it was checked. Only AWS's
 * plain word that there is no such copy means missing; any other failure means it does not open.
 */
export function bucketCopies(aws: RunAws = awsCommandLine, temporary = tmpdir()): CopyStore {
  return {
    async open(copy) {
      const folder = mkdtempSync(join(temporary, 'copy-'));
      const file = join(folder, 'copy.dump');
      const done = () => {
        rmSync(file, { force: true });
        rmdirSync(folder);
      };
      try {
        await aws([
          's3api',
          'get-object',
          '--bucket',
          BUCKET,
          '--key',
          copy.key,
          '--version-id',
          copy.version,
          '--region',
          REGION,
          file,
        ]);
        return { state: 'open', file, done };
      } catch (error) {
        done();
        const { stderr } = error as { stderr?: unknown };
        const none = typeof stderr === 'string' && /\((NoSuchKey|NoSuchVersion)\)/.test(stderr);
        return { state: none ? 'missing' : 'shut' };
      }
    },
  };
}

/** Copies in a folder of this computer, laid out as the bucket is, for a local run. */
export function folderCopies(folder: string): CopyStore {
  return {
    open(copy) {
      const file = join(folder, copy.key);
      try {
        const found = statSync(file);
        return Promise.resolve(
          found.isFile() ? { state: 'open', file, done: () => undefined } : { state: 'shut' },
        );
      } catch (error) {
        const { code } = error as { code?: unknown };
        return Promise.resolve({ state: code === 'ENOENT' ? 'missing' : 'shut' });
      }
    },
  };
}
