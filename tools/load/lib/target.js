// Where a load run may go (docs/04-architecture-appendix/load-test.md §2): the group's one hosted
// site while its database holds made-up data only, or a `next start` on this machine. Production is
// the only hosted environment (DECISIONS, 20-12-2026) and the owner allows the test on it before the
// clean start alone (24-12-2026), so the address says nothing about the time: the accounts file does
// (`checkAccounts`). It can be made only while the database carries the owner's mark
// (`seed/load-data.ts`), is good for 12 hours, and its sessions are unknown to a database that was
// started fresh. No flag turns a check off. Pure, with no k6 import, so `node --test` checks it.

/** The one hosted site. */
export const SITE_ORIGIN = 'https://shaktiprime.com';

/** Its host, cut from the address by hand: k6 runs this file and has no `URL`. */
const SITE_HOST = SITE_ORIGIN.slice('https://'.length);

/** Its files bucket (`infra/aws/files.yaml`, in Mumbai). */
export const FILES_BUCKET = 'shakti-prime-production-files';

/** A `next start` on this machine: plain http on a loopback address. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The hosts k6 refuses to connect to at all (its `blockHostnames` option), as a second wall behind
 * the check below: every name under the site's domain, which the site itself is not.
 */
export const BLOCKED_HOSTNAMES = [`*.${SITE_HOST}`];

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
 * Reads the base address of a run and answers `{ kind, origin }`: `hosted` for the group's site by
 * its own address, `local` for a loopback address with a port. Throws `TargetRefused` for anything
 * else: another name under the domain, the hosting's default addresses, any other site.
 */
export function checkTarget(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    throw new TargetRefused(`LOAD_BASE_URL is not set: name ${SITE_ORIGIN} or a local server.`);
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
  if (LOCAL_HOSTS.has(host)) {
    if (scheme !== 'http') {
      throw new TargetRefused('A local server is reached over http, as `next start` serves it.');
    }
    if (port === undefined || Number(port) < 1 || Number(port) > 65535) {
      throw new TargetRefused('Name the local server with its port, as http://localhost:<port>.');
    }
    return { kind: 'local', origin: `http://${host}:${port}` };
  }
  if (scheme !== 'https' || port !== undefined || host !== SITE_HOST) {
    throw new TargetRefused(
      `The one hosted site a run goes to is ${SITE_ORIGIN}; a server on this machine is named by http://localhost:<port>.`,
    );
  }
  return { kind: 'hosted', origin: SITE_ORIGIN };
}

/** How long an accounts file is good for: its sessions live no longer unused. */
export const ACCOUNTS_HOURS = 12;

/**
 * Refuses an accounts file (`seed/load-data.ts accounts`) that was not made for this run, at `now`:
 * for another site, or, for the hosted one, without the project whose database said that it holds
 * made-up data only, or older than `ACCOUNTS_HOURS`, so that no file from before the clean start
 * is used after it. What cannot be read is refused.
 */
export function checkAccounts(input, target, now) {
  if (input === null || typeof input !== 'object' || input.origin !== target.origin) {
    throw new TargetRefused(
      `The accounts file is for ${String(input?.origin)}, not ${target.origin}: make it for this site.`,
    );
  }
  if (target.kind === 'local') return;
  if (typeof input.projectRef !== 'string' || !/^[a-z]{20}$/.test(input.projectRef)) {
    throw new TargetRefused(
      'The accounts file does not name the project whose mark was read: make it again with load-data.ts accounts.',
    );
  }
  const age = now - Date.parse(input.madeAt);
  if (!(age >= -60_000 && age <= ACCOUNTS_HOURS * 3_600_000)) {
    throw new TargetRefused(
      `The accounts file was not made in the last ${String(ACCOUNTS_HOURS)} hours: make it again, which asks the database for its mark.`,
    );
  }
}

/**
 * The site's files bucket, in the two address forms S3 signs: the bucket's own host, or the
 * regional host with the bucket as the first part of the path.
 */
const BUCKET_ADDRESSES = [
  `https://${FILES_BUCKET}.s3.ap-south-1.amazonaws.com/`,
  `https://s3.ap-south-1.amazonaws.com/${FILES_BUCKET}/`,
];

/**
 * Whether an address the server answered (an upload's signed address) may be called during the
 * run: the target itself, or, for the hosted site, its files bucket and no other host (review
 * finding 8).
 */
export function allowedFollowUp(target, address) {
  if (typeof address !== 'string') return false;
  if (address.startsWith(`${target.origin}/`)) return true;
  if (target.kind !== 'hosted') return false;
  return BUCKET_ADDRESSES.some((start) => address.startsWith(start));
}
