# Backend design: the new deployment on stack A

Date: 19-12-2026. Status: the plan of six parts approved by the owner on 19-12-2026 (DECISIONS, 19-12-2026: stack A; the owner's instruction of the same day to move the whole project to it and remove what is left of Vercel and the old stack). It belongs to Phase 7 ([phase7](phase7.md)). Governing documents: BLUEPRINT §5, §12, §17; [accounts](../runbooks/accounts.md#productions-stack-and-monthly-budget); [ADR 0022](../adr/0022-amplify-hosting-mumbai.md) and [ADR 0023](../adr/0023-secrets-manager-and-the-execution-role.md); ADR 0009 and ADR 0019 for print and files.

**Contents:** [1. Scope](#1-scope) · [2. The stack](#2-the-stack) · [3. Names the slices share](#3-names-the-slices-share) · [4. The release](#4-the-release) · [5. The trial](#5-the-trial-nd5) · [6. Slices](#6-slices) · [7. Decisions](#7-decisions) · [8. Sources](#8-sources)

## 1. Scope
**What exists:** a codebase built for Vercel functions in `bom1` beside Supabase Mumbai; every deployment deleted (DECISIONS, 17-12-2026); workflows, stacks and scripts that still name the deleted projects (STATUS, Hosted environments).

**In this design:** the web app on AWS Amplify Hosting in Mumbai; the secrets beyond Amplify's limit read from AWS Secrets Manager when an instance starts; the app's AWS access through the environment's execution role, with no stored key; releases built in GitHub Actions and deployed to Amplify through GitHub's OpenID Connect; the database copy every 6 hours; every name of Vercel and of the old stack taken out of code, tooling and the documents that describe how things are.

**Not in it:** opening any account or resource. The slices write and test workflows, templates and scripts; nothing runs against AWS, Supabase or Upstash until the trial (§5), each step of it on the owner's go-ahead.

## 2. The stack
As [accounts](../runbooks/accounts.md#productions-stack-and-monthly-budget) lists it, with these settings:

| Part | Setting |
|---|---|
| Amplify app | `shakti-prime` in `ap-south-1`, not connected to the repository (nothing deploys on a push); environments `production` and `preview`; Basic until go-live, Pro before the group's staff use it |
| Domains | `shaktiprime.com` on `production`, `preview.shaktiprime.com` on `preview`; records added by hand in Cloudflare, certificates from AWS Certificate Manager |
| Database | Supabase Pro in Mumbai, one project per environment that exists; the trial's on the organisation's Free plan |
| Secrets | one Secrets Manager secret per Amplify environment, `shakti-prime/<amplify environment>/app` ([ADR 0023](../adr/0023-secrets-manager-and-the-execution-role.md)) |
| AWS access at run time | the environment's execution role `shakti-prime-app-<amplify environment>`, permissions mode `full`; no IAM user, no access key |
| Deploys | production: the workflow `release.yml` only, through the role `shakti-prime-github-deploy` (GitHub OpenID Connect); preview: the owner from the PC, signed in as `shakti` ([DEPLOY §2](../runbooks/deploy.md#2-every-deploy)) |
| Files | `infra/aws/files.yaml` as today, with its bucket and key policies naming the execution role |
| Database copy | `infra/aws/backups.yaml`, every 6 hours, kept about 24 hours |
| Queues, cache | Upstash QStash and Redis, as today |
| Mail | SES, identity `shaktiprime.com`, sent by the execution role |
| Errors | Sentry's free plan, as today |

`BOS_ENVIRONMENT` keeps its three names: the Amplify environment `production` runs `production`, and `preview` runs `staging`, a hosted environment that is not production. There is no `dev`.

## 3. Names the slices share
Each name is fixed here once; a slice that needs another name asks the lead first.

### 3.1 The hosted marker
- `BOS_HOSTING`, a plain Amplify variable on every environment, set to `amplify`.
- `localRuntime()` (`apps/web/src/auth/deps.ts`) is false whenever `BOS_HOSTING` is set and not empty, or `AWS_LAMBDA_FUNCTION_NAME` is set and not empty (the trial records whether Amplify's compute sets it). The `VERCEL` test goes; so does every other read of `VERCEL`.
- `chromiumForRuntime()` (`apps/web/src/print/renderer.ts`) uses `@sparticuz/chromium` when `BOS_HOSTING` is `amplify`.
- `calls/simulated-incoming.ts` follows `localRuntime()`, as today.

### 3.2 The commit
- `BOS_COMMIT_SHA`, the full 40-character commit, set in the environment of the release's build step from `github.sha`.
- `next.config.ts` passes it to the server build (its `env` block), so the running app reads `process.env.BOS_COMMIT_SHA` with no run-time variable; the Sentry release name reads the same value at build.
- It replaces `VERCEL_GIT_COMMIT_SHA` in the health route, `observability/sentry-options.ts`, `next.config.ts` and the health contract (`packages/contracts/src/api/health.ts`). Anything that is not 40 hexadecimal characters reads as no commit, as today.

### 3.3 The request id
- The platform's header is `x-amz-cf-id` (CloudFront's id for the request). It wins whenever present; where it is absent (locally, in tests) a caller's `x-request-id` is taken if safe, as today.
- `SAFE_ID` in `apps/web/src/request-id.ts` admits `=`, which CloudFront's ids end with; the length limit stays 128.
- `x-vercel-id` goes from `request-id.ts`, `auth/mobile-sign-in.ts`, `actions/support.ts`, the Realtime handlers and their tests.
- The trial records a real id and that a caller's own `x-amz-cf-id` never reaches the app.

### 3.4 The visitor's address
The rule does not change: better-auth takes `X-Forwarded-For` only when it holds exactly one address (`apps/web/src/auth/client-address.ts`). Comments name the platform, not Vercel. The trial records what Amplify sends; if it is a chain, slice ND6 trusts CloudFront's published ranges for the last hop and nothing else.

### 3.5 The secrets loader ([ADR 0023](../adr/0023-secrets-manager-and-the-execution-role.md))
- **Where:** `apps/web/src/config/hosted-secrets.ts`, `loadHostedSecrets(env, read)`; `read` is the Secrets Manager call, injected so tests need no AWS.
- **When:** first in `register()` (`src/instrumentation.ts`), in the Node runtime, only when `hostedRuntime()` is true, before `assertProductionConfig()`. Every instance does it once at start, the proxy's included. Nothing reads a secret at import time, so every module sees the loaded values.
- **The proxy is a server of its own:** Amplify's adapter packs `apps/web/src/proxy.ts` apart from the app, and that server starts, reads the secret and answers for itself. Every page, API call, webhook delivery and job passes through it with its body, so that a shut site is shut for all of them (`apps/web/src/site-shut.ts`); only the build's static files do not. The load test's first run on the hosted site measures what that costs ([load test §1](../04-architecture-appendix/load-test.md#1-what-it-measures)): the time is inside the network baseline, whose health address passes the proxy too, so it is read there and not in the interactions.
- **Which secret:** `BOS_SECRETS_ARN`, a plain Amplify variable, the secret's full ARN; the region is the ARN's own. Unset on a hosted runtime, nothing is loaded and `productionConfigProblems()` names what is missing.
- **Its value:** one JSON object whose keys match `^[A-Z][A-Z0-9_]*$` and whose values are strings.
- **Fails closed:** the instance refuses to start when the secret cannot be read within 5 seconds (the SDK's own retries included), when its value is not such an object, when it holds a refused key, or when a key it holds is already set and not empty in the environment (each value lives in one place).
- **Refused keys:** `BOS_ENVIRONMENT`, `BOS_HOSTING`, `BOS_SECRETS_ARN`, `BOS_COMMIT_SHA`, anything starting `NEXT_`, `NODE_` or `AWS_`, and every name in the plain list (§3.6). `BOS_JWT_CURRENT_KEY` and `BOS_JWT_NEXT_KEY` are secrets and belong in it.
- **Logs:** one line with the number of values loaded; never a name with a value, never a value.
- **Credentials:** the SDK's default chain, which on Amplify is the execution role. The client is `@aws-sdk/client-secrets-manager` on the same 3.x line as the app's other AWS clients (the owner's go-ahead, §7).
- **Rotation:** change the secret's value, then deploy again; instances read it only at start.
- `DATABASE_CA_CERT` and the key pairs (`MOBILE_JWT_*`, `BOS_JWT_*`, `FCM_PRIVATE_KEY`) live in the secret, which holds up to 64 KB, so no value moves into a file.

### 3.6 What stays a plain Amplify variable
Every value the browser, the proxy or the build reads, and the switches; together they stay under 3 KB, a margin under Amplify's 4 KB for an environment. `AMPLIFY_VARIABLES` in `apps/web/src/config/hosted-secrets.ts` lists them, and a test fails when a name in `.env.example` is in neither that list nor the secret's documented set.

`BOS_ENVIRONMENT`, `BOS_HOSTING`, `BOS_SECRETS_ARN`, `BETTER_AUTH_URL`, `MAILER`, `SES_FROM`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `TURNSTILE_SITE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SCREEN_POP_TRANSPORT`, the file and map values `proxy.ts` reads, `QSTASH_URL`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`, `WHATSAPP_GRAPH_VERSION`, the Sarvam model names, the feature switches (`KNOWLEDGE_TRANSCRIBE`, `CALL_TRANSCRIBE`, `WHATSAPP_MEDIA_RETENTION`, `WHATSAPP_MEDIA_ORPHAN_SWEEP`), `EXOTEL_RECORDING_HOSTS`, `OCR_LANG_PATH`. Every other value is in the secret.

### 3.7 IAM, in `infra/aws/app.yaml` (new)
- **The execution role** `shakti-prime-app-<amplify environment>`: trusted by `amplifygen3.amazonaws.com` with `aws:SourceAccount` set to the account. It may read the one secret (`secretsmanager:GetSecretValue`); read and write the files bucket's objects and use its key as `files.yaml`'s IAM user may today; send mail from `shaktiprime.com` through SES (`ses:SendEmail` on the identity, with the sender address as a condition); and write its own logs. Nothing else.
- **The secret** `shakti-prime/<amplify environment>/app`, made empty by the template, encrypted with the account's Secrets Manager key; its values set by the owner's script (`tools/secrets/`, a hidden prompt, never a command-line argument).
- **The deploy role** `shakti-prime-github-deploy`: trusted by GitHub's OpenID Connect provider (`token.actions.githubusercontent.com`, audience `sts.amazonaws.com`) only for `repo:techaust/shakti_prime:environment:production`. It may download the `production` environment's variables and create and read deployments of that environment of the app `shakti-prime`, and nothing else. The provider is made by the template unless a parameter names one that exists.
- `files.yaml` loses its IAM user and access key; its bucket and key policies take the execution role's ARN as a parameter.

### 3.8 `apps/web/amplify.jsonc` (new)
```
{
  "name": "shakti-prime",
  "deploy": {
    "install": "pnpm install --frozen-lockfile",
    "build": "npx @aws-amplifygen3/adapter-nextjs",
    "output_directory": ".amplify"
  },
  "env": { "production": {}, "preview": {} }
}
```
No `backend` block: Supabase is the database, and a `backend` block would make Amplify create its own. The release builds in GitHub Actions and deploys the prebuilt output (§4), so Amplify never runs `install`. Node 24 is `.node-version`'s; pnpm's `allowBuilds` is in `pnpm-workspace.yaml` already.

### 3.9 The database copy every 6 hours
`backups.yaml`'s schedule becomes `cron(23 0/6 * * ? *)` (00:23, 06:23, 12:23 and 18:23 UTC), each copy kept about 24 hours as today. The Supabase project's reference becomes a stack parameter, never a literal; `packages/db/src/backup-login.ts` reads it from its caller. `docs/05-database.md` §10 and INCIDENTS §6 say "the newest copy" within 7 hours, no longer 25.

## 4. The release
`release.yml`, started and approved by the owner, in four jobs one after another, under one workflow-level `concurrency` group, `production`, with `cancel-in-progress: false`. Every job after the first runs in the GitHub environment `production`, and only the two that run no package code may ask for GitHub's OpenID Connect token (`id-token: write`), so no installed package can take the deploy role; the build needs no database, so production is migrated only once the build exists (the lead's call on [ND3's review](../runs/phase7/nd3-release-and-infra.md#review), M2 and M4).
1. **Check:** CI passed on `main`'s commit; no environment, no secret.
2. **Variables:** `main` is still the commit; sign in to AWS with `aws-actions/configure-aws-credentials`, pinned by commit, with the role in the environment's variable `AWS_DEPLOY_ROLE_ARN`, region `ap-south-1`; the AWS CLI 2.39.4 or later, installed from AWS's archive with its signature checked, since the runner's own may be older; `aws amplifygen3 var download --env production` in `apps/web`, the downloaded file kept for the build. No `pnpm`, `npx` or package of the repository runs in this job.
3. **Build, then migrate** (no `id-token`): `pnpm install --frozen-lockfile`, the packages laid flat for this job alone (`pnpm_config_node_linker: hoisted`), since the adapter packs a package only from the top of `node_modules` and Amplify leaves every link out; the kept variables; the OCR model (`tools/release/ocr-model.sh`); `pnpm exec adapter-nextjs build` (`@aws-amplifygen3/adapter-nextjs`, a dev dependency of `apps/web` at an exact version) with `BOS_COMMIT_SHA` and, for source maps, the environment's secret `SENTRY_AUTH_TOKEN`, after whose upload the server's maps are taken out (`apps/web/src/server-maps.ts`); `scripts/packed-build.ts`, which writes the server's size, its ten largest parts and what is left of Amplify's 250 MB into the log, and refuses a server that lacks Chromium, its fonts, the PDF reader, the OCR's engine or its language file; the build kept for the deploy; then, last, `.github/actions/migrate-database` against production's Supabase project, whose reference is the environment's variable `SUPABASE_PROJECT_REF` (no literal in the workflow). A failed install or build leaves the database as it was. `release-build.yml` makes the same build before a release does, on a pull request that changes what it is made of and once a day on `main`, starts what was packed and prints a document with it.
4. **Deploy:** sign in to AWS again and the same checked CLI; `aws amplifygen3 deploy --env production --prebuilt` on the kept build, with no package of the repository run; tag the commit `release-<run number>`; wait up to 20 minutes for `https://shaktiprime.com/api/v1/health` to name the commit and `/api/v1/health/ready` to answer ready; a failure says to roll back in Amplify (INCIDENTS).

`migrate.yml` keeps its manual start and its approval, with the choices `production` and `preview`. `load-test.yml` takes the site's address from an input, so it runs against `preview` once one exists. `apps/web/vercel.json` and `apps/web/scripts/vercel-ignore.ts` go: nothing deploys outside the release.

## 5. The trial (ND5)
After ND2 and ND3 merge, each step on the owner's go-ahead (the handover's §4): the owner updates the AWS CLI and signs in with `aws login --profile shakti` as an admin user; an Amplify app `shakti-prime-trial` in `ap-south-1` on Basic; a Supabase test project in Mumbai on the organisation's Free plan, migrated and seeded; `app.yaml` for `preview`; one deploy to `preview` from the PC. It passes when each line below is recorded in the trial's own record, `amplify-trial.md` in the architecture appendix (made by ND5):

| Check | Passes when |
|---|---|
| Start-up | the instance loads the secret through the role and starts; with the role's read taken away it refuses to start |
| `after()` | the sign-in mail and an error report sent from `after()` arrive after the response |
| Chromium | a quotation prints as a PDF of the expected pages |
| OCR | a test identity document is stored masked |
| Request id | a log line carries `x-amz-cf-id`; a caller's own `x-amz-cf-id` is not what the app reads |
| Visitor's address | what `X-Forwarded-For` holds, written down; ND6 follows only if it is a chain |
| Marker | whether `AWS_LAMBDA_FUNCTION_NAME` is set at run time |
| Build | the vCPU-hours of one build and the deploy's time |
| Deploy again | production's current deployment starts again with a changed secret, without a new build; if Amplify has no such action, a follow-up gives the release a way to deploy a `release-*` tag's build again |

The trial app is deleted on the owner's yes afterwards. Production waits for its own go-ahead, on Pro.

## 6. Slices
Each file belongs to one slice. The run files are in [runs/phase7](../runs/phase7/readme.md).

| Slice | Owns | Tier | Needs |
|---|---|---|---|
| ND1 Tooling clean-up | `.mcp.json`, `.claude/tooling.json`, `.claude/hooks/tooling-check.mjs`, `.claude/skills/vercel-cli-with-tokens/`, `skills-lock.json`, `.claude/agents/slice-builder.md`'s Vercel lines, `tools/pc-setup/**`, `tools/integration/check-doc-links.py` | B | — |
| ND2 The Amplify runtime and the secrets loader | `apps/web/**` but ND3's files, `packages/contracts/src/api/health.ts`, `packages/domain/src/ports/logger.ts`, `turbo.json`, `.env.example`, `apps/web/amplify.jsonc` | A | the owner's yes for the package (§7) |
| ND3 The release and the infrastructure | `.github/workflows/release.yml`, `migrate.yml`, `load-test.yml`, `.github/actions/migrate-database`, `infra/aws/**`, `tools/secrets/**`, `tools/load/**`, `tools/ops/**`, `packages/db/src/backup-login.ts`, `apps/web/scripts/demo-data-target.ts`, `apps/web/src/release-workflows.test.ts`, `apps/web/src/files/infra-template.test.ts`, `apps/web/vercel.json`, `apps/web/scripts/vercel-ignore.ts` and its test, `apps/field/eas.json` | A | — |
| ND4 The documents | `docs/**` but history, `CLAUDE.md`, `AGENTS.md`, `README.md`, the `migrate-hosted` skill | B | ND2 and ND3 merged |
| ND5 The trial | its record, `amplify-trial.md` in the architecture appendix | — | ND2, ND3; the owner's go-ahead per step |
| ND6 The address rule | `apps/web/src/auth/client-address.ts` and its tests | A | the trial, and only if the header is a chain |

They merge in the order ND1, ND2, ND3, ND4. ND2 and ND3 change checks files (`turbo.json`, `.github/`), so each waits for the owner's `checks-ok`.

## 7. Decisions
1. **The execution role in place of an access key** (the lead's call, recorded in [ADR 0023](../adr/0023-secrets-manager-and-the-execution-role.md)): AWS's pages on Amplify's permissions and on moving an app give each environment a role of its own, with the full mode for services no integration covers; it hands the app short-lived credentials, so no key is stored anywhere. The access key the handover of 19-12-2026 planned is not made.
2. **For the owner: the package `@aws-sdk/client-secrets-manager`** in `apps/web`, on the 3.x line of its other AWS clients. Recommended: yes. Without it the loader would sign its own call and fetch the role's credentials by hand, as `backup-login.ts` signs one call, which is more code to get wrong at start-up.

## 8. Sources
AWS's pages read on 19-12-2026, under `docs.aws.amazon.com/amplify/latest/userguide/`: `add-IAM-roles.html` (permission modes), `migrate-app.html` (the execution role), `integrations.md`, `environment-variables.md`, `environment-secrets.md`, `yml-specification-syntax.md`, `build-with-amplifygen3-github-actions.md`, `ssr-amplify-support.html`, `troubleshooting-SSR.html`, `quotas-chapter.md`, `custom-domains.md`, `using-access-logs.md`, `pricing.md`. Read them again before relying on a detail.
