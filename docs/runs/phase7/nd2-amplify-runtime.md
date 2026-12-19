# ND2 The Amplify runtime and the secrets loader (the new deployment)

| | |
|---|---|
| Branch | `feat/nd2-amplify-runtime` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 2 (seats protocol v2.1); the lead integrates on the PC |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): start-up configuration, secrets, the request id the audit trail records |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026 |
| State | briefed |
| Next step | build (seat 2), then review (seat 1, after ND1) |

## Brief
Make the web app run on Amplify as [the design](../../03-roadmap-appendix/new-deployment.md) §3 fixes it, with [ADR 0022](../../adr/0022-amplify-hosting-mumbai.md) and [ADR 0023](../../adr/0023-secrets-manager-and-the-execution-role.md). Every name below is the design's; use it as written. Points settled here:

1. **The hosted marker (§3.1):** `localRuntime()` and `hostedRuntime()` in `apps/web/src/auth/deps.ts` read `BOS_HOSTING` and `AWS_LAMBDA_FUNCTION_NAME` in place of `VERCEL`; `chromiumForRuntime()` turns on `@sparticuz/chromium` for `BOS_HOSTING=amplify`; `calls/simulated-incoming.ts` and every comment that names Vercel's runtime follow. `deps.test.ts`'s Vercel cases become Amplify's, and a case proves the local marker is refused with either variable set.
2. **The commit (§3.2):** `BOS_COMMIT_SHA` replaces `VERCEL_GIT_COMMIT_SHA` in the health route and its test, `observability/sentry-options.ts`, `next.config.ts` (passed to the server build through `env`, and the Sentry release name) and `packages/contracts/src/api/health.ts`; the variable is added to the build task's env list in `turbo.json`.
3. **The request id (§3.3):** `x-amz-cf-id` replaces `x-vercel-id` in `src/request-id.ts`, `auth/mobile-sign-in.ts`, `actions/support.ts`, the Realtime handlers, `instrumentation.ts`'s comment and every test that sends the header; `SAFE_ID` admits `=`; a test takes a CloudFront-shaped id (56 characters ending `==`).
4. **The address (§3.4):** no change of rule; its comments name the platform, not Vercel.
5. **The secrets loader (§3.5):** `apps/web/src/config/hosted-secrets.ts` with `loadHostedSecrets(env, read)`, `AMPLIFY_VARIABLES` (§3.6) and `SECRET_VARIABLES` (every other name of `.env.example` a hosted runtime may read), called first in `register()` for the Node runtime when `hostedRuntime()` is true. Unit tests, all with an injected `read`: loads a good object; refuses to start on a timeout, a read error, a non-object, a non-string value, a refused key and a key already set; loads nothing without `BOS_SECRETS_ARN`; never logs a value or a name with its value; and every name in `.env.example` is in exactly one of the two lists. The real `read` uses `@aws-sdk/client-secrets-manager`, `GetSecretValue`, the region of the ARN and the SDK's default credentials. **The package needs the owner's yes** ([design §7](../../03-roadmap-appendix/new-deployment.md#7-decisions)): if the lane note does not say it is given, build everything with the injected `read` and an `import()` of the client that the tests do not reach, leave `package.json` and the lockfile alone, and say so in the report; the lead adds the package.
6. **`.env.example`:** `BOS_HOSTING`, `BOS_SECRETS_ARN` and `BOS_COMMIT_SHA` added with comments, blank locally; no Vercel name left.
7. **`apps/web/amplify.jsonc`:** as §3.8, with comments saying why there is no `backend` block.
8. **`apps/web/src/integrations/tally/routes.ts`:** the part size comment names Amplify's 6 MB; the parts stay at their size today. `print/styles.ts`'s comment and `packages/domain/src/ports/logger.ts`'s name the platform.
9. **Report for ND4:** list every document line your change makes untrue (DEPLOY's variable list, SECURITY §2's address, ARCHITECTURE §9, the print appendix), with what it should say.

**Early check (Tier A):** once points 1, 2, 3 and 5 are committed with their tests, push `report: nd2-amplify-runtime early check` and stop. The tests to commit first: the local marker refused under `BOS_HOSTING` and under `AWS_LAMBDA_FUNCTION_NAME`; the loader's fail-closed cases; a caller's `x-request-id` never wins over `x-amz-cf-id`.

Files owned: `apps/web/**` except ND3's (`src/release-workflows.test.ts`, `src/files/infra-template.test.ts`, `scripts/demo-data-target.ts`, `vercel.json`, `scripts/vercel-ignore.ts` and its test); `packages/contracts/src/api/health.ts`; `packages/domain/src/ports/logger.ts`; `turbo.json` (the env lists only); `.env.example`; `apps/web/amplify.jsonc` (new).

Do not touch: `.github/**`, `infra/**`, `tools/**` (ND3, ND1); `docs/**`, `CLAUDE.md`, `AGENTS.md`, `README.md` (ND4); the files ND3 owns in `apps/web`.

Review checklist: a hosted runtime can never take the local marker; the loader fails closed on every bad answer and before the configuration check; no secret value reaches a log, an error message or the browser bundle; the request id cannot be chosen by a caller on Amplify; every `.env.example` name is in one list; no read of a secret at import time (`pnpm build` with no `.env` passes); `turbo.json` changes only its env lists.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the new deployment's design](../../03-roadmap-appendix/new-deployment.md) as its source, with [ADR 0022](../../adr/0022-amplify-hosting-mumbai.md) and [ADR 0023](../../adr/0023-secrets-manager-and-the-execution-role.md). `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service, delete a branch, force-push, or install a package.
- **Nothing hosted:** no AWS, Amplify, Supabase, Upstash, Cloudflare or Sentry call, from a test or a command; no account, project or resource is opened. Workflows, templates and scripts are written and tested offline.
- **Where:** a seat (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - `pnpm format:check`, and Prettier on your own files where it names them;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched anything it runs (ND2 and ND3: yes);
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`;
  - `python tools/integration/check-doc-links.py` when you touched a Markdown file.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: nd2-amplify-runtime <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's decision, a missing package, a refused tool), push `report: nd2-amplify-runtime blocked` with the question and stop.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit unless this brief names it; an edit to a file another slice owns (the design's §6 lists them).
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (19-12-2026), each on its own branch from the design's:**
- `nd1-tooling-cleanup` (`feat/nd1-tooling-cleanup`): the Vercel plugin, MCP server and skill out of the tooling;
- `nd2-amplify-runtime` (`feat/nd2-amplify-runtime`): the hosted marker, the commit, the request id, the secrets loader, `amplify.jsonc`;
- `nd3-release-and-infra` (`feat/nd3-release-and-infra`): the release, the stacks, the scripts;
- `nd4-documents` (`feat/nd4-documents`): the documents, after ND2 and ND3 merge.

The names the four share are fixed in the design's §3; use them as written.

## Report

## Review
