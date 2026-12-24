import type { APIResponse, Route } from '@playwright/test';

/**
 * The server's answer to a request a journey stands between. The server closes a connection that
 * stood idle, now and then at the moment it is used again: the browser then sends its request once
 * more by itself, and Playwright only when told to. Nothing but such a broken connection is sent
 * again: an answer of any status is the answer.
 */
export function serverAnswer(
  route: Route,
  options: Parameters<Route['fetch']>[0] = {},
): Promise<APIResponse> {
  return route.fetch({ maxRetries: 1, ...options });
}
