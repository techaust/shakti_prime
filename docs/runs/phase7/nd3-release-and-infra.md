# ND3 The release and the infrastructure (the new deployment)

| | |
|---|---|
| Branch | `feat/nd3-release-and-infra` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 3 (seats protocol v2.1); the lead integrates on the PC |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): deploy rights, IAM policies, the database copy |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026 |
| State | briefed |
| Next step | build (seat 3), then review (seat 4) |

## Brief
Rewrite the release, the stacks and the owner's scripts for stack A, as [the design](../../03-roadmap-appendix/new-deployment.md) §2, §3.7, §3.9 and §4 fix them, with [ADR 0022](../../adr/0022-amplify-hosting-mumbai.md) and [ADR 0023](../../adr/0023-secrets-manager-and-the-execution-role.md). Nothing runs against AWS, Supabase or GitHub's settings: every workflow, template and script is written and tested offline. Points settled here:

1. **`release.yml`:** the steps of design §4 in that order, in the jobs `check` and `release` as today; the project reference from the environment variable `SUPABASE_PROJECT_REF` and the deploy role from `AWS_DEPLOY_ROLE_ARN` (no literal); every action pinned by commit as the repository's others are; `id-token: write` on the release job only; the AWS CLI installed at a pinned version 2.39.4 or later with its signature checked; `BOS_COMMIT_SHA` set on the build step; a fixed `concurrency` group without cancelling; the wait on `https://shaktiprime.com/api/v1/health` naming the commit, then ready. The Vercel deploy hook, its secret and its messages go.
2. **`migrate.yml` and `.github/actions/migrate-database`:** the choices `production` and `preview`; each reads its project reference from its GitHub environment's variable, never a literal; the guard that production runs only from the newest release's commit stays.
3. **`load-test.yml`:** the site's address is a required input checked to be `https://preview.shaktiprime.com` or another `https://` address the owner types; the environment `load-test-staging` becomes `load-test-preview`.
4. **`apps/web/vercel.json`, `apps/web/scripts/vercel-ignore.ts` and its test** go: nothing deploys outside the release.
5. **`infra/aws/app.yaml` (new):** the execution role, the secret and the deploy role exactly as design §3.7, one stack per Amplify environment, with the environment's name, the account's GitHub OpenID Connect provider (made unless a parameter names one) and the files stack's outputs as parameters. The execution role's policy names only the one secret, the files bucket and key, SES's identity `shaktiprime.com` with the sender condition, and its own logs.
6. **`infra/aws/files.yaml`:** the IAM user, its access key and their outputs go; the bucket and key policies take the execution role's ARN as a parameter; the browser upload origin is `https://shaktiprime.com` for production and `https://preview.shaktiprime.com` for preview.
7. **`infra/aws/backups.yaml`:** the schedule `cron(23 0/6 * * ? *)`; the Supabase project's reference a parameter; retention unchanged. `packages/db/src/backup-login.ts` takes the reference from its caller, with no literal.
8. **`tools/secrets/**`:** the production scripts write the secret's value with `aws secretsmanager put-secret-value` from a hidden prompt or a file the owner names (never a command-line argument), and the plain variables with `aws amplifygen3 var set --env <environment>`, refusing to go on when the plain variables would pass 3 KB; the lists are the design's §3.6, and a test compares them with `AMPLIFY_VARIABLES` once ND2 merges (until then, with the design's list). Vercel's commands and `set-aws-login.ps1`'s IAM user steps go.
9. **`tools/load/**`, `tools/ops/**`, `apps/web/scripts/demo-data-target.ts`:** no project reference, `vercel.app` or `staging` site name left; the target is an argument or an environment's variable. Fix the follow-up in STATUS while there: `restore-drill-test.sh`'s case *the source may not be the target under another name* swaps `localhost` and `127.0.0.1` both ways.
10. **Tests:** `apps/web/src/release-workflows.test.ts` and `apps/web/src/files/infra-template.test.ts` follow every change above, and new cases read `app.yaml`: the trust policies name only `amplifygen3.amazonaws.com` (with the account) and only this repository's `production` environment; no `*` resource in either role but where AWS allows none other; the secret is never output.
11. **`apps/field/eas.json`:** the `preview` build profile points at `https://preview.shaktiprime.com/api/v1`, the production profile at `https://shaktiprime.com/api/v1`, and the `development` profile at the developer's own server as the field app's README says; no `vercel.app` address left.
12. **Report for ND4:** list every line of DEPLOY, INCIDENTS, files-setup, DATABASE §10 and the restore drill's documents your change makes untrue, with what it should say.

**Early check (Tier A):** once points 1, 5 and 6 are committed with their tests, push `report: nd3-release-and-infra early check` and stop. The tests to commit first: the deploy role's trust names only `repo:techaust/shakti_prime:environment:production`; the execution role's trust names only `amplifygen3.amazonaws.com` with the account; the release's steps in order with no literal project reference or role.

Files owned: `.github/workflows/release.yml`, `migrate.yml`, `load-test.yml`; `.github/actions/migrate-database/**`; `infra/aws/**`; `tools/secrets/**`, `tools/load/**`, `tools/ops/**`; `packages/db/src/backup-login.ts` and its tests; `apps/web/scripts/demo-data-target.ts`, `apps/web/src/release-workflows.test.ts`, `apps/web/src/files/infra-template.test.ts`, `apps/web/vercel.json`, `apps/web/scripts/vercel-ignore.ts` and its test; `apps/field/eas.json`.

Do not touch: `ci.yml`, `automerge.yml` and every other workflow; `apps/web/**` beyond the files above (ND2); `turbo.json` and `.env.example` (ND2); `docs/**` (ND4); `.claude/**` and `tools/pc-setup/**` (ND1).

Review checklist: only the GitHub environment `production` can take the deploy role; the app's role can reach nothing but its own secret, bucket, key, mail identity and logs; no long-lived AWS key is made anywhere; no secret reaches a command line, a log or an output; the backup runs every 6 hours with the same retention; a release cannot deploy a commit CI did not pass, or deploy twice at once.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: nd3-release-and-infra <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's decision, a missing package, a refused tool), push `report: nd3-release-and-infra blocked` with the question and stop.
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
