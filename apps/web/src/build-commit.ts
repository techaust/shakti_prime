/**
 * `BOS_COMMIT_SHA`, the commit the release built this deployment from
 * (docs/03-roadmap-appendix/new-deployment.md §3.2). `next.config.ts` hands it to the build through
 * its `env` block, which replaces the expression `process.env.BOS_COMMIT_SHA`, written out in full
 * as below, with the value; the running app needs no run-time variable for it. A read through
 * another name (`env.BOS_COMMIT_SHA` on a passed object) is not replaced, so every reader that
 * takes an environment falls back to this one. Undefined in a build made without it.
 */
export function builtCommit(): string | undefined {
  return process.env.BOS_COMMIT_SHA;
}
