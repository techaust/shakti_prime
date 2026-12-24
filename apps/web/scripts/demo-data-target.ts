// Where the demo data loader (`demo-data.ts`) may write: a database on this machine, or a hosted
// project that is not production (preview's, whose BOS_ENVIRONMENT is staging) named on the
// command line. Production's project is named by the person running it, in PRODUCTION_PROJECT_REF,
// and refused whatever else holds; no file of the repository names either project. Pure, with no
// import that reads the environment or opens a connection, so the refusal is decided before
// anything connects.
import { PROJECT_REF, supabaseProjectRef, THIS_MACHINE } from '@shakti/db/project-address';

/** Every database address the loader's connections read. */
export const DATABASE_URL_NAMES = [
  'DATABASE_URL',
  'DATABASE_URL_AUTH',
  'DATABASE_URL_READER',
  'DATABASE_URL_OUTBOX',
  'DATABASE_URL_MIGRATOR',
] as const;

export type DemoTarget = { kind: 'local' } | { kind: 'staging'; projectRef: string };

/** A target the loader will not write to; the message says why, for the person at the terminal. */
export class DemoTargetRefused extends Error {
  override name = 'DemoTargetRefused';
}

/**
 * Decides where the loader may write, or throws `DemoTargetRefused`. Production is refused first:
 * `BOS_ENVIRONMENT=production`, or production's project ref (`PRODUCTION_PROJECT_REF`) anywhere in
 * any address. A database on this machine is allowed when every address is local. Anything else
 * must be a hosted project that is not production: `PRODUCTION_PROJECT_REF` set, so production can
 * be refused by name, `BOS_ENVIRONMENT=staging`, the project's ref given with `--staging-ref`, and
 * every address on that one project. An address naming more than one host is refused, and
 * `BETTER_AUTH_URL`, which the set-password links point at, must be on this machine for a local
 * target and an https site elsewhere for staging.
 */
export function demoTarget(
  env: Readonly<Record<string, string | undefined>>,
  stagingRef: string | undefined,
): DemoTarget {
  const environment = env.BOS_ENVIRONMENT ?? '';
  if (environment === 'production') {
    throw new DemoTargetRefused('BOS_ENVIRONMENT is production: demo data never goes there.');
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
        `${name} names the production project: demo data never goes there.`,
      );
    }
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new DemoTargetRefused(`${name} cannot be read as a database address.`);
    }
    // postgres.js reads `a,b` as a list of hosts and tries each in turn, while the URL parser
    // takes it as one name: an address must name one host only.
    if (url.host.includes(',')) {
      throw new DemoTargetRefused(`${name} names more than one host: refusing it.`);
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

  if (environment !== 'staging') {
    throw new DemoTargetRefused(
      'The database is not on this machine, and BOS_ENVIRONMENT is not staging: refusing it.',
    );
  }
  if (productionRef === '') {
    throw new DemoTargetRefused(
      "The database is not on this machine: name production's Supabase project in PRODUCTION_PROJECT_REF, so it can be refused.",
    );
  }
  if (stagingRef === undefined || !PROJECT_REF.test(stagingRef)) {
    throw new DemoTargetRefused(
      'Name the staging project with --staging-ref <project ref> to write to it.',
    );
  }
  if (stagingRef === productionRef) {
    throw new DemoTargetRefused('--staging-ref names the production project: refusing it.');
  }
  for (const { name, url } of urls) {
    if (supabaseProjectRef(url) !== stagingRef) {
      throw new DemoTargetRefused(`${name} is not an address of the project ${stagingRef}.`);
    }
  }
  if (site?.protocol !== 'https:' || THIS_MACHINE.has(site.hostname)) {
    throw new DemoTargetRefused(
      'BETTER_AUTH_URL must be the staging site (https, not this machine), or the links would not open.',
    );
  }
  return { kind: 'staging', projectRef: stagingRef };
}
