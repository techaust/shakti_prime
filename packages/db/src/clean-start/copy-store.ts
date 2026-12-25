import { mkdtempSync, readdirSync, rmdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keptKey, type NamedCopy } from './copy';
import { awsAnswer } from './files-store';

/**
 * What the store says of a copy: a file to read, not there, there and not to be opened, or no room
 * on this computer for it.
 */
export type FoundCopy =
  | { state: 'open'; file: string; done: () => void }
  | { state: 'missing' }
  | { state: 'shut' }
  | { state: 'full' };

export interface CopyStore {
  /** Opens the copy that is kept for 30 days; with `orItsFirst`, else the one that goes after a day. */
  open(copy: NamedCopy, orItsFirst?: boolean): Promise<FoundCopy>;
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
    async open(copy, orItsFirst = false) {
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
      const fetched = async (which: string[]): Promise<'open' | 'missing' | 'full' | 'shut'> => {
        try {
          const from = ['s3api', 'get-object', '--bucket', BUCKET, ...which, '--region', REGION];
          await aws([...from, file]);
          return 'open';
        } catch (error) {
          const { stderr } = error as { stderr?: unknown };
          const words = typeof stderr === 'string' ? stderr : '';
          if (/\((NoSuchKey|NoSuchVersion)\)/.test(words)) return 'missing';
          return /No space left on device|\[Errno 28\]/i.test(words) ? 'full' : 'shut';
        }
      };
      let state = await fetched(['--key', keptKey(copy.key)]);
      if (state === 'missing' && orItsFirst) {
        state = await fetched(['--key', copy.key, '--version-id', copy.version]);
      }
      if (state === 'open') return { state, file, done };
      done();
      return { state };
    },
  };
}

/** Copies in a folder of this computer, laid out as the bucket is, for a local run. */
export function folderCopies(folder: string): CopyStore {
  const at = (key: string): FoundCopy => {
    const file = join(folder, key);
    try {
      return statSync(file).isFile()
        ? { state: 'open', file, done: () => undefined }
        : { state: 'shut' };
    } catch (error) {
      const { code } = error as { code?: unknown };
      return { state: code === 'ENOENT' ? 'missing' : 'shut' };
    }
  };
  return {
    open(copy, orItsFirst = false) {
      const kept = at(keptKey(copy.key));
      return Promise.resolve(kept.state === 'missing' && orItsFirst ? at(copy.key) : kept);
    },
  };
}
