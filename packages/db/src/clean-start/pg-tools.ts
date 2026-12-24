import { execFile, spawn } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { refuse } from './refusal';

const run = promisify(execFile);

/** Reads a copy with PostgreSQL's own tool. Each part throws when the tool fails. */
export interface ReadArchive {
  /** What stands in the copy, and when it was started. */
  list(file: string): Promise<string>;
  /** Every row of every table, from the copy's first block to its last. */
  data(file: string): AsyncIterable<Uint8Array | string>;
}

/**
 * `pg_restore` 17 or later, from the folder in `PG_TOOLS` or the PATH. It is given no address and
 * none of this shell's settings, so it can only read the file named; its times are in UTC, as the
 * backup writes them.
 */
export async function pgRestore(
  env: Readonly<Record<string, string | undefined>>,
): Promise<ReadArchive> {
  const folder = env.PG_TOOLS ?? '';
  const program = folder === '' ? 'pg_restore' : join(folder, 'pg_restore');
  const settings: NodeJS.ProcessEnv = {
    PATH: env.PATH ?? '',
    TZ: 'UTC0',
    LC_ALL: 'C',
    NODE_ENV: 'production',
  };
  const answer = async (args: string[]) =>
    (await run(program, args, { env: settings, maxBuffer: 64 * 1024 * 1024 })).stdout;
  let version: string;
  try {
    version = await answer(['--version']);
  } catch (error) {
    refuse('tools-missing', undefined, error);
  }
  const major = Number(/\(PostgreSQL\) (\d+)/.exec(version)?.[1] ?? 0);
  if (major < 17) refuse('tools-missing', `found version ${String(major)}`);
  return {
    list: (file) => answer(['--list', file]),
    async *data(file) {
      const child = spawn(program, ['--data-only', '--file=-', file], {
        env: settings,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const ended = new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
      });
      // Its failure is read below, once its output has ended.
      ended.catch(() => undefined);
      try {
        for await (const chunk of child.stdout) yield chunk as Uint8Array;
        if ((await ended) !== 0) throw new Error('pg_restore could not read the whole copy');
      } finally {
        child.kill();
      }
    },
  };
}
