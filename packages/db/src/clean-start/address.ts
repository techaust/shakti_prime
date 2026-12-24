import { plainAddress, supabaseProjectRef, THIS_MACHINE } from '../project-address';
import { CleanStartRefused, refuse, refuseFirst, type RefusalCode } from './refusal';

type Environment = Readonly<Record<string, string | undefined>>;

/** Where one run works: the database, and the site and the copies that belong to it. */
export interface CleanStartTarget {
  kind: 'hosted' | 'local';
  url: string;
  site: string;
  /** The project of each database address set, or the server and database for a local one. */
  names: readonly string[];
}

/** The group's site; a hosted run asks no other, whatever the environment says. */
const SITE = 'https://shaktiprime.com';

/** The owner's session address of a hosted project (port 5432), exactly as Supabase writes it. */
const OWNER_ADDRESS =
  /^postgres(?:ql)?:\/\/postgres\.[a-z]{20}:[^@/?#\s]+@aws-[0-9]+-ap-south-1\.pooler\.supabase\.com:5432\/postgres$/;

/** Names only the app reads: any of them in this window means that a whole file was copied. */
const APP_SETTINGS =
  /^(BOS_|BETTER_AUTH_|QSTASH_|UPSTASH_|TURNSTILE_|MOBILE_JWT_|WHATSAPP_|EXOTEL_|MAILER$|FIELD_ENCRYPTION_KEY$|FILES_BUCKET$|BACKUP_BUCKET$|ALLOW_REMOTE_TEST_DB$)/;

const given = (value: string | undefined): value is string => value !== undefined && value !== '';

/** A shell that carries a site's settings, or one told to skip certificate checks. */
export function shellProblems(env: Environment): CleanStartRefused[] {
  const problems: CleanStartRefused[] = [];
  if (given(env.BOS_ENVIRONMENT)) problems.push(new CleanStartRefused('environment-named'));
  const found = Object.entries(env)
    .filter(([name, value]) => given(value) && name.toUpperCase() !== 'BOS_ENVIRONMENT')
    .filter(
      ([name]) =>
        APP_SETTINGS.test(name.toUpperCase()) ||
        name.toUpperCase() === 'NODE_TLS_REJECT_UNAUTHORIZED',
    )
    .map(([name]) => name);
  if (found.length > 0) {
    problems.push(new CleanStartRefused('app-settings', `set here: ${found.join(', ')}`));
  }
  return problems;
}

export function assertOwnShell(env: Environment): void {
  refuseFirst(shellProblems(env));
}

/** One address read whole: one host, a login, a port and a database, and no settings of its own. */
function readAddress(address: string): URL | undefined {
  // The driver takes a user or a port from PGUSER and the like where the address leaves them out.
  const url = plainAddress(address);
  return url !== undefined &&
    [url.hostname, url.username, url.port, url.pathname.slice(1)].every((part) => part !== '')
    ? url
    : undefined;
}

function localSite(env: Environment): string | undefined {
  try {
    const url = new URL(env.CLEAN_START_LOCAL_SITE ?? '');
    return url.protocol === 'http:' && THIS_MACHINE.has(url.hostname) ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

const LOCAL_FOLDERS = ['CLEAN_START_LOCAL_COPIES', 'CLEAN_START_LOCAL_FILES'] as const;

/**
 * Whether an address of this computer may be a tunnel to a hosted database: a login of Supabase's
 * pooler, or the database every hosted project has. A rehearsal by hand has a database of its own
 * name; the tests alone may use `postgres`, the only one in which the app's jobs can be scheduled.
 */
const maybeTunnel = (url: URL, rehearsal: boolean) =>
  read(url.username).includes('.') || (!rehearsal && read(url.pathname) === '/postgres');
/** As the driver reads it: `%70ostgres` is `postgres` too. What cannot be read counts as a tunnel. */
function read(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return '.';
  }
}

/** Reads where a run would work from its environment alone, with everything that is wrong in it. */
export function readTarget(
  env: Environment,
  rehearsal = false,
): {
  target: CleanStartTarget | undefined;
  problems: CleanStartRefused[];
} {
  const problems: CleanStartRefused[] = [];
  const wrong = (code: RefusalCode, detail?: string) => {
    problems.push(new CleanStartRefused(code, detail));
  };
  const owner = env.DATABASE_URL_MIGRATOR ?? '';
  if (owner === '') wrong('address-missing');
  // The transaction pooler gives each transaction another session, and with it no lock.
  if (/:6543(\/|$)/.test(owner)) wrong('address-pooled');

  const addresses: { name: string; url: URL }[] = [];
  for (const [name, value] of Object.entries(env)) {
    if (!name.toUpperCase().startsWith('DATABASE_URL') || !given(value)) continue;
    const url = readAddress(value);
    if (url === undefined) wrong('address-unreadable', name);
    else addresses.push({ name, url });
  }
  const here = addresses.filter(({ url }) => THIS_MACHINE.has(url.hostname));
  const local = here.length > 0 && here.length === addresses.length;
  const names: string[] = [];
  const site = local ? localSite(env) : SITE;

  if (local) {
    if (site === undefined) {
      wrong('address-mixed', 'CLEAN_START_LOCAL_SITE is not a site on this computer');
    }
    for (const name of LOCAL_FOLDERS) {
      if (!given(env[name])) wrong('address-mixed', `${name} names no folder`);
    }
    if (here.some(({ url }) => maybeTunnel(url, rehearsal))) wrong('address-tunnel');
    names.push(...here.map(({ url }) => `127.0.0.1:${url.port}${url.pathname}`));
  } else {
    if (here.length > 0) wrong('address-mixed', here.map(({ name }) => name).join(', '));
    const left = ['CLEAN_START_LOCAL_SITE', ...LOCAL_FOLDERS].filter((name) => given(env[name]));
    if (left.length > 0) wrong('address-mixed', `set for this computer: ${left.join(', ')}`);
    for (const { name, url } of addresses.filter((address) => !here.includes(address))) {
      const project = supabaseProjectRef(url);
      const known =
        project !== undefined && (name !== 'DATABASE_URL_MIGRATOR' || OWNER_ADDRESS.test(owner));
      if (known) names.push(project);
      else wrong('address-unreadable', name);
    }
  }
  const target: CleanStartTarget | undefined =
    problems.length === 0 && site !== undefined
      ? { kind: local ? 'local' : 'hosted', url: owner, site, names }
      : undefined;
  return { target, problems };
}

/** Decides where the run works from its environment alone; nothing is opened. */
export function cleanStartTarget(env: Environment, rehearsal = false): CleanStartTarget {
  const { target, problems } = readTarget(env, rehearsal);
  refuseFirst(problems);
  return target ?? refuse('address-missing');
}

/** Refuses unless the person typed the project of every address. It never says which one it is. */
export function assertNamed(target: CleanStartTarget, typed: string): void {
  const name = typed.trim();
  if (name === '') refuse('project-not-typed');
  if (target.names.some((of) => of !== name)) refuse('project-differs');
}
