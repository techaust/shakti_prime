import { mkdtempSync, readdirSync, rmdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keptKey, type NamedCopy } from './copy';
import { awsAnswer } from './files-store';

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

const PREFIX = 'shakti-copy-';
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** Takes away the file of a run that was cut off before it could: one file in a folder of its own. */
function clearEarlier(temporary: string): void {
  for (const name of readdirSync(temporary).filter((each) => each.startsWith(PREFIX))) {
    try {
      rmSync(join(temporary, name, 'copy.dump'), { force: true });
      rmdirSync(join(temporary, name));
    } catch {
      // Another person's on a shared computer: not this one's to read or remove.
    }
  }
}

/**
 * The backup bucket, read with the AWS command line as the person is signed in to it: the copy that
 * is kept for 30 days, whose bytes `checkCopy` holds to what its build wrote down. It is
 * downloaded into a folder only this person reads, and removed once it was checked. Only AWS's
 * plain word that there is no such copy means missing; any other failure means it does not open.
 */
export function bucketCopies(aws: RunAws = awsAnswer, temporary = tmpdir()): CopyStore {
  return {
    async open(copy) {
      clearEarlier(temporary);
      const folder = mkdtempSync(join(temporary, PREFIX));
      const file = join(folder, 'copy.dump');
      const done = () => {
        for (const signal of SIGNALS) process.removeListener(signal, stop);
        rmSync(file, { force: true });
        rmdirSync(folder);
      };
      // The file holds the whole database: it does not outlive this program.
      const stop = () => {
        done();
        process.exit(130);
      };
      for (const signal of SIGNALS) process.once(signal, stop);
      try {
        await aws([
          's3api',
          'get-object',
          '--bucket',
          BUCKET,
          '--key',
          keptKey(copy.key),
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
      const file = join(folder, keptKey(copy.key));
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
