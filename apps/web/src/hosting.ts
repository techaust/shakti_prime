/**
 * True on Amplify: `BOS_HOSTING` is a plain variable every hosted environment sets, and
 * `AWS_LAMBDA_FUNCTION_NAME` is set by AWS's compute itself, so either one, set and not empty,
 * marks a hosted runtime even when the other was left out
 * (docs/03-roadmap-appendix/new-deployment.md §3.1). It imports nothing, so the request-id rule,
 * which the browser's Sentry loads, can ask it too. False in the browser, which has neither.
 */
export function onHostedPlatform(env: NodeJS.ProcessEnv = process.env): boolean {
  return [env.BOS_HOSTING, env.AWS_LAMBDA_FUNCTION_NAME].some(
    (value) => value !== undefined && value !== '',
  );
}

/** The one hosted site there is, at its one address. */
export const SITE_ORIGIN = 'https://shaktiprime.com';
