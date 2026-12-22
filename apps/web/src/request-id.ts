import { newId } from '@shakti/contracts';
import { onHostedPlatform } from './hosting';

/** Anything that reads a request header by name: `Headers`, or a stand-in for a plain object. */
export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * An id safe to echo into a header, the logs, the audit trail and an error envelope. `=` is
 * admitted because CloudFront's ids end with it (56 characters of base64 ending `==`).
 */
const SAFE_ID = /^[\w.:=-]{1,128}$/;

/** The platform's id for a request: CloudFront's, in front of Amplify (new-deployment.md §3.3). */
const PLATFORM_HEADER = 'x-amz-cf-id';

/**
 * The one request-id rule, for every route, server action, auth event and error log line.
 * CloudFront's own `x-amz-cf-id` wins whenever it is there, so a caller cannot choose the id an
 * audit row or a log line carries on a hosted deployment (CloudFront sets it on every request it
 * forwards; the deployment's trial records that a caller's own never reaches the app). Off a hosted
 * platform (locally, in tests) a caller's `x-request-id` is taken where the platform set none, if
 * it is safe to echo. On a hosted platform it never is, so a request that reached the app without
 * CloudFront's id gets a new one. Undefined when nothing is usable, and never the caller's id when
 * the platform's is there but unusable.
 */
export function platformRequestId(
  headers: HeaderReader | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  if (headers === undefined) return undefined;
  const platform = headers.get(PLATFORM_HEADER);
  const given = platform ?? (onHostedPlatform(env) ? null : headers.get('x-request-id'));
  return given !== null && SAFE_ID.test(given) ? given : undefined;
}

/** The request id of an incoming request under that rule, or a new one when it gives none. */
export function incomingRequestId(
  headers: HeaderReader | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return platformRequestId(headers, env) ?? newId();
}
