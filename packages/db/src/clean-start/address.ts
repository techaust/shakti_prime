import { supabaseProjectRef, THIS_MACHINE } from '../project-address';
import { refuse } from './refusal';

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

/** Refuses a shell that carries a site's settings, or one told to skip certificate checks. */
export function assertOwnShell(env: Environment): void {
  if (given(env.BOS_ENVIRONMENT)) refuse('environment-named');
  const found = Object.entries(env).find(
    ([name, value]) => given(value) && APP_SETTINGS.test(name.toUpperCase()),
  );
  if (found !== undefined) refuse('app-settings', `${found[0]} is set`);
  if (given(env.NODE_TLS_REJECT_UNAUTHORIZED)) {
    refuse('app-settings', 'NODE_TLS_REJECT_UNAUTHORIZED is set');
  }
}

/** One address read whole: one host, a login, a port and a database, and no settings of its own. */
function readAddress(name: string, address: string): URL {
  let url: URL | undefined;
  try {
    url = new URL(address);
  } catch {
    url = undefined;
  }
  const whole =
    url !== undefined &&
    /^postgres(ql)?:$/.test(url.protocol) &&
    // postgres.js reads `a,b` as two hosts, and takes a host, a user or a port from the address's
    // settings or from PGHOST and the like where the address itself leaves them out.
    !/[?#,\s]/.test(address) &&
    address.indexOf('@') === address.lastIndexOf('@') &&
    [url.hostname, url.username, url.port, url.pathname.slice(1)].every((part) => part !== '');
  if (url === undefined || !whole) refuse('address-unreadable', name);
  return url;
}

function localSite(env: Environment): string {
  const site = env.CLEAN_START_LOCAL_SITE ?? '';
  try {
    const url = new URL(site);
    if (url.protocol === 'http:' && THIS_MACHINE.has(url.hostname)) return url.origin;
  } catch {
    // Refused below, as one on another machine is.
  }
  return refuse('address-mixed', 'CLEAN_START_LOCAL_SITE is not a site on this computer');
}

/** Decides where the run works from its environment alone; nothing is opened. */
export function cleanStartTarget(env: Environment): CleanStartTarget {
  const owner = env.DATABASE_URL_MIGRATOR;
  if (!given(owner)) refuse('address-missing');
  // The transaction pooler gives each transaction another session, and with it no lock.
  if (/:6543(\/|$)/.test(owner)) refuse('address-pooled');
  const addresses = Object.entries(env)
    .filter(([name, value]) => name.toUpperCase().startsWith('DATABASE_URL') && given(value))
    .map(([name, value]) => ({ name, url: readAddress(name, value ?? '') }));
  const here = addresses.filter(({ url }) => THIS_MACHINE.has(url.hostname));

  if (here.length === addresses.length) {
    if (!given(env.CLEAN_START_LOCAL_COPIES)) {
      refuse('address-mixed', 'CLEAN_START_LOCAL_COPIES names no folder of copies');
    }
    return {
      kind: 'local',
      url: owner,
      site: localSite(env),
      names: addresses.map(({ url }) => `127.0.0.1:${url.port}${url.pathname}`),
    };
  }
  if (here.length > 0) refuse('address-mixed', here.map(({ name }) => name).join(', '));
  if (given(env.CLEAN_START_LOCAL_SITE) || given(env.CLEAN_START_LOCAL_COPIES)) {
    refuse('address-mixed', 'the site or the copies of this computer are set');
  }
  if (!OWNER_ADDRESS.test(owner)) refuse('address-unreadable', 'DATABASE_URL_MIGRATOR');
  return {
    kind: 'hosted',
    url: owner,
    site: SITE,
    names: addresses.map(
      ({ name, url }) => supabaseProjectRef(url) ?? refuse('address-unreadable', name),
    ),
  };
}

/** Refuses unless the person typed the project of every address. It never says which one it is. */
export function assertNamed(target: CleanStartTarget, typed: string): void {
  const name = typed.trim();
  if (name === '') refuse('project-not-typed');
  if (target.names.some((of) => of !== name)) refuse('project-differs');
}
