import { ClosedResponse, HealthResponse } from '@shakti/contracts';
import { apiJson } from '../../../../api-failure';
import { builtCommit } from '../../../../build-commit';
import { siteShut } from '../../../../site-shut';

export const dynamic = 'force-dynamic';

const COMMIT = /^[0-9a-f]{40}$/;

/**
 * The commit the release built this deployment from (`BOS_COMMIT_SHA`); null for a build made
 * without it (a developer's machine, CI).
 */
function deployedCommit(env: NodeJS.ProcessEnv = process.env): string | null {
  const sha = env.BOS_COMMIT_SHA ?? builtCommit() ?? '';
  return COMMIT.test(sha) ? sha : null;
}

/**
 * Liveness: the function is up. No dependency is touched (docs/06-api.md §3.7). While the owner has
 * shut the site it says so, with 503, and nothing else.
 */
export function GET(): Response {
  if (siteShut()) {
    const closed = ClosedResponse.parse({
      status: 'closed',
      time: new Date().toISOString(),
      commit: deployedCommit(),
    });
    return apiJson(closed, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
  const body = HealthResponse.parse({
    status: 'ok',
    time: new Date().toISOString(),
    commit: deployedCommit(),
  });
  return apiJson(body, { headers: { 'cache-control': 'no-store' } });
}
