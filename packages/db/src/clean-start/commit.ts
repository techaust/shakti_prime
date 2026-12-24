import { execFile } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { refuse } from './refusal';

/** The commit this tool runs from, and whether a file of the folder is not as it is there. */
export interface OwnCommit {
  sha: string;
  changed: boolean;
}

export async function ownCommit(): Promise<OwnCommit> {
  const git = async (...args: string[]) =>
    (
      await promisify(execFile)('git', args, { cwd: dirname(fileURLToPath(import.meta.url)) })
    ).stdout.trim();
  try {
    const root = await git('rev-parse', '--show-toplevel');
    return {
      sha: await git('rev-parse', 'HEAD'),
      changed: (await git('-C', root, 'status', '--porcelain')) !== '',
    };
  } catch (error) {
    return refuse('other-commit', 'the commit of this folder could not be read', error);
  }
}

/**
 * Refuses unless this folder is, unchanged, the commit that the shut site runs: the database is made
 * again from it. A site on this computer is built without a commit, and then there is none to compare.
 */
export function assertSameCommit(
  own: OwnCommit,
  served: string | null,
  kind: 'hosted' | 'local',
): void {
  if (kind === 'local' && served === null) return;
  if (own.changed) refuse('other-commit', 'files of this folder were changed');
  if (served !== own.sha) {
    const short = (sha: string | null) => sha?.slice(0, 9) ?? 'none';
    refuse('other-commit', `the site runs ${short(served)}, this is ${short(own.sha)}`);
  }
}
