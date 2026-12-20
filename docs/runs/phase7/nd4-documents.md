# ND4 The documents (the new deployment)

| | |
|---|---|
| Branch | `feat/nd4-documents` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 4 (seats protocol v2.1): the inventory now (a `brief` lane), the build once ND2 and ND3 have merged; the lead integrates on the PC |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the runbooks the owner follows for production |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026; inventory and build by seat 4, Opus 5.5 at high, on the seat's own account (19-12-2026), the same at the done report (19-12-2026) |
| State | built; for review |
| Next step | review (seat 1), then the lead's integration after ND2 and ND3 |

## Brief
Make every document that says how things are true for stack A, as [the design](../../03-roadmap-appendix/new-deployment.md) and [ADR 0022](../../adr/0022-amplify-hosting-mumbai.md) and [ADR 0023](../../adr/0023-secrets-manager-and-the-execution-role.md) fix it, and for what ND1, ND2 and ND3 changed. Points settled here:

1. **Scope:** `docs/**` except history; `CLAUDE.md`, `AGENTS.md`, `README.md`; the `migrate-hosted` skill (`.claude/skills/migrate-hosted/`), rewritten for stack A and still marked "not in use" until the deployment exists.
2. **History stays as written:** `CHANGELOG.md`, `docs/runs/**`, `docs/14-reviews/**`, the bodies of ADRs (a replaced one gets only its status line, already done for 0009 and 0019), and dated rows of `docs/11-decisions.md`.
3. **The documents to rewrite** at least: `docs/runbooks/deploy.md` (the first deploy per environment on Amplify, the secret and the plain variables, the release, the rotation of a secret), `incidents.md` (rolling back in Amplify; §6's copy within 7 hours), `files-setup.md`, `tooling.md`, `accounts.md` (the services in use once opened stay the owner's to record), the blueprint's hosting lines (§5, §12, §17), `04-architecture.md` and its appendices (print, the runtime), `05-database.md` §10 (every 6 hours), `07-security.md` §2 (the address and the request id), `00-start-here.md`, and CLAUDE.md's lines on the deployment region, the hosted runtime and the commands.
4. **Edits by hand, in single targeted lines;** no change-log wording ("now", "no longer", "replaced"): each line says how things are. Run `python tools/integration/check-doc-links.py` to bad 0.
5. **The inventory first (the `brief` lane):** under "Inventory" below, list every line of the documents in scope that names Vercel, `bom1`, `vercel.app`, dev or staging as hosted environments, a deleted project's reference, an IAM user's access key for the app, or the daily copy, grouped by document, each with the line number and what it should say; take the three ND reports' lists in once they exist. Commit `brief: nd4-documents drafted` and push; change no other file.

**Early check (Tier B):** once DEPLOY and INCIDENTS are rewritten, push `report: nd4-documents early check` and stop.

Files owned: the documents in point 1.

Do not touch: anything under history (point 2); code, workflows, templates and tooling (ND1 to ND3).

Review checklist: a reader following DEPLOY from nothing reaches a running production on stack A without a step that names Vercel or a deleted project; every name matches the design's §3; no secret in any document; the link check reports bad 0.

## Inventory
Drafted 19-12-2026 by seat 4 (brief lane), on this branch at `5ddf70bec` (`main` `956d810f0` and the design): the line numbers are that commit's. Found with `grep -nEi` for Vercel, `bom1`, `vercel.app`, `x-vercel-id`, `VERCEL_*`, the three deleted project refs, `dev`, `staging`, access keys, IAM users, "daily", "once a day", "25 hours" and "00:23" over every file in scope, then each hit read in place. The three ND reports do not exist yet (their branches stand at the design's commit): take their lists in once they do, and check every line number again after `main` is merged in.

**Conventions every line below follows** (each lead to confirm):
- **C1, the environments.** Two Amplify environments: `production` (`https://shaktiprime.com`, `BOS_ENVIRONMENT=production`) and `preview` (`https://preview.shaktiprime.com`, `BOS_ENVIRONMENT=staging`), and no `dev` (design §2). A line that says "dev and staging" or "staging" as a place says "preview"; `staging` stays only as preview's `BOS_ENVIRONMENT` value and Sentry's environment name. The code still accepts `dev` (`BOS_ENVIRONMENTS` in `apps/web/src/auth/deps.ts`, `HOSTED_ENVIRONMENTS` in `apps/web/src/workers/qstash-schedules.ts`), so a line quoting those lists keeps all three names.
- **C2, the "Nothing is deployed" banners** (13 of them, listed per document): one sentence each, "Nothing is deployed yet: the new deployment is stack A (DECISIONS, 19-12-2026; the design, with links), and no account of it is opened before the owner's go-ahead, the trial (ND5) first." The sentences that say a document "describes the previous stack" or "what the code is built for, not what runs" go, since after ND2 and ND3 the code is built for stack A.
- **C3, where a value lives.** "In Vercel" becomes either "a plain Amplify variable" (the names of design §3.6, `AMPLIFY_VARIABLES` in ND2's `apps/web/src/config/hosted-secrets.ts`) or "the environment's secret `shakti-prime/<amplify environment>/app`" (every other name). "Redeploy" becomes "deploy again": instances read the secret only at start (design §3.5); for production that is a release.
- **C4, the app's AWS access.** The execution role `shakti-prime-app-<amplify environment>`; no IAM user, no access key, no `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY` anywhere ([ADR 0023](../../adr/0023-secrets-manager-and-the-execution-role.md)).
- **C5, the copy.** Every 6 hours (`cron(23 0/6 * * ? *)`: 00:23, 06:23, 12:23 and 18:23 UTC), each copy kept about 24 hours; "the newest copy within 7 hours" (design §3.9); RPO about 6 hours, as `restore-drill.md` line 3 and DATABASE line 1039 already say.
- **C6, the logs and the console.** "Vercel › Logs" becomes "the environment's runtime log (CloudWatch Logs, opened from the Amplify console)"; the console's exact labels are written from the trial's record (ND5), not guessed.
- **C7, records stay.** A dated run record, a measured result, a closed phase's design and a "Done" row say what happened where it happened, and are left as written (point 2's rule, extended to them; listed at the end of each group as "left").

**Open points found while listing** (for the lead before the build):
1. **The copy's lateness threshold.** `BACKUP_LATE_HOURS = 25` in `apps/web/src/workers/backup-age.ts` (ND2's file; also the comment in `apps/web/src/workers/jobs-check.ts` line 56). Neither ND2's nor ND3's brief lowers it to match the 6-hour schedule, so `late` would fire only after four missed copies. The documents follow the code: DEPLOY 129, INCIDENTS 150, DATABASE 1029, API 148 say "older than <BACKUP_LATE_HOURS> hours". Recommended: a point for ND2 setting it to 7, then the documents say 7.
2. **How preview is deployed.** The design deploys only production, by the release (§4); preview gets "one deploy from the PC" in the trial (§5). DEPLOY §2 needs a standing way: recommended, by hand from the owner's PC (`aws amplifygen3 deploy --env preview --prebuilt` after the same build), each time on the owner's go-ahead.
3. **The release's readiness address.** Design §4 step 7 says `/api/v1/ready`; the route is `/api/v1/health/ready` (DEPLOY 163, API §3). The documents use `/api/v1/health/ready`; ND3's `release.yml` should too.
4. **The release's checks before approval.** DEPLOY 202 says the release checks staging was migrated from the commit and serves it; design §4 step 1 checks only that CI passed. DEPLOY follows ND3's `release.yml`.
5. **The two AWS stacks' order.** `files.yaml` takes the execution role's ARN (design §3.7) and `app.yaml` takes the files stack's outputs (ND3 point 5); files-setup and DEPLOY step 9 follow the order ND3's report gives, and the SES permission moves from `files.yaml` to the execution role (design §3.7), so files-setup §4 and §7 follow ND3's parameters too.
6. **`files.yaml`'s read-only user** (`ReadOnlyUserName`, default `claude-shakti`, deleted 17-12-2026): files-setup lines 12 and 23 follow ND3's template.
7. **STATUS.** `docs/10-status.md` is replaced by the `end-session` skill; recommended that ND4 leaves it and the lead's end-session takes its lines (listed below for that).
8. **The exit-gate rows marked Done on deleted environments** (exit-gate-actions rows 1, 6, 7, 8): reopen for stack A, or leave as records with a new row each. The owner's call; listed below.

