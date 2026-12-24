// Where the demo data loader (`demo-data.ts`), the stock audit's rehearsal and the load seed may
// write: a database on this machine, or production's before the group uses it, when the database
// says so itself. Production is the only hosted environment and has one database (DECISIONS,
// 24-12-2026), so no name can tell the time before go-live from the time after: the owner's mark on
// the database does (`packages/db/src/database-marks.ts`). `demoTarget()` decides from the addresses
// alone, before anything connects; `madeUpDataTarget()` then asks a hosted database for its mark.
import { assertMadeUpDataOnly, NotForMadeUpData } from '@shakti/db/made-up-data';
import {
  plainAddress,
  PROJECT_REF,
  supabaseProjectRef,
  THIS_MACHINE,
} from '@shakti/db/project-address';

/** Every database address the loader's connections read. */
export const DATABASE_URL_NAMES = [
  'DATABASE_URL',
  'DATABASE_URL_AUTH',
  'DATABASE_URL_READER',
  'DATABASE_URL_OUTBOX',
  'DATABASE_URL_WEBHOOKS',
  'DATABASE_URL_MIGRATOR',
] as const;

/** The one hosted site, which the set-password links of a hosted run point at. */
const SITE = 'https://shaktiprime.com';

export type DemoTarget = { kind: 'local' } | { kind: 'hosted'; projectRef: string };
type Environment = Readonly<Record<string, string | undefined>>;

/** A target the loader will not write to; the message says why, for the person at the terminal. */
export class DemoTargetRefused extends Error {
  override name = 'DemoTargetRefused';
}

/**
 * Decides where the loader may write from the environment alone, or throws `DemoTargetRefused`.
 * `BOS_ENVIRONMENT=production` is refused whatever else holds: an environment file was copied whole
 * from the site. A project named in `PRODUCTION_PROJECT_REF` is refused by name wherever it stands.
 * A database on this machine is allowed when every address and `BETTER_AUTH_URL` are on it. A hosted
 * one needs the project named with `--pre-launch-ref`, every address on that one project,
 * `BOS_ENVIRONMENT` unset and `BETTER_AUTH_URL` the group's site. An address that names more than
 * one host, or carries settings of its own, is refused.
 */
export function demoTarget(env: Environment, preLaunchRef: string | undefined): DemoTarget {
  const environment = env.BOS_ENVIRONMENT ?? '';
  if (environment === 'production') {
    throw new DemoTargetRefused(
      'BOS_ENVIRONMENT is production, so the site’s settings were copied here: open a new window and set only what this needs.',
    );
  }
  const productionRef = env.PRODUCTION_PROJECT_REF ?? '';
  if (productionRef !== '' && !PROJECT_REF.test(productionRef)) {
    throw new DemoTargetRefused(
      'PRODUCTION_PROJECT_REF is not a Supabase project ref (twenty lower-case letters).',
    );
  }
  const urls: { name: string; url: URL }[] = [];
  for (const name of DATABASE_URL_NAMES) {
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    if (productionRef !== '' && raw.toLowerCase().includes(productionRef)) {
      throw new DemoTargetRefused(
        `${name} names the project in PRODUCTION_PROJECT_REF: demo data never goes there.`,
      );
    }
    const url = plainAddress(raw);
    if (url === undefined) {
      throw new DemoTargetRefused(
        `${name} cannot be read as a database address with one host and no settings of its own.`,
      );
    }
    urls.push({ name, url });
  }
  for (const required of ['DATABASE_URL', 'DATABASE_URL_AUTH'] as const) {
    if (!urls.some((u) => u.name === required)) {
      throw new DemoTargetRefused(`${required} is not set.`);
    }
  }

  // The set-password links point at BETTER_AUTH_URL, which must be the target's own site.
  let site: URL | undefined;
  try {
    site = new URL(env.BETTER_AUTH_URL ?? '');
  } catch {
    site = undefined;
  }

  if (urls.every((u) => THIS_MACHINE.has(u.url.hostname))) {
    if (site === undefined || !THIS_MACHINE.has(site.hostname)) {
      throw new DemoTargetRefused(
        'BETTER_AUTH_URL is not on this machine, while the database is: the links would point elsewhere.',
      );
    }
    return { kind: 'local' };
  }
  if (urls.some((u) => THIS_MACHINE.has(u.url.hostname))) {
    throw new DemoTargetRefused('Some database addresses are on this machine and some are not.');
  }

  if (environment !== '') {
    throw new DemoTargetRefused(
      'The database is not on this machine: BOS_ENVIRONMENT must not be set here.',
    );
  }
  if (preLaunchRef === undefined || !PROJECT_REF.test(preLaunchRef)) {
    throw new DemoTargetRefused(
      'The database is not on this machine: name its project with --pre-launch-ref <project ref>.',
    );
  }
  for (const { name, url } of urls) {
    if (supabaseProjectRef(url) !== preLaunchRef) {
      throw new DemoTargetRefused(`${name} is not an address of the project ${preLaunchRef}.`);
    }
  }
  if (site?.origin !== SITE) {
    throw new DemoTargetRefused(`BETTER_AUTH_URL must be ${SITE}, or the links would not open.`);
  }
  return { kind: 'hosted', projectRef: preLaunchRef };
}

/**
 * `demoTarget()`, and then the database's own word: a hosted one is asked for its mark, and refused
 * without it. What it answers is said before anything is written.
 */
export async function madeUpDataTarget(
  env: Environment,
  preLaunchRef: string | undefined,
  say: (line: string) => void,
  ask: typeof assertMadeUpDataOnly = assertMadeUpDataOnly,
): Promise<DemoTarget> {
  const target = demoTarget(env, preLaunchRef);
  if (target.kind === 'local') {
    say('target: the database on this machine');
    return target;
  }
  try {
    await ask(env.DATABASE_URL ?? '', env);
  } catch (error) {
    if (error instanceof NotForMadeUpData) throw new DemoTargetRefused(error.message);
    throw error;
  }
  say(`target: the project ${target.projectRef}, whose database says: made-up data only`);
  return target;
}
