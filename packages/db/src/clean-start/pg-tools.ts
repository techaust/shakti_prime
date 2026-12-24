import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { refuse } from './refusal';

const run = promisify(execFile);

/** Reads a copy with PostgreSQL's own tool: answers what it printed, or throws. */
export type ReadArchive = (args: string[]) => Promise<string>;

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
  const read: ReadArchive = async (args) => {
    const { stdout } = await run(program, args, {
      env: { PATH: env.PATH ?? '', TZ: 'UTC0', LC_ALL: 'C', NODE_ENV: 'production' },
      maxBuffer: 256 * 1024 * 1024,
    });
    return stdout;
  };
  let version: string;
  try {
    version = await read(['--version']);
  } catch (error) {
    refuse('tools-missing', undefined, error);
  }
  const major = Number(/\(PostgreSQL\) (\d+)/.exec(version)?.[1] ?? 0);
  if (major < 17) refuse('tools-missing', `found version ${String(major)}`);
  return read;
}
