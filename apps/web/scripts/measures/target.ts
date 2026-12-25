import { SITE_ORIGIN } from '../../src/hosting';
import { DemoTargetRefused, madeUpDataTarget, type AskTheDatabase } from '../demo-data-target';

type Environment = Readonly<Record<string, string | undefined>>;

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whether a measure stays on this machine: with no `--base-url` it starts its own server here. */
export function onThisMachine(baseUrl: string | undefined): boolean {
  return baseUrl === undefined || LOCAL_HOSTS.has(new URL(baseUrl).hostname);
}

/**
 * Refuses a G2 measure where the group works (`tests/measures/g2.ts`). Each writes: made-up
 * deliveries by the thousand, a lead, a call. The owner's go-ahead for a run on the hosted site is a
 * flag, which looks the same before go-live and after it, so the database is asked itself, by the
 * demo data's own rule (`madeUpDataTarget`): the hosted one must carry the mark for made-up data, and
 * one at an address of this machine must not say that the group works in it. The server measured and
 * the database asked must be the same environment's.
 */
export async function assertMeasureTarget(
  env: Environment,
  { baseUrl, preLaunchRef }: { baseUrl: string | undefined; preLaunchRef: string | undefined },
  say: (line: string) => void,
  ask?: AskTheDatabase,
): Promise<void> {
  const target = await madeUpDataTarget(env, preLaunchRef, say, ask);
  if (onThisMachine(baseUrl) !== (target.kind === 'local')) {
    throw new DemoTargetRefused('--base-url and the database are not the same environment.');
  }
  if (target.kind === 'hosted' && new URL(baseUrl ?? '').origin !== SITE_ORIGIN) {
    throw new DemoTargetRefused(`--base-url must be ${SITE_ORIGIN}.`);
  }
}
