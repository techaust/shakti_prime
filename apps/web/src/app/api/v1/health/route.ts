import { HealthResponse } from '@shakti/contracts';
import { apiJson } from '../../../../api-failure';
import { builtCommit } from '../../../../build-commit';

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

/** Liveness: the function is up. No dependency is touched (docs/06-api.md §3.7). */
export function GET(): Response {
  const body = HealthResponse.parse({
    status: 'ok',
    time: new Date().toISOString(),
    commit: deployedCommit(),
  });
  return apiJson(body, { headers: { 'cache-control': 'no-store' } });
}
