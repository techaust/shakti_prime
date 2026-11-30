// Where a load run may go (docs/04-architecture-appendix/load-test.md §2): the staging site, or a
// `next start` on this machine. Nothing else, production least of all, and no flag turns the check
// off. Pure, with no k6 import, so `node --test` checks it (`target.test.mjs`).

/** The staging site, the one hosted address a run may reach (docs/runbooks/deploy.md). */
export const STAGING_ORIGIN = 'https://shakti-prime-staging.vercel.app';

/** Production's domain: refused by name as well, whatever else changes here. */
export const PRODUCTION_DOMAIN = 'shaktiprime.com';

/** A `next start` on this machine: plain http on a loopback address. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The hosts k6 refuses to connect to at all (its `blockHostnames` option), as a second wall behind
 * the check below: production's domain and every name under it.
 */
export const BLOCKED_HOSTNAMES = [PRODUCTION_DOMAIN, `*.${PRODUCTION_DOMAIN}`];

/** A base address the check refuses; the message says why, for the person who started the run. */
export class TargetRefused extends Error {
  constructor(message) {
    super(message);
    this.name = 'TargetRefused';
  }
}

// scheme://host[:port] and at most a closing slash: no user, path, query or fragment, so nothing
// in the address can name another host than the one read here.
const ORIGIN = /^(https?):\/\/(\[::1\]|[a-z0-9.-]+)(?::(\d{1,5}))?\/?$/i;

/**
 * Reads the base address of a run and answers `{ kind, origin }`: `staging` for the staging site,
 * `local` for a loopback address with a port. Throws `TargetRefused` for anything else.
 */
export function checkTarget(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    throw new TargetRefused('LOAD_BASE_URL is not set: name the staging site or a local server.');
  }
  if (text.toLowerCase().includes(PRODUCTION_DOMAIN)) {
    throw new TargetRefused('The address names the production site: a load run never goes there.');
  }
  const match = ORIGIN.exec(text);
  if (match === null) {
    throw new TargetRefused(
      'The address must be a bare origin (scheme, host and port), with no path, user or query.',
    );
  }
  const [, rawScheme, rawHost, port] = match;
  const scheme = rawScheme.toLowerCase();
  const host = rawHost.toLowerCase();
  const origin = `${scheme}://${host}${port === undefined ? '' : `:${port}`}`;
  if (origin === STAGING_ORIGIN) return { kind: 'staging', origin };
  if (LOCAL_HOSTS.has(host)) {
    if (scheme !== 'http') {
      throw new TargetRefused('A local server is reached over http, as `next start` serves it.');
    }
    if (port === undefined || Number(port) < 1 || Number(port) > 65535) {
      throw new TargetRefused('Name the local server with its port, as http://localhost:<port>.');
    }
    return { kind: 'local', origin };
  }
  throw new TargetRefused(
    `Only the staging site (${STAGING_ORIGIN}) or a server on this machine may be load tested.`,
  );
}

/**
 * Staging's files bucket (`infra/aws/files.yaml`, in Mumbai), in the two address forms S3 signs:
 * the bucket's own host, or the regional host with the bucket as the first part of the path.
 */
const STAGING_BUCKET_ADDRESSES = [
  'https://shakti-prime-staging-files.s3.ap-south-1.amazonaws.com/',
  'https://s3.ap-south-1.amazonaws.com/shakti-prime-staging-files/',
];

/**
 * Whether an address the server answered (an upload's signed address) may be called during the
 * run: the target itself, or, for staging, staging's own files bucket and no other host (review
 * finding 8).
 */
export function allowedFollowUp(target, address) {
  if (typeof address !== 'string') return false;
  if (address.startsWith(`${target.origin}/`)) return true;
  if (target.kind !== 'staging') return false;
  return STAGING_BUCKET_ADDRESSES.some((start) => address.startsWith(start));
}
