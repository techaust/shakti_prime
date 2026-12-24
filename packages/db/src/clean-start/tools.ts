import { cleanStartTarget } from './address';
import { bucketCopies, folderCopies } from './copy-store';
import { bucketFiles, folderFiles } from './files-store';
import type { CleanStartTools, CleanStartWork } from './run';
import type { Terminal } from './starter';
import { cleanStartWork } from './work';

/**
 * The tools of a real run: the site over the network, the copies and the files in the buckets for a
 * hosted database and in this computer's folders for a local one, and the part that empties. The
 * address is read from this window's environment again and only once the run has checked it.
 */
export function cleanStartTools(
  env: Readonly<Record<string, string | undefined>>,
  terminal: Terminal,
): CleanStartTools {
  let work: CleanStartWork | undefined;
  const real = () => (work ??= cleanStartWork(cleanStartTarget(env).url, env));
  return {
    env,
    terminal,
    fetch,
    copies: (target) =>
      target.kind === 'hosted' ? bucketCopies() : folderCopies(env.CLEAN_START_LOCAL_COPIES ?? ''),
    files: (target) =>
      target.kind === 'hosted' ? bucketFiles() : folderFiles(env.CLEAN_START_LOCAL_FILES ?? ''),
    work: {
      empty: (tx) => real().empty(tx),
      clear: (transaction) => real().clear(transaction),
      migrate: () => real().migrate(),
      seed: () => real().seed(),
      problems: (tx) => real().problems(tx),
    },
  };
}
