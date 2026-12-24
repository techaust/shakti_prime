import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { promisify } from 'node:util';
import { refuse } from './refusal';

/** The store of the app's files, which this tool counts and never empties. */
export interface FilesStore {
  /** What the person is asked to do: it names this store and no other. */
  empty: string;
  /** How many files are in it, every earlier version among them; refuses when it cannot tell. */
  left(): Promise<{ files: number; more: boolean }>;
}

const BUCKET = 'shakti-prime-production-files';
const REGION = 'ap-south-1';
/** One page is enough to know that the store is not empty. */
const PAGE = 1000;

type AskAws = (args: string[]) => Promise<string>;
/** The person's own AWS sign-in, as for the copy; the database's address is kept from it. */
export const awsAnswer: AskAws = async (args) => {
  const { stdout } = await promisify(execFile)('aws', args, {
    maxBuffer: 64 * 1024 * 1024,
    env: Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('DATABASE_')),
    ),
  });
  return stdout;
};

/**
 * The files bucket, whose versions are kept (infra/aws/files.yaml): a file deleted in the plain way
 * is still there as an earlier version, so the versions are what is counted.
 */
export function bucketFiles(aws: AskAws = awsAnswer): FilesStore {
  return {
    empty: `Empty the bucket ${BUCKET} in the S3 console now, with every earlier version. The bucket shakti-prime-production-backups beside it holds the way back: leave it alone.`,
    async left() {
      let answer: string;
      try {
        answer = await aws([
          's3api',
          'list-object-versions',
          '--bucket',
          BUCKET,
          '--region',
          REGION,
          '--output',
          'json',
          '--max-items',
          String(PAGE),
        ]);
      } catch (error) {
        return refuse('files-unreadable', undefined, error);
      }
      // The command line prints nothing at all for an empty answer.
      if (answer.trim() === '') return { files: 0, more: false };
      let read: unknown;
      try {
        read = JSON.parse(answer);
      } catch (error) {
        return refuse('files-unreadable', undefined, error);
      }
      if (typeof read !== 'object' || read === null) return refuse('files-unreadable');
      const { Versions: versions = [], NextToken: next } = read as Record<string, unknown>;
      if (!Array.isArray(versions)) return refuse('files-unreadable');
      return { files: versions.length, more: next !== undefined && next !== null };
    },
  };
}

/** A folder of this computer in the bucket's place, for a local run. */
export function folderFiles(folder: string): FilesStore {
  return {
    empty: `Empty the folder ${folder} on this computer now, and nothing else.`,
    left() {
      try {
        const files = readdirSync(folder, { recursive: true, withFileTypes: true });
        return Promise.resolve({
          files: files.filter((file) => !file.isDirectory()).length,
          more: false,
        });
      } catch (error) {
        return refuse('files-unreadable', undefined, error);
      }
    },
  };
}
