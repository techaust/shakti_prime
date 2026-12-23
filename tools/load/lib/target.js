// Where a load run may go (docs/04-architecture-appendix/load-test.md §2): a hosted site that is
// not production, named by its https address (the preview site, https://preview.shaktiprime.com,
// or another the owner types), or a `next start` on this machine. Never production, whatever
// else changes, and no flag turns the check off. Pure, with no k6 import, so `node --test` checks
// it (`target.test.mjs`).

/** The preview site, the hosted site a run is meant for (docs/03-roadmap-appendix/new-deployment.md §2). */
export const PREVIEW_ORIGIN = 'https://preview.shaktiprime.com';

/** Its host, cut from the address by hand: k6 runs this file and has no `URL`. */
const PREVIEW_HOST = PREVIEW_ORIGIN.slice('https://'.length);

/** Production's domain: it, and every name under it but the preview site, are refused by name. */
export const PRODUCTION_DOMAIN = 'shaktiprime.com';

/** The preview environment's files bucket (`infra/aws/files.yaml`, in Mumbai). */
export const PREVIEW_FILES_BUCKET = 'shakti-prime-preview-files';

/** A `next start` on this machine: plain http on a loopback address. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The hosts k6 refuses to connect to at all (its `blockHostnames` option), as a second wall behind
 * the check below: production's own names. k6 cannot block every name under the domain but one,
 * so the check below refuses the rest.
 */
export const BLOCKED_HOSTNAMES = [PRODUCTION_DOMAIN, `www.${PRODUCTION_DOMAIN}`];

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

/** An IPv4 address, which names no site of the group's. */
const IPV4 = /^[0-9.]+$/;

/**
 * The hosting's default domains: Amplify's own address for an app's environment, and CloudFront's
 * for the distribution in front of it. Production answers on one of each as well as on its own
 * name, so a run names the preview site by its own address, never by these.
 */
export const HOSTING_DEFAULT_DOMAINS = ['amplifyapp.com', 'cloudfront.net'];

/** Whether a host is one of the hosting's default domains or a name under one. */
function isHostingDefault(host) {
  const name = host.replace(/\.$/, '');
  return HOSTING_DEFAULT_DOMAINS.some((domain) => name === domain || name.endsWith(`.${domain}`));
}

/** Whether a host is production's domain or a name under it other than the preview site. */
function isProduction(host) {
  const name = host.replace(/\.$/, '');
  if (name === PREVIEW_HOST) return false;
  return name === PRODUCTION_DOMAIN || name.endsWith(`.${PRODUCTION_DOMAIN}`);
}

/**
 * Reads the base address of a run and answers `{ kind, origin }`: `staging` for a hosted site that
 * is not production (its `BOS_ENVIRONMENT` is `staging`), `local` for a loopback address with a
 * port. Throws `TargetRefused` for anything else.
 */
export function checkTarget(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    throw new TargetRefused(
      'LOAD_BASE_URL is not set: name the preview site, another hosted site, or a local server.',
    );
  }
  const match = ORIGIN.exec(text);
  if (match === null) {
    if (/shaktiprime\.com/i.test(text) && !text.toLowerCase().includes(PREVIEW_ORIGIN)) {
      throw new TargetRefused(
        'The address names the production site: a load run never goes there.',
      );
    }
    throw new TargetRefused(
      'The address must be a bare origin (scheme, host and port), with no path, user or query.',
    );
  }
  const [, rawScheme, rawHost, port] = match;
  const scheme = rawScheme.toLowerCase();
  const host = rawHost.toLowerCase();
  if (isProduction(host)) {
    throw new TargetRefused('The address names the production site: a load run never goes there.');
  }
  if (isHostingDefault(host)) {
    throw new TargetRefused(
      `The address is an Amplify or CloudFront default address, which may be production's: name the preview site by its own address, ${PREVIEW_ORIGIN}.`,
    );
  }
  const origin = `${scheme}://${host}${port === undefined ? '' : `:${port}`}`;
  if (LOCAL_HOSTS.has(host)) {
    if (scheme !== 'http') {
      throw new TargetRefused('A local server is reached over http, as `next start` serves it.');
    }
    if (port === undefined || Number(port) < 1 || Number(port) > 65535) {
      throw new TargetRefused('Name the local server with its port, as http://localhost:<port>.');
    }
    return { kind: 'local', origin };
  }
  if (scheme !== 'https' || port !== undefined || IPV4.test(host) || !host.includes('.')) {
    throw new TargetRefused(
      `A hosted site is named by its https address with no port, as ${PREVIEW_ORIGIN}; a server on this machine by http://localhost:<port>.`,
    );
  }
  if (host.startsWith('localhost.') || host.startsWith('.') || host.endsWith('.')) {
    throw new TargetRefused('The address does not name a hosted site.');
  }
  return { kind: 'staging', origin };
}

/**
 * The preview environment's files bucket, in the two address forms S3 signs: the bucket's own
 * host, or the regional host with the bucket as the first part of the path.
 */
const PREVIEW_BUCKET_ADDRESSES = [
  `https://${PREVIEW_FILES_BUCKET}.s3.ap-south-1.amazonaws.com/`,
  `https://s3.ap-south-1.amazonaws.com/${PREVIEW_FILES_BUCKET}/`,
];

/**
 * Whether an address the server answered (an upload's signed address) may be called during the
 * run: the target itself, or, for a hosted site, the preview environment's files bucket and no
 * other host (review finding 8).
 */
export function allowedFollowUp(target, address) {
  if (typeof address !== 'string') return false;
  if (address.startsWith(`${target.origin}/`)) return true;
  if (target.kind !== 'staging') return false;
  return PREVIEW_BUCKET_ADDRESSES.some((start) => address.startsWith(start));
}
