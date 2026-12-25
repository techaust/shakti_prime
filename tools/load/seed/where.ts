import {
  DemoTargetRefused,
  madeUpDataTarget,
  type AskTheDatabase,
  type DemoTarget,
} from '../../../apps/web/scripts/demo-data-target';
import { checkTarget, FILES_BUCKET, TargetRefused } from '../lib/target';

/**
 * Where the load data may go: the demo data loader's rule for the database (one on this machine that
 * the group does not work in, or the project named with --pre-launch-ref, whose database is asked for
 * the owner's mark each time), and the k6 scripts' rule for the site the sessions are for
 * (BETTER_AUTH_URL). Refuses with `DemoTargetRefused` or `TargetRefused`, before anything is written.
 */
export async function whereTheLoadGoes(
  env: Readonly<Record<string, string | undefined>>,
  preLaunchRef: string | undefined,
  say: (line: string) => void,
  ask?: AskTheDatabase,
): Promise<{ target: DemoTarget; origin: string }> {
  const target = await madeUpDataTarget(env, preLaunchRef, say, ask);
  const site = checkTarget(env.BETTER_AUTH_URL);
  if (site.kind !== target.kind) {
    throw new TargetRefused('BETTER_AUTH_URL and the database are not the same environment.');
  }
  // The files bucket is the site's, the one the scripts may upload to (review finding 7).
  if (target.kind === 'hosted' && env.FILES_BUCKET !== FILES_BUCKET) {
    throw new TargetRefused(
      `FILES_BUCKET must be the site's bucket, ${FILES_BUCKET}, so the import's list goes there.`,
    );
  }
  return { target, origin: site.origin };
}

/** Whether an error is a refusal of `whereTheLoadGoes()`, said to the person and no fault. */
export function refusedTarget(error: unknown): error is Error {
  return error instanceof DemoTargetRefused || error instanceof TargetRefused;
}