### docs/runbooks/deploy.md (rewritten whole, point 3; every line below changes)
| Line | Now | On stack A |
|---|---|---|
| 3 | banner: "the previous stack (Vercel, …)", "Run none of them as written" | C2; the steps are stack A's and wait for the owner's go-ahead per account |
| 8 | "its GitHub environment, deploy hook, branch rule and backup" | its GitHub environment (variables `SUPABASE_PROJECT_REF`, `AWS_DEPLOY_ROLE_ARN`), the deploy role `shakti-prime-github-deploy`, the branch rule and the backup |
| 14 | once for `dev`, once for `staging`, once for `production` | once for `preview` and once for `production`; `<env>` is the Amplify environment's name |
| 23 | "the daily backup's login"; "dev and staging keep it without one" | the production copy's login (every 6 hours, C5); preview keeps it without a password |
| 26 to 28 | dev's and staging's secrets as repository secrets suffixed `_DEV`, `_STAGING`; `<NAME>_<ENV>` | preview's migration secrets in the GitHub environment `preview`, its project reference in that environment's variable `SUPABASE_PROJECT_REF` (ND3 point 2; names from ND3's report); no suffixed repository secret |
| 32 | a. delete the environment `Production` that Vercel made | goes |
| 35 | d. the script also sets "production's Vercel secrets of step 11" and `VERCEL_DEPLOY_HOOK_PRODUCTION` | the environment's six database secrets and `SENTRY_AUTH_TOKEN` as secrets, `SUPABASE_PROJECT_REF` and `AWS_DEPLOY_ROLE_ARN` as variables (design §4), by ND3's script; no deploy hook |
| 40 | Turnstile hostname "for example `shakti-prime-dev.vercel.app`" | `preview.shaktiprime.com` (production `shaktiprime.com`) |
| 41 | "dev and staging one in five" | preview (`staging`) one in five |
| 45, 59, 69, 82 | "three times, once with each environment" | twice, once for `production` and once for `staging` |
| 46, 60, 70, 83 | rule names and environments `… (dev)`, `dev` | `… (production)` and `… (staging)`; environments `production` and `staging` |
| 96 | "dev and staging check nothing in" | preview checks nothing in |
| 97 | "dev and staging are checked by hand" | preview is checked by hand |
| 98 | files-setup §1 to §3 "for the bucket, the key and the app user" | files-setup for the files stack and `infra/aws/app.yaml` (the execution role, the secret `shakti-prime/<env>/app`, and for production the deploy role); browsers upload from `https://shaktiprime.com` (preview `https://preview.shaktiprime.com`) |
| 99 | backup stack: "whose app user it lets list the copies", `ProjectRef`, `AppUserName` `shakti-prime-production-app`, "once a day at 00:23 UTC", "the Vercel variable `BACKUP_BUCKET`" | the execution role `shakti-prime-app-production` lists the copies; the project's reference and the role are stack parameters (ND3's names), never a literal; every 6 hours (C5); `BACKUP_BUCKET` lives where C3 puts it |
| 101 | "install the AWS command line, version 2 … `aws login` as the account's administrator" | the AWS CLI 2.39.4 or later (ND1's pc-setup step), signed in with `aws login --profile shakti` as an admin user (design §5) |
| 104 | step 10 "Vercel project `shakti-prime-<env>` … pinned to `bom1`" | the Amplify app `shakti-prime` in `ap-south-1`, not connected to the repository, environments `production` and `preview`, Basic until go-live and Pro before staff use it, `apps/web/amplify.jsonc`; domains `shaktiprime.com` and `preview.shaktiprime.com`, records added by hand in Cloudflare, certificates from AWS Certificate Manager (design §2) |
| 105 | "Dev and staging build every push to `main`" | nothing deploys on a push: production by the release only, preview as open point 2 |
| 106 | the Ignored Build Step, `vercel.json`, `vercel-ignore.ts` | goes; the release is the only path to production, and the deploy role is trusted only for the GitHub environment `production` (design §3.7) |
| 107 | "On each of the three projects … System Environment Variables" | goes |
| 108 | the deploy hook | goes; the deploy role's ARN is the environment's variable `AWS_DEPLOY_ROLE_ARN` |
| 109 | cancelled production deployments; the anonymous `git ls-remote` | goes |
| 110 | step 11 "Vercel variables … mark each … Sensitive" | the plain Amplify variables of design §3.6 with `aws amplifygen3 var set --env <env>` (ND3's script, which refuses over 3 KB), every other value in the secret (ND3's hidden-prompt script, `put-secret-value`); `BOS_HOSTING=amplify` and `BOS_SECRETS_ARN` (the secret's full ARN) are plain. Each bullet 111 to 133 keeps its meaning and names where its value lives (C3) |
| 114 | "dev and staging take the sandboxes' values" | preview takes the sandboxes' values |
| 121 | `release` (`VERCEL_GIT_COMMIT_SHA`) | `release` (`BOS_COMMIT_SHA`, set by the release's build step, design §3.2) |
| 122 | `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` "upload source maps at build time" | the release's build step takes `SENTRY_AUTH_TOKEN` from the environment's secret (design §4 step 5); `SENTRY_ORG` and `SENTRY_PROJECT` where ND3's `release.yml` sets them |
| 124 | "dev and staging start without them" | preview starts without them |
| 126 | `BOS_ENVIRONMENT`: `dev`, `staging` or `production`, "Vercel's production target", "on Vercel makes the deployment refuse to start" | `production` on `production`, `staging` on `preview` (C1); `local` is refused whenever `BOS_HOSTING` or `AWS_LAMBDA_FUNCTION_NAME` is set (design §3.1) |
| 127 | "dev and staging may set `log`" | preview may set `log` |
| 128 | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`; link `#3-put-the-values-in-vercel` | `FILES_BUCKET` and `FILES_KMS_KEY_ID` from the files stack; no AWS key or `AWS_*` value (C4; `AWS_` names are refused in the secret); the link follows files-setup's new heading |
| 129 | "with the files stack's access key"; "older than 25 hours" | with the execution role; the threshold per open point 1 |
| 132 | printing: "`maxDuration` of 60 seconds … 2 GB under Fluid compute", "the serverless Chromium" | the render route on Amplify's compute: `chromiumForRuntime()` uses `@sparticuz/chromium` when `BOS_HOSTING=amplify` (design §3.1); its time limit and memory as ND2's report and the trial's Chromium check (ND5) give them |
| 134 | "lists the problems in its runtime log" | first the instance loads the secret and refuses to start when it cannot (design §3.5, the cases listed there), then the configuration check as today |
| 141 | "the owner's standing go-ahead for dev and staging"; "Always dev first, then staging" | no standing go-ahead (17-12-2026): each run on the owner's go-ahead; preview first, then production by a release |
| 143 | "Vercel deploys the merge commit to every project within minutes" | nothing deploys on a merge; an environment changes only when it is deployed, so its migration runs before its deploy |
| 144, 147, 158 | "Migrate dev", `environment=dev`, `inputs[environment]=dev` | "Migrate preview", `environment=preview` |
| 162 | "Never go on to staging after a red dev run" | never go on to production after a red preview run |
| 163 | "Check dev. In the Vercel project, the deployment … is **Ready**" | check preview: its deployment of the commit is live (labels per C6) and `/api/v1/health` names the commit |
| 164 | "Migrate and check staging" | goes (production is step 10) |
| 166 | `BOS_ENVIRONMENT` is `dev`, `staging` or `production` | keeps the code's three names (C1); preview's schedules carry `-staging` |
| 188 | "on dev and then on staging"; "the standing go-ahead covers migrations, redeploys and health checks only" | on preview and then on production; no standing go-ahead |
| 200 | "once staging runs the commit to release" | once preview runs it and its checks passed |
| 202 | the run checks staging was migrated from the commit and serves it | what ND3's `release.yml` checks (open point 4) |
| 204 | "starts the deploy hook, waits … (stopping at once if production serves a commit no release tag names …)" | design §4 steps 2 to 7: migrate; sign in to AWS by the deploy role through GitHub's OpenID Connect; the AWS CLI 2.39.4 or later, signature checked; `aws amplifygen3 var download --env production` and `npx @aws-amplifygen3/adapter-nextjs` with `BOS_COMMIT_SHA`; `aws amplifygen3 deploy --env production --prebuilt` in one `concurrency` group; tag `release-<run number>`; wait up to 20 minutes for health to name the commit and readiness (open point 3) |
| 205 | "After an Instant Rollback in Vercel … Undo Rollback … Promote" | goes; INCIDENTS §4 holds Amplify's rollback, and whether it holds the domain afterwards is written from the trial |
| 206 | "no migration a release has not checked against staging" | no migration a release has not applied (the newest `release-<number>` tag's code) |
| 217 | "the value of Vercel's `DATABASE_URL_AUTH`" | the value in the environment's secret |
| 218 | "the environment's values in Vercel (a value marked Sensitive cannot be shown again …)" | the values in the environment's secret, from where the owner keeps them (the vault) |
| 234 | `https://shakti-prime-dev.vercel.app` or `…-staging.vercel.app`; "the production project's own `vercel.app` address is protected" | `https://preview.shaktiprime.com` or `https://shaktiprime.com`; the Amplify default domain is not used |
| 256 | "the environment's GitHub secrets (`<NAME>_<ENV>`, or for production the `production` environment's own)" | the GitHub environment's own secrets (`preview` or `production`) |
| 258 | "update the passwords inside `DATABASE_URL`, … in Vercel" | in the environment's secret (ND3's script) |
| 259 | "redeploy" | deploy again (C3) |
| 260 | "nothing in GitHub or Vercel holds it" | nothing in GitHub, Amplify or the app's secret holds it |
| 261 | "update both variables in Vercel and redeploy" | in the environment's secret, then deploy again |
| 263 to 265 | "straight into Vercel as `BOS_JWT_NEXT_KEY` and redeploy"; "redeploy" twice | into the environment's secret (`BOS_JWT_*` belong in it, design §3.5), deploying again after each step |
| 266 | "AWS access key of the app user: files-setup §5" | goes (C4); in its place, the secret's value: change it, then deploy again (design §3.5) |

### docs/runbooks/incidents.md (point 3: rolling back in Amplify; §6's copy within 7 hours)
| Line | Now | On stack A |
|---|---|---|
| 14 | "run on dev and staging with sandbox accounts" | run on preview with sandbox accounts, once it exists |
| 69 | "In Vercel, open the project (`shakti-prime-dev` or `shakti-prime-staging`) › **Deployments** … **Ready**" | in the Amplify console, the app `shakti-prime` › the environment (`preview` or `production`) › its deployments (C6); a deployment that refuses to start names the missing values, or the secret it could not load, in its runtime log |
| 70 | "In Vercel › **Logs**" | the environment's runtime log (C6) |
| 71 | "fixed in Vercel's variables, then the deployment is redeployed"; "A database check down on dev or staging is most often a paused project" | fixed in the plain variables or the secret (C3), then deployed again; a database down on a project of the Free plan (the trial's) is most often a paused project |
| 79 | link `files-setup.md#3-put-the-values-in-vercel` | files-setup's new heading |
| 94 | "In Vercel … **Instant Rollback** (or **Promote**)" | roll back in Amplify: deploy the last release's build again (console labels per C6, from the trial) |
| 95 | "Dev and staging: Vercel deploys every merge to `main` to both projects" | preview: nothing replaces a rollback until the next deploy |
| 96 | "Vercel gives the production domain to no new deployment … **Undo Rollback** … *Use project's Ignore Build Step*" | production stands on the rollback until the next release; the release's own wait message names this section (ND3); the Vercel-only steps go |
| 100 | "for the AWS access key, files-setup §5" | goes (C4) |
| 103 | "the copy made once a day and kept about 24 hours" | the copy made every 6 hours, the newest within 7 hours, each kept about 24 hours (C5) |
| 104 | "production's app user cannot list the bucket" | the execution role `shakti-prime-app-production` cannot list the bucket (the backup stack's policy for it, name from ND3) |
| 109 | the project "(`shakti-prime-dev` or `shakti-prime-staging`)" | the project on the organisation's Free plan (the trial's); a Pro project does not pause |
| 117, 156, 210, 237 | "In Vercel › **Logs**", "Sentry and Vercel › **Logs**" | the environment's runtime log (C6) |
| 150 | "`late` (the newest copy is older than 25 hours)" | open point 1 |

### docs/runbooks/files-setup.md (point 3)
| Line | Now | On stack A |
|---|---|---|
| 3 | banner; "an app user that may send from it is made again" | C2; the execution role sends from it (design §2) |
| 5 | "once for dev and once for staging"; "nothing is made by hand except the app user's access key" | once for `preview` and once for `production`; nothing is made by hand |
| 7, 22 | `<env>` (`dev`, `staging` or `production`); `EnvironmentName` the same | `preview` or `production` (ND3's values) |
| 8 | uploads "only from `https://shakti-prime-<env>.vercel.app`" | only from `https://preview.shaktiprime.com` (production `https://shaktiprime.com`, ND3 point 6) |
| 11 | "the IAM user `shakti-prime-<env>-app`" | the bucket and key policies name the execution role `shakti-prime-app-<env>` by its ARN (a parameter); no IAM user |
| 12, 23 | the read-only user `claude-shakti` | open point 6 |
| 14 | backup stack "once a day", "lets this stack's app user `shakti-prime-production-app` list", "the backup stack names its app user" | every 6 hours (C5); the execution role `shakti-prime-app-production` lists; the backup stack names the role |
| 20 | "for example `shakti-prime-dev-files`" | `shakti-prime-preview-files` |
| 24, 50 to 54 | `SesIdentity`, `SesFromAddress`; §4 | open point 5 |
| 29 | Outputs "`FilesBucket`, `FilesKmsKeyId` and `AppUserName`" | the outputs ND3's template keeps (no user) |
| 31 to 35 | §2 "Make the app user's access key" | goes; in its place the app stack (`infra/aws/app.yaml`, design §3.7) with ND3's parameters, in the order of open point 5 |
| 37 to 46 | §3 "Put the values in Vercel": the Vercel project, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, **Redeploy** | "Put the values in the environment": `FILES_BUCKET` and `FILES_KMS_KEY_ID` where C3 puts them, no AWS key (C4), then deploy again; the heading's anchor changes (links: INCIDENTS 79, DEPLOY 128) |
| 54 | "In Vercel add `SES_FROM` … change `MAILER` … redeploy" | `SES_FROM` and `MAILER` are plain Amplify variables (§3.6); deploy again |
| 56, 57 | §5 "Rotating the access key" | goes (anchor linked from DEPLOY 266 and INCIDENTS 100) |
| 63 | "keeps `MAILER=log` on dev and staging" | on preview |
| 73 | "into Vercel as `SES_FROM`" | the plain Amplify variable `SES_FROM` |

### docs/runbooks/tooling.md (point 3; ND1's report adds its own list)
| Line | Now | On stack A |
|---|---|---|
| 3 | "Last reviewed 07-10-2026" | the rewrite's date |
| 8 | "the vendored `vercel-agent-skills`" | the five kept Vercel coding skills (ND1 point 2) |
| 19 | the `vercel` MCP row | goes (ND1 point 1) |
| 21 | `vercel-agent-skills` "without `vercel-optimize`" | the five kept skills by name; `vercel-cli-with-tokens` and `vercel-optimize` are not installed (ND1) |
| 24, 34 | `aws-mcp` through the read-only IAM user `claude-shakti` (deleted); `set-aws-login.ps1` "saves and tests a new access key" | how ND1's report says `aws-mcp` signs in; `set-aws-login.ps1`'s IAM user steps are gone (ND3 point 8); the note names `aws amplifygen3`'s need of the AWS CLI 2.39.4 or later |
| 35 | "Supabase, Upstash and Vercel hold no project … until the new stack is chosen" | Supabase and Upstash hold no project of the BOS until stack A's accounts open; Vercel has no tool in the project (ND1) |

### docs/runbooks/accounts.md (the services, once opened, stay the owner's to record)
| Line | Now | On stack A |
|---|---|---|
| 3 | banner | C2 |
| 8 | "each is opened on the owner's go-ahead once the new deployment's design and its ADRs are approved" | each is opened on the owner's go-ahead, the trial first (design §5) |
| 27 | "The code is built for these services today" | goes: the previous plan stays for comparison only |
| 50 | "The `_DEV` and `_STAGING` repository secrets … still exist and open nothing" | add that no workflow reads them (ND3); deleting them is the owner's (STATUS) |
| 52 | "No IAM user is left, so nothing can send until one is made" | nothing can send until the execution role of `infra/aws/app.yaml` is made |
| 31, 39, 59, 65 | the previous plan's Vercel and once-a-day rows; the Vercel team left; keys of dev and staging | left (C7; the owner's record) |

### docs/runbooks/cutover.md, hybrid.md, slice-integration.md
| Document and line | Now | On stack A |
|---|---|---|
| cutover 3 | banner; "the rehearsal on staging needs an environment made for it, and the names of projects and consoles below are the previous stack's" | C2; the rehearsal runs on preview |
| cutover 5 | "Vercel Pro, deployed only by a release" | AWS Amplify Hosting Pro, deployed only by a release |
| cutover 7, 9 | "never goes to staging or dev: staging holds synthetic …"; "onto staging or dev" | never goes to preview: preview holds synthetic or anonymised data only |
| cutover 27, 28, 30, 36, 38, 42, 45 | "nothing from staging is copied", "Staging rehearsal", "repeat the staging rehearsal", "### 2.1 Staging, with anonymised copies", "imported on staging", "stay on staging", "rehearsed on staging only" | the same with preview (no document links to the heading's anchor) |
| cutover 31 | "Confirm production's daily copy arrives" | production's copies arrive every 6 hours, the newest within 7 hours (C5) |
| hybrid 23, 47, 130 | "no Vercel, Upstash, AWS or Sentry tools"; "no Context7, Supabase, Vercel, Upstash, AWS or Sentry tools"; "The Supabase, Vercel, Upstash, AWS and Sentry tools" | Vercel out of each list (ND1 removes its tool) |
| slice-integration 112 | "read back on dev and staging after the migration" | read back on each hosted environment after its migration |

### .claude/skills/migrate-hosted/SKILL.md (rewritten for stack A, still marked not in use)
| Line | Now | On stack A |
|---|---|---|
| 3 | description: "Every hosted environment … is deleted … rewritten for its stack before its first use" | NOT IN USE until the new deployment exists; migrates preview after a merge, on the owner's go-ahead; production only by a release |
| 8 | "The steps below are the previous stack's; the slice that sets the new deployment up rewrites them" | the steps are stack A's; no standing go-ahead is in force |
| 10 | "The scope of the owner's standing go-ahead is its row" | each run asks the owner first |
| 13 | "dev, then staging", `inputs[environment]=dev`, "the deployments, health and readiness on both sites" | preview, `inputs[environment]=preview`, then preview's deploy (open point 2), health naming the commit, and readiness |
| 14, 15 | "on each project"; record in STATUS | on preview's project; unchanged otherwise |

### CLAUDE.md, AGENTS.md, README.md, docs/00-start-here.md (ND1's report adds its CLAUDE.md and README lines)
| Document and line | Now | On stack A |
|---|---|---|
| CLAUDE 17 | "New deployments start from nothing, on the stack and in the accounts the owner chooses first" | C2: the new deployment is stack A; until it exists a session migrates, releases and creates nothing hosted |
| CLAUDE 59 | "AWS stacks (files, the production backup)": `files.yaml`, `backups.yaml` | add `infra/aws/app.yaml` (the execution role, the secret, the deploy role) |
| CLAUDE 109 | "and not on Vercel" | and with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set |
| CLAUDE 162 | "The code is built for Vercel functions pinned to `bom1` … the stack the owner chooses … may replace these services" | the web app on AWS Amplify Hosting in Mumbai (`ap-south-1`, ADR 0022) beside Supabase Mumbai, and LiveKit Cloud Agents hosting in India for the voice worker; a change of service is designed (an ADR) before it is built |
| CLAUDE 177 | "`release.yml`, `migrate.yml` and DEPLOY still name the deleted projects, so none of them runs before it is rewritten" | they are stack A's and run only once its accounts exist, on the owner's go-ahead |
| AGENTS 38 | "`infra/aws` the AWS file storage stack and production's backup stack" | add the app stack (the execution role, the secret, the deploy role) |
| README 22 | `infra/aws` "file storage and production's backup" | add the app stack |
| README 85 | "DEPLOY and INCIDENTS describe the previous stack until they are rewritten" | C2; DEPLOY and INCIDENTS describe stack A |
| 00-start-here 7 | banner; "A document that names Vercel, Supabase, Upstash or AWS says what the code is built for, not what runs" | C2 |

### docs/01-blueprint.md (point 3: §5, §12; §17 has no line in scope)
| Line | Now | On stack A |
|---|---|---|
| 10 | banner: "the hosting services named below (Vercel, …) are the ones the code is built for today; the new stack may replace them" | C2; the services named are stack A's (ADR 0022, 0023) |
| 21 | Hosting: "Vercel (functions in `bom1`, Mumbai)" | AWS Amplify Hosting (Mumbai) |
| 104 | diagram box "Vercel (bom1): Next.js App Router" | "AWS Amplify Hosting (ap-south-1): Next.js App Router", the box's width kept |
| 125 | Web: "Vercel region `bom1`" | AWS Amplify Hosting in `ap-south-1` |
| 143 | Observability: "Vercel logs/analytics" | Amplify's runtime logs in CloudWatch |
| 146 | CI/CD: "a Vercel project per environment" | one Amplify app with an environment each, deployed by the release (GitHub's OpenID Connect) |
| 285 | "Secrets only in Vercel and EAS encrypted environments" | only in AWS Secrets Manager (read by the execution role at start), Amplify's plain variables for non-secrets, and EAS |
| 288 | "Staging: synthetic or anonymised data only" | preview (`staging`): the same |
| 429 | "staging dry run" | a dry run on preview |
| 558 | "dev, staging and prod as separate Supabase projects and separate Vercel projects" | `production` and `preview`, each a Supabase project and an Amplify environment of the app `shakti-prime` |
| 559 | "Vercel functions pinned to `bom1`" | Amplify Hosting in `ap-south-1` |
| 560 | "Supabase PITR + a nightly logical dump to S3 (30-day retention)" | Supabase Pro's daily backups (7 days), no point-in-time recovery, and a `pg_dump` every 6 hours to S3 in Mumbai kept about 24 hours (C5) |
| 561 | "RPO ≤ 5 min" | the owner's decisions of 15-10-2026 and 11-12-2026 give about 6 hours; the blueprint's target is the owner's to restate (lead to confirm whether ND4 edits it) |
| 586 | cost row "Vercel Pro (2–3 seats) $40–60" | AWS Amplify Hosting Pro ($20) and Secrets Manager (about $0.50), as accounts lists them |
| 749, 750 | §20.1 rows "Vercel MCP"; "Vercel agent skills" (`npx skills add vercel-labs/agent-skills`) | the MCP row goes; the skills row names the five kept skills (ND1) |

### docs/04-architecture.md and its appendices (point 3)
| Document and line | Now | On stack A |
|---|---|---|
| 04-architecture 5 | banner | C2 |
| 28 | "Vercel `bom1` + Supabase Mumbai" | Amplify Hosting in Mumbai + Supabase Mumbai |
| 29 | "RPO about 24 h"; "a `pg_dump` of production once a day" | RPO about 6 h; a `pg_dump` every 6 hours (C5) |
| 41 | diagram `subgraph Vercel["Vercel bom1: apps/web"]` | `subgraph Amplify["Amplify Hosting, ap-south-1: apps/web"]` |
| 72 | host "Vercel, functions pinned to `bom1` beside the database" | AWS Amplify Hosting in `ap-south-1`, beside the database |
| 130 | "Edge: Vercel routes the request" | Amplify's CloudFront routes the request |
| 297 | the hosted file store | add: reached through the environment's execution role (ADR 0023) |
| 314 | "`@sparticuz/chromium` on Vercel" | when `BOS_HOSTING=amplify` |
| 339 | "environment variables in Vercel" | plain Amplify variables and the secret loaded at start (design §3.5, §3.6); the configuration check runs after the loader |
| 347 | "Environments: none exists … a database and a web project of its own" | none exists yet; stack A has two, `production` and `preview` (C1), each a Supabase project and an Amplify environment |
| 349 | "the build rule (`vercel-ignore.ts`) lets Vercel build only a production release" | only the release deploys production, through the deploy role (design §4); preview as open point 2 |
| 364, 377 | ADR table rows | left |
| asvs-l2 43 | "Vercel's runtime log and Sentry over TLS" | Amplify's runtime log in CloudWatch and Sentry |
| asvs-l2 105, 189 | "Vercel's encrypted variables" | AWS Secrets Manager, read by the execution role (ADR 0023) |
| asvs-l2 140 | "Vercel serves the build output only" | Amplify serves the build output only |
| asvs-l2 202 | "managed UTC clocks of Vercel and Supabase" | of AWS and Supabase |
| asvs-l2 230, 231, 235 | "Vercel's managed TLS"; "Vercel manages the BOS's certificates …; the pentest's TLS scan of staging" | CloudFront's TLS with AWS Certificate Manager's certificates; the pentest's scan of preview |
| asvs-l2 299 | "Vercel and Supabase managed" | Amplify and Supabase managed |
| asvs-l2 319 | "the first `x-forwarded-for` hop, which Vercel sets" | `X-Forwarded-For` taken only when it holds exactly one address (design §3.4); the trial records what Amplify sends, ND6 if a chain |
| asvs-l2 324 | "Supabase network restrictions to Vercel and the workers" | to Amplify's compute and the workers |
| asvs-l2 325 | "a copy once a day"; "a daily copy kept about 24 hours" | every 6 hours (C5) |
| asvs-l2 327 | "Vercel deployment protection on previews" | goes, or "preview's access" if the pentest scope keeps a check (lead to confirm) |
| print 5 | Status: "documents render in a Vercel function in `bom1` … measured on the dev deployment"; "the render on the dev deployment is still to measure" | ADR 0009 as replaced in part by ADR 0022: Amplify's compute; measured at the trial (a quotation prints, design §5) |
| print 91 | Not verified: "Rendering on Linux or in a Vercel function" | on Amplify's compute (the trial) |
| print 82 | option 1 "In a Vercel function" | left (the options weighed on 29-09-2026) |
| ocr 72 | "suits a background worker … better than a Vercel function" | better than a request on Amplify's compute (lead to confirm: a dated finding, left if C7 applies) |
| lists 7, 129 | "the hosted stack (Vercel `bom1` to Supabase Mumbai)"; "a Vercel function in `bom1`" | Amplify in Mumbai to Supabase Mumbai |
| lists 9 | "the hosted stack (Vercel `bom1`, Supabase Mumbai) is measured in Phase 1" | left (C7) |
| hot-reads 46 | "The hosted stack (Supabase Mumbai and Vercel `bom1`)" | Supabase Mumbai and Amplify in Mumbai |
| import-scale 64 | "within `bom1` … measured on the dev deployment" | within Mumbai, measured on preview |
| exotel 67, 70, 71 | "waits for dev"; "The dial on dev: … `--base-url https://shakti-prime-dev.vercel.app`"; the screen-pop the same | preview; `--base-url https://preview.shaktiprime.com` |
| webhooks 101 to 105 | "Webhooks on dev", `--base-url https://shakti-prime-dev.vercel.app`, "against dev", "Lead Ads on dev", "the publisher's own runs on dev" | preview, `https://preview.shaktiprime.com` |
| webhooks 35, 52, 71 | "as on Vercel" in the runs of 20-11-2026 | left (C7) |
| field 24, 57, 63, 65, 66 | "a pilot phone's bearer on dev"; "the AI key, which only dev and staging hold"; "a run against dev"; "dev's own week"; "dev's AI key" | preview |
| finance 65 | "The same reads on staging" | on preview |
| stock 35, 37, 51 | "on staging (Supabase Mumbai, the functions in `bom1`)"; "The audit rehearsal on staging"; "Staging: not run" | on preview (Supabase Mumbai, Amplify in Mumbai) |
| stock 40 | the run of 05-12-2026 | left (C7) |
| tally 23, 26 | "issued by the BOS's dev environment"; "against the BOS's dev environment" | preview |
| voice 30, 37, 105 | "on dev and staging only"; "as the Vercel functions will be"; "every real session on dev" | on preview only; as the web app is (Amplify in Mumbai); on preview |
| load-test 3 | banner: "Staging is deleted … addresses, project refs and workflow settings are changed to it first" | C2; the runs below go to preview |
| load-test 5, 7, 9, 11, 54, 55, 56, 59, 60, 61, 64, 69, 70, 73, 76, 77, 82, 85, 133 | "against staging", "on staging", "the staging run" (heading 64, anchor in line 11), "staging's compute", `k6-input-<local\|staging>.json` | preview; file names as ND3's `tools/load` writes them |
| load-test 31 | `target.js` refuses all but `https://shakti-prime-staging.vercel.app` | the address check of ND3 point 3 (`https://preview.shaktiprime.com` or an `https://` address the owner types) |
| load-test 33, 65 | `shakti-prime-staging-files`; `.env` with `BETTER_AUTH_URL=https://shakti-prime-staging.vercel.app`, "its key and AWS credentials" | preview's bucket (ND3's name); `https://preview.shaktiprime.com`; the AWS credentials of the owner's own sign-in, never an app key (ND3) |
| load-test 35, 67, 72, 79 | "names the staging site itself, takes no address as input"; the environment `load-test-staging` | takes the site's address as a required input; the environment `load-test-preview` (ND3 point 3) |
| load-test 38, 71, 72 | "the staging project named with `--staging-ref`"; `--staging-ref azydxxvlboivablvvojp` | the preview project's reference as ND3's `load-data.ts` takes it (an argument or a variable); no literal reference |
| load-test 87 | "Vercel's firewall may challenge … `403` answers from Vercel's edge" | what the trial or the first run finds in front of Amplify (lead to confirm) |
| restore-drill 15, 54 | "production's project ref (`PRODUCTION_PROJECT_REF` in `packages/db/src/backup-login.ts`)" | where ND3's `restore-drill.sh` reads production's reference (ND3 point 7, 9) |
| appendix readme 5 | banner: "a run still to be made on dev, staging or production" | C2; on preview or production |
| appendix readme 11, 22, 23, 27, 28 | "the dev deployment to measure", "dev to measure", "the other four scenarios on staging", "the staging run", "dev to measure", "staging" | preview |

### docs/05-database.md (point 3: §10)
| Line | Now | On stack A |
|---|---|---|
| 49 | diagram "the daily backup, production only" | the copy every 6 hours, production only |
| 69 | `app_backup`: "The daily backup of production only" | the copy of production every 6 hours |
| 1007 | "migrates before Vercel builds", "a rollback in Vercel" | migrates before it deploys; a rollback in Amplify |
| 1008 | "a copy of staging" (twice) | a copy of preview |
| 1011 | "last checked on the dev project on 29-09-2026" | left (C7) |
| 1024 | "Staging is refreshed from seeds" | preview |
| 1027 | "RPO about 24 hours"; "the daily copy below"; "Dev and staging have no backup of their own" | about 6 hours; the copy every 6 hours (C5); preview has no backup of its own |
| 1028 | "**The daily copy:** … once a day at 00:23 UTC (05:53 IST)"; "the copy of the last day is kept" | **The copy:** every 6 hours (00:23, 06:23, 12:23 and 18:23 UTC); about the last 24 hours kept |
| 1029 | "with production's app user"; "older than 25 hours" | with the execution role; open point 1 |
| 1044 | "names the new project's ref in place of the old one: `PROJECT_REF` in `release.yml`, … `PRODUCTION_PROJECT_REF` in `backup-login.ts`; it is a gate change"; the backup stack's `ProjectRef` | the owner changes the `production` environment's variable `SUPABASE_PROJECT_REF` and the backup stack's reference parameter; no pull request (ND3) |
| 1047 | "In the production Vercel project, `DATABASE_URL`, … then **Redeploy**" | in production's secret, then production deployed again at the commit it serves (how, from ND3's report) |

### docs/06-api.md, docs/07-security.md, docs/09-testing.md
| Document and line | Now | On stack A |
|---|---|---|
| API 28 | "Vercel's `x-vercel-id` when present"; "matches `[\w.:-]{1,128}`" | CloudFront's `x-amz-cf-id` when present; the safe pattern admits `=` (design §3.3) |
| API 148 | "older than 25 hours" | open point 1 |
| API 171 | "one QStash account serves dev and staging" | serves preview and production |
| API 178 | "the git commit Vercel built the deployment from"; "compares it on staging before a release and on production after the deploy" | the commit the release built (`BOS_COMMIT_SHA`, design §3.2), null anywhere else; the release compares it on production after the deploy |
| SECURITY 43 | diagram `BOS["BOS on Vercel"]` | `BOS["BOS on Amplify"]` |
| SECURITY 70 | per-address caps (no source named) | add where the address comes from: `X-Forwarded-For` only when it holds exactly one address (design §3.4) (lead to confirm: point 3's "the address") |
| SECURITY 88 | "and which is not on Vercel" | and with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set; a new line after it: the request id is CloudFront's `x-amz-cf-id`, never a caller's on a hosted runtime (point 3's "the request id") |
| SECURITY 115 | "a local database or staging" | or preview |
| SECURITY 488 | "`app_backup` (the daily backup" | the copy every 6 hours |
| SECURITY 588 | "Secrets only in Vercel, EAS and the connector's encrypted local store" | in AWS Secrets Manager, EAS and the connector's store |
| SECURITY 597 | "Staging holds synthetic data only" | preview |
| SECURITY 601 | "Vercel: environment separation (a project per environment), deployment protection on previews" | Amplify: an environment each, deployed only by the release through a role trusted for the GitHub environment `production` alone |
| SECURITY 603 | "network restrictions to Vercel"; "a copy once a day" | to Amplify's compute; every 6 hours (C5) |
| SECURITY 605 | "one least-privilege IAM user per environment for S3 and SES"; "the production app user's listing" | one execution role per environment, limited to its secret, the files bucket and key, SES's identity and its logs (design §3.7); the execution role's listing |
| SECURITY 616 | offboarding "from GitHub, Vercel, Supabase, AWS" | GitHub, Supabase, AWS (Amplify included) |
| TESTING 19, 31 | the storage template's rules: "each IAM statement to its bucket, key and sender" | `files.yaml`'s bucket and key policies naming the execution role, and `app.yaml`'s trust and permission rules (ND3 point 10) |
| TESTING 110 | "budget-checked once by hand on dev" | on preview |
| TESTING 145 | "not on Vercel" | not on a hosted runtime (`BOS_HOSTING` or `AWS_LAMBDA_FUNCTION_NAME` set) |
| TESTING 147, 157 | "(staging)"; "against staging" | preview |
| TESTING 199 | `load-test.yml` "against staging, which is deleted"; "the environment `load-test-staging`" | against the address given as its input (ND3 point 3); `load-test-preview` |

### docs/03-roadmap-appendix, docs/02-prd.md, docs/03-roadmap.md, the ADRs
| Document and line | Now | On stack A |
|---|---|---|
| phase7 10, 15, 24, 35, 40 | the load test, the pentest's test accounts and the cutover rehearsal "on staging" | on preview |
| new-deployment (all) | the design | left |
| phase1 17, 200, 488, 491, 494, 496; phase4 89; phase6 81; phase3 314 | closed phases' designs and their "Built" records | left (C7; lead to confirm) |
| PRD 269, 271, 421 | "staging dry run", "the dry run on staging", "`load-test.yml` against staging" | preview (lead to confirm: requirement wording) |
| ROADMAP 18, 23, 26, 35, 57, 73, 103 | dated rows and Phase 0's plan | left (C7) |
| ADR 0002 line 3, ADR 0005 line 3 | status lines; bodies name Vercel `bom1` | add "the web host: ADR 0022" to each status line, as 0009's and 0019's (lead to confirm); bodies left |
| ADR 0010, 0017 | bodies only | left |

### docs/11-decisions.md, docs/10-status.md, docs/08-design-system.md
| Document and line | Now | On stack A |
|---|---|---|
| DECISIONS 15 | standing rule "Hosted environments: none … on the stack and in the accounts the owner chooses first" | none yet; the new deployment is stack A (19-12-2026); no standing go-ahead |
| DECISIONS dated rows | 22 to 216 | left (point 2) |
| STATUS 50, 59, 60, 62, 90, 103, 106, 112, 118, 125, 141, 166 | the clean-up, the Vercel invoice and token, the new deployment's row, OCR and masking "on a Vercel function", the build gate's `git ls-remote`, J3's L6 "a Vercel function" | open point 7: the lead at end-session; 125 closes with ND3, 118 and 166 name Amplify's compute and the trial |
| DESIGN-SYSTEM 213 | `Vercel` among the banned words | left (the copy lint's list, `tools/copy-lint`, is not ND4's) |

### docs/13-client-packs
| Document and line | Now | On stack A |
|---|---|---|
| readme 21 | pentest scope "written for the deleted staging site and rewritten for the new deployment before it is sent" | written for preview |
| pentest-scope 7, 39 | heading and anchor "Test accounts on staging" | on preview |
| pentest-scope 11 | "Next.js on Vercel (Mumbai)" | Next.js on AWS Amplify Hosting (Mumbai) |
| pentest-scope 16 | "https://shakti-prime-staging.vercel.app, its Supabase project `shakti-prime-staging` and its S3 bucket `shakti-prime-staging-files`" | `https://preview.shaktiprime.com`, its Supabase project and its S3 bucket (names once made) |
| pentest-scope 17, 18, 19, 24, 28, 33, 40, 59, 62, 88, 94, 98 | "Staging" as the environment under test | preview |
| pentest-scope 67 | "its Supabase, AWS, Upstash and Vercel projects" and "**dev** (https://shakti-prime-dev.vercel.app)" | its Supabase, AWS and Upstash projects; the dev clause goes |
| pentest-scope 68 | vendors "Vercel, Supabase, AWS, …" | Vercel out |
| exit-gate-actions 24, 29, 30, 31 | rows marked Done on the deleted dev, staging and Vercel projects | open point 8 |
| exit-gate-actions 33, 138 | "on staging" | on preview |
| exit-gate-actions 41 | GST checks validated "on dev, then on staging" | on preview, then on production |
| exit-gate-actions 44 | `Phase 4 alerts (staging)` and `(dev)` | `(production)` and `(staging)` |
| exit-gate-actions 45 | `project-reminders-<env>` "on dev and staging" | on preview (`-staging`) and production |
| exit-gate-actions 49, 50 | `FCM_*` "in each Vercel project, marked Sensitive"; `MOBILE_JWT_*` "in production's Vercel project" | in the environment's secret (C3) |
| exit-gate-actions 58 | "a copy of staging" | a copy of preview |
| exit-gate-actions 81, 115, 194, 216 | "on dev", "on the dev deployment", "dev or staging", "on staging" | preview |
| vendor-quotes 56 to 59 | §3.1 "Vercel — web hosting", `bom1`, Pro 2 to 3 seats | AWS Amplify Hosting in Mumbai, Pro (lead to confirm: quotes still wanted, now that accounts holds list prices) |
| vendor-quotes 63, 64 | "Three projects: development, staging and production"; "smaller compute for development and staging" | two: preview and production |
| vendor-quotes 141, 172 | the cost row "Vercel Pro (2–3 seats)"; the tracking row "Vercel" | AWS Amplify Hosting Pro; the AWS row covers it |
| wireframe-review 8, 9 | "staging is deleted …: an environment of the new deployment"; "on staging only" | preview (`https://preview.shaktiprime.com`); on preview only, with `BOS_ENVIRONMENT=staging` as written |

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: nd4-documents <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's decision, a missing package, a refused tool), push `report: nd4-documents blocked` with the question and stop.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit unless this brief names it; an edit to a file another slice owns (the design's §6 lists them).
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (19-12-2026), each on its own branch from the design's:**
- `nd1-tooling-cleanup` (`feat/nd1-tooling-cleanup`): the Vercel plugin, MCP server and skill out of the tooling;
- `nd2-amplify-runtime` (`feat/nd2-amplify-runtime`): the hosted marker, the commit, the request id, the secrets loader, `amplify.jsonc`;
- `nd3-release-and-infra` (`feat/nd3-release-and-infra`): the release, the stacks, the scripts;
- `nd4-documents` (`feat/nd4-documents`): the documents, after ND2 and ND3 merge.

The names the four share are fixed in the design's §3; use them as written.

## Report

### 19-12-2026, seat 4: early check (DEPLOY and INCIDENTS)
Built in the worktree `/home/user/shakti-wt/nd4-documents` on `feat/nd4-documents`, after `git merge origin/main` (a merge commit, `b68ce4c4e`, bringing ND1, #420). ND2 and ND3 read as final from `origin/feat/nd2-amplify-runtime` (`84abc8228`) and `origin/feat/nd3-release-and-infra` (`515e9d066`), not merged. Skills loaded: none (the brief names none; documents only). Commit `04a9eb0cb`.

**What is rewritten**
- `docs/runbooks/deploy.md`, every line the inventory lists, by single-line edits:
  - the banner and §1 for stack A: two environments (`preview` and `production`);
  - step 4: the GitHub environments `preview` and `production`, each with its own unsuffixed secrets and `SUPABASE_PROJECT_REF`; production also gets `AWS_DEPLOY_ROLE_ARN` and `SENTRY_AUTH_TOKEN`;
  - step 4 b: `preview` gets the deployment branch rule `main` (ND3's L6), and step 4 c reads it back;
  - step 4 d: `set-production-secrets.ps1 -Environment` and its parts, with the 3 KB check counting what Amplify holds;
  - step 9: the files stack, then the app stack, then the files stack again with `ExecutionRoleArn`; the backup stack's `ProjectRef` (no default), `AppExecutionRoleName` and the schedule every 6 hours; `aws login --profile shakti`;
  - step 10: the Amplify app `shakti-prime`, its environments with their execution roles, the domains (records added by hand in Cloudflare) and the deploy role; the adapter's dependency tree is a gate item before the first production release (ND3's M3);
  - step 11: plain versus secret for every value, from ND2's `AMPLIFY_VARIABLES`, `SECRET_VARIABLES` and `BUILD_AND_LOCAL_VARIABLES`; no AWS key;
  - step 12: the secrets loader before the configuration check;
  - §2: preview migrated and then deployed by hand from the owner's PC, and checked; the release in its four jobs (check; variables; build, then migrate; deploy), the three approvals, and what to do when a job fails;
  - §4: the addresses;
  - §5: "deploy again" defined once; every value into the environment's secret; no access key to rotate.
- `docs/runbooks/incidents.md`:
  - the banner;
  - §1: Amplify's deployments and the runtime log in CloudWatch, the loader's refusal, values fixed in the plain variables or the secret;
  - §4: roll back in Amplify, with the revert pull request as the way back that always works; preview stands until its next deploy, production until the next release; a failed deploy is re-run within a day;
  - §5: no AWS access key;
  - §6: the copy every 6 hours, the newest within 7 hours, the execution role's listing;
  - §7: a Free-plan project pauses;
  - the four "Vercel › Logs" lines and §14's sandboxes on preview.
- `docs/runbooks/files-setup.md` (rewritten now because DEPLOY and INCIDENTS link its §3):
  - §1: the files stack with `AppExecutionRoleArn` empty and `ReadOnlyUserName` empty by default;
  - §2: the app stack, then the files stack updated with the role;
  - §3: "Put the values in the environment" (new anchor; both links follow);
  - §4: mail through the app stack's `SesFromAddress` and the plain `SES_FROM`;
  - §5: "No access key to rotate", which keeps §6 and §7 and their anchors.
- `docs/03-roadmap-appendix/new-deployment.md` §4, as the lead ruled: the four jobs in ND3's order (M2 and M4), with the ready route `/api/v1/health/ready`.

**Checks**
- `python3 tools/integration/check-doc-links.py`: `bad 0`.
- `pnpm format:check` (through the lock): "All matched files use Prettier code style!"
- No code, `en.json`, test or package is touched, so typecheck, lint, unit tests, `test:security`, copy-lint, build and journeys do not apply. No list or search, so no `EXPLAIN`.
- Review checklist, for the two documents: following DEPLOY from nothing reaches production on stack A with no step that names Vercel or a deleted project (`grep -i vercel` finds nothing in deploy.md, incidents.md or files-setup.md). The names are the design's §3 (`BOS_HOSTING`, `BOS_SECRETS_ARN`, `BOS_COMMIT_SHA`, `shakti-prime-app-<env>`, `shakti-prime/<env>/app`, `shakti-prime-github-deploy`, `SUPABASE_PROJECT_REF`, `AWS_DEPLOY_ROLE_ARN`). No secret value appears in any document.

**Decisions the brief did not settle (for the lead)**
1. **Preview is deployed by hand from the owner's PC** (open point 2, as recommended): in Git Bash on the migrated commit, `pnpm install --frozen-lockfile`, then `aws amplifygen3 var download --env preview --profile shakti`, then the adapter build with `BOS_COMMIT_SHA=$(git rev-parse HEAD)`, then `aws amplifygen3 deploy --env preview --prebuilt --profile shakti`. Only the owner runs it, since the deploy role trusts production alone and no agent reads the profile `shakti`. The forms of the commands, and the file the download writes, wait for the trial (ND5).
2. **The app stack's name** is `shakti-prime-<env>-app`. ND3 named none; it sits beside `shakti-prime-<env>-files`.
3. **Three approvals per release** (ND3's decision 22), written so in DEPLOY §2 step 10; the trial's first release confirms it.
4. **"Deploy again" for production** (DEPLOY §5's opening line) has two ways: a release, which also ships whatever `main` holds, or starting production's current deployment again in the Amplify console, as the trial records. Re-running the release's deploy job works only within a day, while the build is kept. No other way exists to restart production on the same commit after a secret changes; the lead may want one.
5. **Step 4 a** has the owner delete the `production` environment's secrets left from the previous stack and the `_DEV` and `_STAGING` repository secrets, which no workflow reads (accounts and STATUS leave the deletion to the owner).
6. **Cloudflare's records for Amplify are DNS only, not proxied** (DEPLOY §1 step 10). This is my reading: CloudFront and the certificate check need the records unproxied. The trial confirms it.
7. **The rollback's console labels** are left to the trial (C6). INCIDENTS §4 names the revert pull request, then a deploy, as the way back that does not depend on them.

**Open, for the lead**
- **`BACKUP_LATE_HOURS` is still 25** (`apps/web/src/workers/backup-age.ts`, ND2's file, unchanged on both branches). DEPLOY and INCIDENTS §11 follow the code: "older than 25 hours". INCIDENTS §6 and DEPLOY §1 step 9 say the newest copy is never older than about 7 hours. With the code as it is, `late` fires only after four copies are missed. Recommended: a follow-up setting it to 7, the restore drill's figure; the two lines then say 7.
- **The release sets neither `SENTRY_ORG` nor `SENTRY_PROJECT`** in its build step. `next.config.ts` reads both from the build's environment, and both are in `BUILD_AND_LOCAL_VARIABLES`, so the downloaded Amplify variables cannot supply them either. The source-map upload then has no project to name. DEPLOY step 11 states this as it stands. A follow-up could set both as variables of the GitHub environment `production`, passed to the build step.
- **The release's two artifacts are public for a day** (ND3's decision 24; the repository is public). Not written in any document: the lead's call.

**Not yet done (after continue):** every other document of the inventory; ND1's, ND2's and ND3's lists beyond DEPLOY, INCIDENTS and files-setup; the `migrate-hosted` skill; CLAUDE.md, AGENTS.md and README.md.

### 19-12-2026, seat 4: done
Built in the worktree `/home/user/shakti-wt/nd4-documents` on `feat/nd4-documents`, from the early check's commit onward, after the lead's continue. The lead's two rulings are written in: the jobs check reports the copy late after 7 hours (`BACKUP_LATE_HOURS` 7: INCIDENTS §6 and §11, DEPLOY §1 steps 9 and 11, API, DATABASE §10); the release's build step takes `SENTRY_ORG` and `SENTRY_PROJECT` from variables of the GitHub environment `production`, listed in DEPLOY §1 step 4 beside `SUPABASE_PROJECT_REF` and `AWS_DEPLOY_ROLE_ARN`, with the values the owner adds in step 4 d.

**What is rewritten** (every line of the Inventory not marked left, plus ND1's, ND2's and ND3's lists), 45 documents besides this file:
- Runbooks: `deploy.md`, `incidents.md` and `files-setup.md` (early check, then the two rulings); `tooling.md` (the vercel MCP row gone, the five kept skills, `aws-mcp` on `shakti-read`, its install line, CLI 2.39.4 or later); `accounts.md` (stack A in use, opened on the owner's go-ahead and recorded by the owner; the `_DEV` and `_STAGING` secrets read by no workflow; the execution role); `cutover.md` (Amplify Pro, preview with anonymised copies, the copy every 6 hours); `hybrid.md`; `slice-integration.md` (line 112, and §9: preview migrated after a merge on the owner's go-ahead, production only by a release).
- `.claude/skills/migrate-hosted/SKILL.md`: for preview, still not in use until stack A exists, each run on the owner's go-ahead.
- `CLAUDE.md` (the session routine's stack A line, `infra/aws/app.yaml` in Where things live, `BOS_HOSTING` and `AWS_LAMBDA_FUNCTION_NAME` in the hosted rule, migrate-hosted, the deployment region on Amplify with ADRs 0022 and 0023, the release and migrate workflows and DEPLOY as stack A's); `AGENTS.md` (the app stack); `README.md`; `docs/00-start-here.md`.
- `docs/01-blueprint.md`: the hosting row, the diagram box, web, observability, CI/CD, secrets, preview, the dry run, environments, region, backups, the cost row (US$20–31: Pro, overage capped at US$10, and one secret, from accounts' figures), the tooling rows.
- `docs/04-architecture.md` and the appendices `asvs-l2`, `print`, `lists`, `hot-reads`, `import-scale`, `readme`, `exotel`, `webhooks`, `field`, `tally`, `voice`, `finance`, `stock`, `load-test` (the site input, the environment `load-test-preview`, §4 "The preview run"), `restore-drill` (`PRODUCTION_PROJECT_REF` and `PREVIEW_PROJECT_REF` in the environment, the 7-hour RPO); ARCHITECTURE §12 names `BOS_COMMIT_SHA` as Sentry's `release`.
- `docs/05-database.md` §2 and §10; `docs/06-api.md` (the request id, the 4.5 MB body under Amplify's 6 MB, 7 hours, `BOS_COMMIT_SHA`); `docs/07-security.md` (the diagram, the address and request-id rules, the hosting targets, the execution role, offboarding); `docs/09-testing.md` (including `migrate.yml`'s two choices: preview from `main`'s head, production from the newest release tag).
- `docs/03-roadmap-appendix/phase7.md`, `new-deployment.md` §4 (four jobs), `docs/02-prd.md` 269, 271 and 421, the status lines of ADR 0002 and 0005, DECISIONS' standing rule "Hosted environments".
- Client packs: `exit-gate-actions.md` (the banner, rows 9, 10, 18, 21, 22, 26, 27, §2's copy of preview, and the measures' rows on preview), `pentest-scope.md` (preview only, §4 test accounts on preview), `readme.md`, `vendor-quotes.md` (§3.1 AWS Amplify Hosting in Mumbai, Basic then Pro; two Supabase projects; the cost row and the Vercel tracking row), `wireframe-review.md` (preview; `--staging-ref <preview project ref>`, the flag's name as the code has it).

**Checks**
- `python3 tools/integration/check-doc-links.py`: `bad 0` (after each commit, and last at `3dc21f984`).
- `bash tools/integration/heavy.sh pnpm format:check`: "All matched files use Prettier code style!" (README was put through `prettier --write` earlier, which changed only my two lines).
- No code, `en.json`, test, workflow, template, script or package is touched, so typecheck, lint, unit tests, `test:security`, copy-lint, build, js-budget and journeys do not apply; no list or search, so no `EXPLAIN`. The lane note's "screens and journeys" have nothing to act on in this slice.
- Review checklist: `grep -ciE 'vercel|bom1'` gives 0 in `deploy.md`, `incidents.md` and `files-setup.md`, so DEPLOY reaches production on stack A from nothing with no step on Vercel or a deleted project; the names follow design §3 and ND2's and ND3's branches as read (`shakti-prime`, `shakti-prime-app-<env>`, `shakti-prime/<env>/app`, `shakti-prime-github-deploy`, the stacks' parameters and outputs, `BOS_HOSTING`, `BOS_SECRETS_ARN`, `BOS_COMMIT_SHA`, `x-amz-cf-id`); no secret in any document (the Sentry organisation and project slugs are names, not secrets); the link check is bad 0.
- The last sweep (`grep` for Vercel, `bom1`, `vercel.app`, `x-vercel-id`, `VERCEL_`, access keys, IAM users, dev or staging as places, "the stack the owner chooses") over the scope finds only history, C7 records, the design itself, the vendored skills' names, the read-only IAM user for `aws-mcp` and the backups' `ReadOnlyUserName`, and `staging` as the code's value (`BOS_ENVIRONMENT`, Sentry's environment names, schedule suffixes, `--staging-ref`, `k6-input-staging.json`).

**Decisions the brief did not settle** (after the early check's 1 to 7, which the lead accepted)
8. **The cost of hosting** in BLUEPRINT §13 and the vendor-quotes cost row is US$20–31 (₹1,700 to ₹2,600 at that sheet's rate), from accounts' Pro at $20 with a $10 overage cap and one secret at about ₹40. The infrastructure subtotals ("≈ $300–550", US$300 and US$550) are left: with the change the sum is about $281–507, inside their rounding; the lead may restate them.
9. **Vendor-quotes §3.1** keeps a quote request for Amplify (the inventory's "lead to confirm"), with asks fitted to a prebuilt deployment (no build minutes); the tracking row "Vercel" goes, since the AWS row covers Amplify.
10. **Exit-gate row 9's "left for the owner"** follows DEPLOY step 4 a to c (delete the previous stack's secrets, set `production`, add `preview` with branch `main`, the lead reads both back); its "Decided (15-10-2026)" record is unchanged.
11. **The exit-gate banner** says an open action that names an environment waits for stack A's `preview` and `production`; the old "done on dev, staging or production is done again" clause stays.

**Left, for the lead or the owner**
- BLUEPRINT §12 line 561 and PRD NFR-03 still promise "RPO ≤ 5 min"; every other document says about 7 hours. Phase 7's design (question 2, DR1) already names the gap; restating the target is the owner's.
- Exit-gate rows 1, 6, 7 and 8 are "Done" on deleted environments (open point 8): left as records; whether they reopen is the owner's call.
- C7 records left as written: `ocr.md` 72, `print.md` 82, `lists.md` 9, `webhooks.md` 7, 35, 52 and 71, `stock.md` 40, `import-scale.md` 73, `realtime.md` 59, the load test's run record, DATABASE 1011, ROADMAP's dated rows and Phase 0's plan, the closed phases' designs (phase1 to phase6, backend-weeks-3-5), the ADR table rows, accounts' previous plan and clean-up.
- `docs/10-status.md` is the lead's at end-session (open point 7).
- The release's two artifacts are public for a day (ND3's decision 24): not written in any document.

**Skills loaded:** none (a documents slice; none of the repository's skills applies).

## Review

### 19-12-2026, seat 3: done
Reviewed `feat/nd4-documents` at `539ef87c3` against `origin/main` `a0bc1808b` (ND2 merged, #421; this branch does not hold ND2's merge yet) and ND3 as `origin/feat/nd3-release-and-infra` `515e9d066`, with the lead's two changes at ND3's integration (`BACKUP_LATE_HOURS` 7; `SENTRY_ORG` and `SENTRY_PROJECT` as variables of the GitHub environment `production`) taken as what the documents should say. Tier B, documents only. Opus 5.5 at high, on seat 3's own account.

**Findings** (none critical or high; nothing blocks the merge)

| # | Severity | Where | What is wrong | Failure scenario | Fix | |
|---|---|---|---|---|---|---|
| M1 | medium | `docs/runbooks/deploy.md` 163–181 (§2 step 3, preview deployed from the PC) | The preview build runs `pnpm install` and the adapter's `next build` on the owner's Windows PC, in Git Bash. pnpm installs only the host's prebuilt native packages (no `supportedArchitectures` in `pnpm-workspace.yaml`), and `apps/web` loads two at run time: `@node-rs/argon2` (`src/auth/create-auth.ts`, password hashing) and `sharp` (`src/workers/files/reencode-image.ts`). The build traced into `.amplify` then carries their `win32-x64` binaries for Amplify's Linux compute. | Preview deploys and passes step 4 (health names the commit, ready answers 200: neither loads argon2), then every sign-in and every image check fails on preview, the place of the pentest, UAT, the load test and the screen review. Production is unaffected (the release builds on `ubuntu-latest`). | Build preview on Linux: under WSL (installed by pc-setup step 1) or in a Linux container, with the same commands; or a pnpm `supportedArchitectures` setting for `linux`/`x64`. ND5's PC deploy shows it either way; the step should name the Linux build before the trial. | plausible (read end to end; the adapter's handling of foreign binaries not verifiable offline) |
| M2 | medium | `docs/runbooks/deploy.md` 273 (§5 "Deploy again"); `docs/05-database.md` 1047 (§10, a restored project, step 4) | Production's only way to pick up a changed secret without shipping `main` is "starting its current deployment again in the Amplify console, as the trial records", a console action not yet known to exist for a prebuilt deployment. The restore procedure's step 4 depends on it alone. Otherwise every rotation (three deploys for a `BOS_JWT_*` rotation within about 40 minutes, a leaked secret in INCIDENTS §5) is a release that ships whatever `main` holds and asks three approvals. | A leaked secret is rotated during an incident and the fix ships unreleased merges with it; or, after losing the production project, step 4 has no way to restart production on the tagged commit. | Make it an ND5 pass line ("production's current deployment starts again with the new secret"); if Amplify has no such action, a follow-up gives `release.yml` a way to redeploy the newest `release-*` tag's kept build or to build a given tag. (The builder's decision 4 names the gap.) | plausible |
| L1 | low | `docs/runbooks/deploy.md` 134 (§1 step 12) | Says the loader refuses "a `BOS_` … name". `REFUSED_NAMES` in `apps/web/src/config/hosted-secrets.ts` refuses only `BOS_ENVIRONMENT`, `BOS_HOSTING`, `BOS_SECRETS_ARN` and `BOS_COMMIT_SHA` by name; `BOS_JWT_CURRENT_KEY` and `BOS_JWT_NEXT_KEY` are in `SECRET_VARIABLES`, and step 11 puts them in the secret. | The owner, reading step 12, keeps the Realtime keys out of the secret, and Realtime's routes answer unavailable. | "a plain variable's, `BOS_ENVIRONMENT`, `BOS_HOSTING`, `BOS_SECRETS_ARN` or `BOS_COMMIT_SHA`, a `NEXT_`, `NODE_` or `AWS_` name, …" (one line). | confirmed |
| L2 | low | `docs/07-security.md` 489; `docs/04-architecture-appendix/restore-drill.md` 46; `docs/04-architecture-appendix/import-scale.md` 3 | Three current statements the inventory missed still name the previous stack: "GitHub and Vercel hold no backup credential"; the drill's step 7, "`BOS_ENVIRONMENT=local` counts only off Vercel … so on Vercel the same build counts as hosted" (the rule is now neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set); "the hosted stack (QStash workers in `bom1`, …)" in a "still to make" sentence. | A reader of SECURITY or of the drill's procedure is told a rule of a host that does not exist. | One line each: "GitHub and Amplify hold no backup credential"; "counts only with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set and the site on this machine, so on Amplify …"; "workers on Amplify in Mumbai". | confirmed |
| L3 | low | `docs/runbooks/deploy.md` 174 | The preview build on the owner's 8 GB PC runs `next build` without `NODE_OPTIONS=--max-old-space-size=4608`, which CLAUDE.md requires for `pnpm build` on the PC. | The build stops with a heap out-of-memory error. | Prefix the command with the variable (one line); moot if M1 moves the build to Linux with more memory. | plausible |
| L4 | low | `docs/runbooks/accounts.md` 12; design `docs/03-roadmap-appendix/new-deployment.md` 24 | "deployed from the CLI on a release only" and "Deploys: the workflow `release.yml` only" contradict DEPLOY §2 step 3 and ARCHITECTURE's "the owner deploys preview by hand" (the builder's decision 1, which the lead accepted). | A reader of accounts or the design concludes preview is never deployed. | accounts row 1: "production deployed from the CLI by a release only, preview by the owner from the PC"; the design's row the lead's to word. | confirmed |
| L5 | low (on `main` before this slice) | `docs/runbooks/deploy.md` 184 (§2 step 6) and 96 (§1 step 8) | Lists nine production schedules and "the other eight jobs"; `apps/web/src/workers/schedules.ts` has eighteen (`reservation-scan`, `payment-reminders`, `procurement-reorder`, `project-reminders`, `agent-demotion`, `eway-watch`, `chief-briefing`, `orchestrator-scan`, `incentive-close` besides). The script creates them all, so production works; the list misleads the owner's check. | The owner checks the console against the nine and thinks the rest are strays to delete (step 6's next bullet says to delete schedules under other ids). | A follow-up: name the list's source (`qstashSchedules()`) instead of copying it. | confirmed |

**Checked and sound**
- **The review checklist.** DEPLOY read whole: from nothing, §1 steps 1–13 then §2 reach production on stack A with no step naming Vercel or a deleted project (`grep -ci 'vercel\|bom1'` is 0 in deploy.md, incidents.md, files-setup.md and the skill). The order holds: the Supabase project and the GitHub environments (step 4 a–f, no secret before c), the files stack, the app stack with the files stack's outputs, the files stack again with `AppExecutionRoleArn`, the backup stack after production's app stack, the Amplify app with each environment's `ExecutionRoleArn`, the values, then preview migrated, deployed and checked, then the release.
- **Names against design §3, ND2 and ND3.** `BOS_HOSTING=amplify`, `BOS_SECRETS_ARN` (the app stack's `SecretArn`), `BOS_COMMIT_SHA`, `x-amz-cf-id` and `SAFE_ID`'s `=`; `shakti-prime-app-<env>`, `shakti-prime/<env>/app`, `shakti-prime-github-deploy`, `shakti-prime-<env>-files`, `shakti-prime-production-backups`, `shakti-prime-production-backup` (CodeBuild and the EventBridge rule), `shakti-prime-production-backup-database`, `/aws/codebuild/shakti-prime-production-backup`; every stack parameter and output named (`EnvironmentName`, `AmplifyAppName`, `FilesBucketName`, `FilesKmsKeyArn`, `SesFromAddress`, `GitHubOidcProviderArn`, `AppExecutionRoleArn`, `ReadOnlyUserName`, `ProjectRef`, `AppExecutionRoleName`, `BuildImage`; `ExecutionRoleArn`, `SecretArn`, `DeployRoleArn`, `FilesBucket`, `FilesKmsKeyId`, `BackupBucket`) is in ND3's templates; the schedule `cron(23 0/6 * * ? *)` and its IST times; plain versus secret in DEPLOY step 11 matches `AMPLIFY_VARIABLES` and `SECRET_VARIABLES` name by name (`BACKUP_BUCKET` in the secret, `SENTRY_*` build-only); the loader's 5 seconds and `config.secrets_loaded`; `localRuntime()`'s two markers in CLAUDE.md, SECURITY and TESTING.
- **The release and migrate workflows.** DEPLOY §2 step 10, INCIDENTS §4 and design §4 match ND3's `release.yml` job for job: *Ready to release*, *Production's variables* (the only other job with `id-token`, no package code), *Build, then migrate production* (no `id-token`, migration last), *Deploy production* (tag, 20 minutes, ready); the `production` concurrency group shared with the migrate workflow's production job; three approvals; one-day artifacts behind "re-run within a day"; the role-name refusal. `migrate.yml`'s production job checks out the newest `release-<n>` tag and stops before the first release, as DEPLOY §2 and §5 and TESTING say. The load test's `site` input, `load-test-preview` and the refused default addresses match ND3's `load-test.yml`; `RPO_MINUTES_COPY=420`, `PRODUCTION_PROJECT_REF` and `PREVIEW_PROJECT_REF` match ND3's `restore-drill.sh`; the script's parts 1–9 and `-Environment` match ND3's `set-production-secrets.ps1`; `aws login --profile shakti` and `shakti-read` match ND1's `tooling.json` and pc-setup step 7.
- **The lead's two changes** are written in: 7 hours in INCIDENTS §6 and §11, DEPLOY §1 steps 9 and 11, DATABASE §10, API; `SENTRY_ORG` (`shakti-supreme`, as accounts and tooling name it) and `SENTRY_PROJECT` (`shakti-prime-web`) as variables of the environment `production` in DEPLOY step 4 and step 11.
- **No secret** in any added line (scanned for keys, tokens, project references; the AWS account id in accounts was there before and is not a secret).
- **History untouched:** no change to `CHANGELOG.md`, `docs/14-reviews/**`, another run file, an ADR body (0002 and 0005 status lines only), a dated row of DECISIONS (only the standing rule) or a closed phase's design. phase7.md and the PRD's IMP-02 and NFR-02 lines say preview where they said staging, as the inventory proposed for the lead to confirm.
- **Wording:** added lines searched for "now", "no longer", "replaced", "instead", "previous"; the hits are the accounts page's own record of the previous plan, "the secrets left from the previous stack" (a step) and ordinary uses. Lines stay single; DEPLOY gains lines only for the new preview procedure and its code blocks. The blueprint's diagram keeps its 81-column box; the Mermaid subgraphs renamed have no edge naming the old id.
- **Checks run here:** `python3 tools/integration/check-doc-links.py`: `bad 0`. `prettier --check README.md .claude/skills/migrate-hosted/SKILL.md` (through the lock): clean. The two suites that read these documents, through the lock: `packages/contracts/src/api/endpoints.test.ts` (reads `docs/06-api.md`'s routes) 57 passed; `packages/db/src/permission-matrix.test.ts` (reads `docs/07-security.md` §3.2) 128 passed.

**Not checked, and why**
- No journey was run, and none applies: the slice changes no code, screen or `en.json`, and this session cannot sign in to the journeys. Typecheck, lint, `test:security`, build and js-budget were not run, for the same reason.
- The Amplify console's labels, `aws amplifygen3`'s command forms, the file the download writes, the redeploy action (M2) and the adapter's handling of native packages (M1): nothing of Amplify can be run offline; ND5's trial records them.
- The documents were read against ND3's branch before the lead's integration commit exists; the integration should confirm `release.yml` passes `SENTRY_ORG` and `SENTRY_PROJECT` to the build step and `BACKUP_LATE_HOURS` is 7, as the documents say.
- Carried from the builder's report, for the owner: BLUEPRINT §12 and PRD NFR-03 still promise RPO ≤ 5 minutes while every other document says about 7 hours; exit-gate rows 1, 6, 7 and 8 stay "Done" on deleted environments.

**Verdict:** mergeable once ND2 and ND3 are on `main`. M1 and M2 become follow-ups (M1 before the trial's PC deploy); L1 to L4 are one-line fixes the lead can take at integration; L5 is a follow-up on a list older than this slice.

### 19-12-2026, the lead's triage
All seven findings are fixed by the lead at integration.
- **M1:** DEPLOY §2 step 3 builds preview in WSL's Ubuntu, in a clone inside Ubuntu's home folder, with the AWS CLI for Linux, so the native packages match Amplify's Linux compute.
- **M2:** a pass line of the trial in the design's §5, "Deploy again", with the follow-up named if Amplify has no such action.
- **L1, L2, L4:** as the review says. L4's design row names both ways a deploy happens.
- **L3:** `NODE_OPTIONS=--max-old-space-size=4608` on the preview build; the trial confirms the build fits WSL's memory.
- **L5:** DEPLOY names `qstashSchedules()` as the list's source in place of the copied nine.
