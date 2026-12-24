import { bucketCopies, folderCopies } from './copy-store';
import { bucketFiles, folderFiles } from './files-store';
import type { CleanStartTools } from './run';
import type { Terminal } from './starter';
import { cleanStartWork } from './work';

/**
 * The tools of a real run: the site over the network, the copies and the files in the buckets for a
 * hosted database and in this computer's folders for a local one, and the part that empties.
 */
export function cleanStartTools(
  env: Readonly<Record<string, string | undefined>>,
  terminal: Terminal,
): CleanStartTools {
  return {
    env,
    terminal,
    fetch,
    copies: (target) =>
      target.kind === 'hosted' ? bucketCopies() : folderCopies(env.CLEAN_START_LOCAL_COPIES ?? ''),
    files: (target) =>
      target.kind === 'hosted' ? bucketFiles() : folderFiles(env.CLEAN_START_LOCAL_FILES ?? ''),
    // The run checks the address before it uses any of these.
    work: cleanStartWork(env.DATABASE_URL_MIGRATOR ?? '', env),
  };
}
