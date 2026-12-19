# ND2 The Amplify runtime and the secrets loader (the new deployment)

| | |
|---|---|
| Branch | `feat/nd2-amplify-runtime` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 2 (seats protocol v2.1); the lead integrates on the PC |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): start-up configuration, secrets, the request id the audit trail records |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026; built on seat 2, Opus 5.5 at high, on the seat's own account (early check, done and fixes, 19-12-2026) |
| State | fixed |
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

### 19-12-2026, seat 2: early check
Points 1, 2, 3 and 5 are built with their tests; points 4, 6 and 8 (comments, `.env.example`, the Tally and print comments) came with them. Point 7 (`amplify.jsonc`) and point 9's list wait for the next lane. Skills loaded: none (the brief names none; no screen, table or command).

**What changed**
- The hosted marker: `apps/web/src/auth/deps.ts` (`onHostedPlatform()`: `BOS_HOSTING` or `AWS_LAMBDA_FUNCTION_NAME`, set and not empty); `print/renderer.ts` (`@sparticuz/chromium` for `BOS_HOSTING=amplify`); comments in `calls/simulated-incoming.ts`, `print/styles.ts`.
- The commit: `apps/web/src/build-commit.ts` (new, `builtCommit()` reads `process.env.BOS_COMMIT_SHA` written out in full, so the build's `env` block replaces it); `next.config.ts` (`env: { BOS_COMMIT_SHA }` only when set, and the Sentry release name); `app/api/v1/health/route.ts`; `observability/sentry-options.ts`; `packages/contracts/src/api/health.ts`; `turbo.json`'s build env list (`VERCEL_*` out, `BOS_COMMIT_SHA` in; nothing else in the file changed).
- The request id: `src/request-id.ts` (`x-amz-cf-id`, `SAFE_ID` admits `=`, limit still 128); `auth/mobile-sign-in.ts`; `actions/support.ts`; `observability/sentry-scrub.ts` (its own copy of the id rule for Sentry tags admits `=` too, or a CloudFront id was dropped from every event); every test that sent `x-vercel-id`.
- The loader: `apps/web/src/config/hosted-secrets.ts` (new: `loadHostedSecrets(env, read)`, `AMPLIFY_VARIABLES`, `SECRET_VARIABLES`, `BUILD_AND_LOCAL_VARIABLES`, `refusedSecretName()`, `secretRegion()`, `HostedSecretsError`); `config/secrets-manager-read.ts` (new: `GetSecretValue`, the ARN's region, the SDK's default credentials, the load's abort signal); `instrumentation.ts` (`register()` loads first on a hosted Node runtime, logs `config.secrets_loaded` with the count only, then `assertProductionConfig()`).
- `.env.example`: `BOS_HOSTING`, `BOS_SECRETS_ARN`, `BOS_COMMIT_SHA` with a comment, blank; `BACKUP_BUCKET` (commented) and `SARVAM_STT_MODE`, which the runtime already read but the file did not list; `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` out (ADR 0023: no AWS key anywhere). `scripts/measures/safety.ts` sorts `SARVAM_STT_MODE` as a setting.
- Comments that named Vercel: `auth/client-address.ts`, `integrations/tally/routes.ts` (Amplify's 6 MB; the parts keep their size), `packages/domain/src/ports/logger.ts`, and test titles and data (`webhooks/receive.test.ts`, `workers/qstash-schedules.test.ts`, `tests/ready.test.ts`, `tests/tally-connector.test.ts`). No name of Vercel is left in the files this slice owns.

**The package:** the lane note said `@aws-sdk/client-secrets-manager` was not given, so the first commit read it through an `import()` the tests do not reach. The lead's commit `9d45bef17` then added it to the branch, and it appeared in this worktree's `node_modules` at 13:36 (not installed by me). The second commit imports it directly and tests the read with `aws-sdk-client-mock`; `package.json` and the lockfile are only the lead's.

**Tests added or changed**
- `config/hosted-secrets.test.ts`, 40 new: a good secret loads and counts; nothing without `BOS_SECRETS_ARN`; refuses on no answer within 5 s (fake timers) and aborts the read; on a read error, naming only its kind; on no text, not JSON, a list, a string, null, number, object and null values, bad names (lower case, empty, `__proto__`); on each refused name (`BOS_*` four, `NEXT_*`, `NODE_*`, `AWS_*`, plain names, and names outside the secret's list such as `DATABASE_URL_MIGRATOR`, `FIELD_ENCRYPTION_KEY`, `LD_PRELOAD`, `PATH`), setting nothing; on a name already set; on an ARN that is not a secret's, before any read; no value in any message or stack; the region of the ARN; every `.env.example` name in exactly one list, no list naming what the file does not, the secret's list clear of the refused names.
- `config/secrets-manager-read.test.ts`, 4 new (mocked client: `SecretId`, region, abort signal; binary only; failure; a bad ARN reads nothing).
- `instrumentation.test.ts`, 4 new on `register()`: loads before the configuration check and logs only the count; refuses on a failed read before the check; without the ARN, the check names what is missing; not hosted, no read.
- `auth/deps.test.ts`: the Vercel cases are Amplify's; the local marker refused under `BOS_HOSTING` and under `AWS_LAMBDA_FUNCTION_NAME` (one `it.each`, 2 cases); empty markers are no marker. `test-clock.test.ts`, `tests/inbound-calls.test.ts`: the marker under Amplify's variables.
- `request-id.test.ts`, 2 new: a caller's `x-request-id` never wins over `x-amz-cf-id`; `=` admitted with the 128 limit kept, unsafe ids refused. CloudFront-shaped ids (56 characters ending `==`) in it, `instrumentation.test.ts`, `realtime/handlers.test.ts`, `sentry-scrub.test.ts` and the web suites (`actions`, `imports`, `outbox-route`, `ready`).
- `health/route.test.ts`: `BOS_COMMIT_SHA`, and a trailing line break is no commit.

**Checks**
- `pnpm --filter web typecheck`, `@shakti/contracts`, `@shakti/domain`: no errors.
- `pnpm exec eslint --max-warnings 0` on every folder and file touched: clean.
- `pnpm format:check`: "All matched files use Prettier code style!"
- Unit: web 228 files, 1714 passed, 1 skipped; contracts 32 files, 377 passed; domain 163 files, 4250 passed.
- `pnpm test:security` on 54331: db 109 files, 3548 passed; domain 178 of 179 files, 2728 passed, 6 failed, all in `tests/commands/visits.test.ts`, which this slice does not touch: the offer for Saturday "26-12-2026, 12:45 pm" comes back as "XX-XX-XXXX, 12:45 pm", most likely because the masking step reads its twelve digits as an identity number (not traced further). It depends on today's date (a week ahead lands on 26-12), not on this branch. Turbo stopped there, so the web suite ran alone: `pnpm --filter web test:security`, 70 files, 736 passed, 3 skipped.
- `pnpm build` with `BOS_COMMIT_SHA` set to a test value: compiled; the health route's chunk holds the value in place of `process.env.BOS_COMMIT_SHA`; no browser chunk holds it. The root `.env` is not read by `next build` (no `apps/web/.env`), so the build ran with none. `pnpm --filter web js-budget`: "Every page is within its budget (137 pages)."
- No list or search was added, so there is no `EXPLAIN` to give.

**Decisions the brief did not settle (for the lead's review)**
1. **A third list.** The brief asks for every `.env.example` name in exactly one of two lists. Some names no hosted runtime reads: the migrations' owner connection and role passwords, the tests' and journeys' switches, this machine's field key, Sentry's build-time upload values, the commit (written into the build), the Tally spike's. In the secret's list they could have been loaded into a running instance, and `DATABASE_URL_MIGRATOR` would hand it the tables' owner. They are in `BUILD_AND_LOCAL_VARIABLES` instead, and the test holds each name to exactly one of the three lists.
2. **The loader takes only the secret's own names.** On top of the design's refused names and prefixes, a name outside `SECRET_VARIABLES` is refused too (for example `PATH` or `LD_PRELOAD`, which would reach Chromium's process). A secret holding a name the code does not know fails at start, never quietly.
3. **`AWS_REGION` is in `AMPLIFY_VARIABLES`.** The design lists "the file and map values `proxy.ts` reads"; `AWS_REGION` is one, and the `AWS_` prefix keeps it out of the secret. AWS's compute sets it itself; if Amplify refuses a variable of that name, nothing needs setting.
4. **`BACKUP_BUCKET` is in the secret's list.** It is not a secret, but the design puts every value outside §3.6 in the secret, and production refuses to start without it. Now in `.env.example` (commented).
5. **A malformed `BOS_SECRETS_ARN` refuses to start** before any read, since the region comes from the ARN.
6. **The commit is read through `builtCommit()`.** Next's `env` block only replaces `process.env.BOS_COMMIT_SHA` written out in full, never `env.BOS_COMMIT_SHA` on a passed object, so the health route and Sentry's settings fall back to it. The build output shows the value in place.
7. **`=` in Sentry's tag rule.** `sentry-scrub.ts` kept its own copy of the id rule, so it gets the same `=`. I did not import `request-id.ts` there, because the browser's Sentry loads that file.

**Unfinished:** point 7 (`apps/web/amplify.jsonc`) and point 9 (the document lines for ND4). The whole-repository `pnpm lint` runs as the final check of the next lane.

### 19-12-2026, seat 2: done
The lead accepted the early check, all seven decisions included (lane 431). This lane did points 7 and 9 and ran every check of the run file. Skills loaded: none (the brief names none).

**What changed**
- `apps/web/amplify.jsonc` (new), as §3.8 writes it. Its comments say why there is no `backend` block (Supabase is the database, and the block would make Amplify create a backend of its own), why `install` never runs (the release builds in GitHub Actions and deploys the prebuilt output), and where Node 24 and `allowBuilds` come from. The file is strict JSON apart from its whole-line comments. The repository's Prettier would add trailing commas, so `// prettier-ignore` keeps the object as the design writes it.
- `apps/web/src/config/amplify-config.test.ts` (new, 3 tests): the file is strict JSON once its comment lines are left out, with no trailing comma; it holds exactly the design's object, so no `backend` block; it holds no variable's value.

**Checks (this lane, on the branch as pushed plus this lane's commits)**
- `pnpm typecheck`: 12 of 12 tasks successful.
- `pnpm --filter web test`: 229 files, 1717 passed, 1 skipped.
- `pnpm test:security` (turbo with `--continue --force`, on 54331):
  - db: 109 files, 3548 passed.
  - domain: 2728 passed, 6 failed, all in `tests/commands/visits.test.ts`. These are main's, fixed by #417, as the lead noted.
  - web: 70 files, 736 passed, 3 skipped.
- `pnpm build`: passed. `pnpm --filter web js-budget`: "Every page is within its budget (137 pages)."
- `pnpm lint` (whole repository, through the lock, last): exit 0, no error or warning.
- `pnpm format:check`: "All matched files use Prettier code style!" `python3 tools/integration/check-doc-links.py`: bad 0.
- Contracts and domain unit tests ran in the early check (377 and 4250 passed). Since then neither package changed.

**Point 9: document lines this slice makes untrue, for ND4**
- **DEPLOY §1 step 11** ("Vercel variables"): becomes two lists.
  - The plain Amplify variables are `AMPLIFY_VARIABLES` in `apps/web/src/config/hosted-secrets.ts`, with `BOS_HOSTING=amplify` and `BOS_SECRETS_ARN` (the secret's full ARN) added.
  - The secret `shakti-prime/<amplify environment>/app` holds every name of `SECRET_VARIABLES` as one JSON object of strings, set by the owner's script.
  - The names in `BUILD_AND_LOCAL_VARIABLES` go in neither.
  - Within the step:
    - The Sentry line: `release` is `BOS_COMMIT_SHA`, which the release's build step sets, not `VERCEL_GIT_COMMIT_SHA`. `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` belong to the release's build, not to the runtime.
    - The `BOS_ENVIRONMENT` line: drop "each environment's `main` deployments are Vercel's production target".
    - The files line: drop `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` (the execution role, ADR 0023). `AWS_REGION` is set by AWS's compute.
    - The `BACKUP_BUCKET` line: drop "with the files stack's access key"; it becomes "as the execution role". `BACKUP_BUCKET` goes in the secret.
    - The printing line: Fluid compute and the plan's memory become Amplify's compute. `@sparticuz/chromium` runs when `BOS_HOSTING=amplify`.
  - Step 12 gains a first bullet: before the configuration check, the instance loads the secret and refuses to start on no answer within 5 seconds, a value that is not one object of strings, a name the secret may not set, or a name also set in Amplify. The log line `config.secrets_loaded` carries only the count.
- **SECURITY §2** (the hosted-runtime bullet, "and which is not on Vercel"): becomes "and on which neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` is set". §2 has no line that names Vercel as the source of the visitor's address. If ND4 adds one, it is: "`X-Forwarded-For` as the platform sets it, taken only when it holds exactly one address" (`auth/client-address.ts`).
- **SECURITY §8** ("Secrets only in Vercel, EAS and the connector's encrypted local store"): becomes the environment's Secrets Manager secret, read at start, with the plain values in Amplify. **§9** ("Vercel: environment separation", "network restrictions to Vercel"): these follow ND3's and ND4's Amplify wording.
- **ARCHITECTURE**:
  - **§9**, Print and PDF: "`@sparticuz/chromium` on Vercel" becomes "on Amplify (`BOS_HOSTING=amplify`)".
  - **§12**, Configuration: "environment variables in Vercel" becomes "plain Amplify variables, and one Secrets Manager secret loaded by `register()` before `productionConfigProblems()` runs (`apps/web/src/config/hosted-secrets.ts`, ADR 0023)". The Sentry bullet's "`release` is the commit" may name `BOS_COMMIT_SHA`.
  - **§4** step 1, "Vercel routes the request": becomes Amplify's CloudFront, whose `x-amz-cf-id` is the request id.
- **API**:
  - The Request ID row: "Vercel's `x-vercel-id`" becomes "CloudFront's `x-amz-cf-id`", and the caller's id pattern `[\w.:-]{1,128}` becomes `[\w.:=-]{1,128}`.
  - The `/health` row: "the git commit Vercel built the deployment from (null anywhere else)" becomes "the commit the release built from (`BOS_COMMIT_SHA`, written into the build; null for a build made without it)".
  - §3 Tally: "a body over a function's 4.5 MB" becomes "a body over 4.5 MB, the parts' size (under Amplify's 6 MB)". The limit in code is unchanged.
- **TESTING §5** (the test clock, "not on Vercel"): becomes "with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set".
- **CLAUDE.md**, Environment variables ("… on localhost, 127.0.0.1 or [::1] and not on Vercel"): "and not on Vercel" becomes "and with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set" (added in the fix round, the review's finding 4).
- **SECURITY §1**, the diagram (`docs/07-security.md:43`, `subgraph BOS["BOS on Vercel"]`): becomes "BOS on Amplify" (added in the fix round, the review's finding 4).
- **The print appendix** (`docs/04-architecture-appendix/print.md`, options 1 and "Rendering on Linux or in a Vercel function"): it records the spike as it ran. What it should now say: the hosted renderer is Amplify's compute with `@sparticuz/chromium`, and printing there is still unmeasured (the trial).
- **INCIDENTS §1** ("In Vercel › Logs … with the request id"): becomes Amplify's logs (CloudWatch). The id there is CloudFront's.
- **files-setup §2 and §3** (the app user's access key and its rotation): these go with ND3's removal of the IAM user.
- **The phase 5 appendix** ("too large for a function (4.5 MB)"): this is a design record; at most, the same note as API §3.

**Still uncertain (for the trial, as the design says):**
- whether Amplify's compute sets `AWS_LAMBDA_FUNCTION_NAME` (`BOS_HOSTING` alone already marks the runtime);
- whether CloudFront drops a caller's own `x-amz-cf-id`;
- what `X-Forwarded-For` holds on Amplify;
- whether Amplify accepts or refuses a variable named `AWS_REGION`.

### 19-12-2026, seat 2: fixes
I applied findings 1 to 4 as the lead's triage says. Code: commit `03194f18e`.

1. **The caller's id on a hosted platform (medium).** `onHostedPlatform()` moved to the new `apps/web/src/hosting.ts`, which imports nothing; `auth/deps.ts` imports it from there. `platformRequestId(headers, env = process.env)` never takes `x-request-id` when either hosted marker is set, so a request that reached the app without `x-amz-cf-id` gets a new id. `incomingRequestId` takes the same `env`. `request-id.test.ts` has 3 new cases:
   - under `BOS_HOSTING` and under `AWS_LAMBDA_FUNCTION_NAME`, with no CloudFront id, the caller's id is refused and a new id is made;
   - in the same environments, CloudFront's id is still taken;
   - empty markers mean no platform, so the caller's id is taken.
2. **`chromiumForRuntime()` (low).** New `apps/web/src/print/renderer.test.ts` (6 tests) with `@sparticuz/chromium` mocked:
   - `BOS_HOSTING=amplify` gives the serverless path with its `args`, `setGraphicsMode = false` and one `executablePath()` call;
   - with no marker, the local production run, `BOS_HOSTING=Amplify`, an empty `BOS_HOSTING`, or only `AWS_LAMBDA_FUNCTION_NAME`, the result is `{}` and the serverless build is left untouched.
3. **A secret's name in Amplify's variables (low).** With `BOS_SECRETS_ARN` set, `loadHostedSecrets` refuses to start, before the read, when any name of `SECRET_VARIABLES` is set and not empty in the environment, whether or not the secret holds it. The message lists the names only: "the environment holds what only the secret may hold: …". The per-name check inside the secret's object could no longer be reached, so it is gone. Every name it covered is now caught before the read, and any other name is refused by the secret's own list. `hosted-secrets.test.ts` (43 tests, 3 new; 1 changed):
   - the name-in-both case, now refused before any read;
   - names in the environment that the secret lacks, listed without their values, with nothing read or set;
   - an empty variable counts as unset;
   - without the ARN, the environment's values stand.
4. **The ND4 list (low).** `CLAUDE.md` (Environment variables, "and not on Vercel") and `docs/07-security.md:43` (the diagram's "BOS on Vercel") are now in the done report's point 9 list.

**Checks (through the lock, slot database 54331)**
- `pnpm --filter web typecheck`: no errors.
- `pnpm exec eslint --max-warnings 0` on `apps/web/src/config`, `src/hosting.ts`, `src/request-id.ts` and its test, `src/auth`, `src/print`: clean.
- `pnpm --filter web test`: 230 files, 1729 passed, 1 skipped.
- `pnpm --filter web test:security`: 69 of 70 files passed; 735 passed, 1 failed, 3 skipped.
  - The failure is `tests/orchestrator-scan.test.ts`, "hands on from the start when its time is spent before any project". The scan handed on from company 4 instead of company 1. Run alone, it fails again, with a second case of the same file failing.
  - Both depend on what the slot database holds for companies 1 to 3. They passed on this database at 14:38, in the done lane's run, on code that is the same for this path. The reviewer's seat has run suites on this database since.
  - This round touches no orchestrator code. The scan takes its request id from its caller, not from `platformRequestId`, and no hosted marker is set in the suite.
  - I did not trace it further. A fresh database for the slot would settle it.
- `pnpm format:check`: "All matched files use Prettier code style!" Document link check: bad 0.

## Review

### 19-12-2026, seat 1: review of `945bb0220`
Reviewed against the brief, the design's §3, ADR 0023 and the slice-reviewer checklist, on `git diff 5ddf70bec..945bb0220` (the design's commit to the branch's head). Opus 5.5 at high, on seat 1's account. No critical or high finding: nothing blocks the merge.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `apps/web/src/request-id.ts:28-29` | A caller's `x-request-id` is still taken on a hosted runtime whenever `x-amz-cf-id` is absent. The design says the fallback is for "locally, in tests", but nothing restricts it to them, so "a caller cannot choose the request id on Amplify" rests on an unverified platform fact (the design's own trial items: that CloudFront's id reaches the compute and that a caller's own is dropped). | Amplify's compute receives requests without `X-Amz-Cf-Id` (a layer between CloudFront and the compute drops it, or a path does not go through CloudFront): every audit row and log line then carries whatever id the caller sent, so a caller can make their actions share an id with someone else's or hide among them. | Take the caller's header only off a hosted platform: move `onHostedPlatform()` from `auth/deps.ts` into a dependency-free module (for example `src/hosting.ts`, since the browser's Sentry loads `request-id.ts` and must not pull in `deps.ts`), have `platformRequestId` skip `x-request-id` when it is true (a new id is made instead), and add a case: hosted marker set, no `x-amz-cf-id`, caller's id refused. | plausible (code path read end to end; whether the header is ever absent on Amplify is the trial's) |
| 2 | Low | `apps/web/src/print/renderer.ts:53` | `chromiumForRuntime()`'s switch moved from `VERCEL=1` to `BOS_HOSTING=amplify` (brief point 1) with no test: nothing in `src` or `tests` calls it. | A later edit to the condition (for example to `hostedRuntime()`, or a typo in `'amplify'`) makes Amplify launch Playwright's Chromium, which is not there, and every PDF fails on the hosted runtime only, where no test runs. | A unit test with `@sparticuz/chromium` mocked: `{}` with no marker, with `BOS_HOSTING` other than `amplify` and with only `AWS_LAMBDA_FUNCTION_NAME`; the serverless path and `setGraphicsMode = false` for `amplify`. | confirmed (grep) |
| 3 | Low | `hosted-secrets.ts:216` | "Each value lives in one place" is enforced only for a name in both places. A name of `SECRET_VARIABLES` set as a plain Amplify variable, and absent from the secret, is taken silently. | During the trial someone pastes `DATABASE_URL` or `BETTER_AUTH_SECRET` into Amplify's variables; the instance starts, and the secret sits in Amplify's console and in the variables the deploy role downloads into the GitHub Actions build, the exposure ADR 0023 removes. | When `BOS_SECRETS_ARN` is set, refuse to start when a name of `SECRET_VARIABLES` is set and not empty in the environment before the load (name only in the message), with a test. The design does not ask for it, so a follow-up for the lead's call. | confirmed (code read) |
| 4 | Low | this file, point 9 list | The list of lines for ND4 leaves out `CLAUDE.md:109` ("… and not on Vercel"), the rule line for a hosted runtime, which this slice makes untrue. `docs/07-security.md:43` ("BOS on Vercel" in the diagram) is also unlisted, though ND4's general Vercel sweep covers it. | ND4 works from the list, and CLAUDE.md keeps telling every session that the marker is Vercel's. | Add to the ND4 list: CLAUDE.md, Environment variables, "and not on Vercel" becomes "and with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set". | confirmed (grep) |

**Checked and sound**
- **Fail-closed start.**
  - `register()` loads the secret first on a hosted Node runtime, then runs `assertProductionConfig()`. The tests prove the order: with the load the check passes, and a failed read throws the loader's error rather than the check's.
  - In Next 16.5.2, `prepare()` keeps a rejected `preparedPromise`, so a failed `register()` fails every request, and `unstable_preloadEntries` awaits `prepare()` before it loads any route module. No route module is evaluated before the secrets are in place.
  - The loader validates the whole object before it sets anything. It refuses on:
    - a timeout (5 s, started before the read, the abort passed to the SDK so its retries stop too);
    - a read error (the error's `name` only, no `cause` attached);
    - no text, JSON that does not parse (`JSON.parse`'s message not passed on), and a non-object, array or null;
    - a non-string value, and a name failing `^[A-Z][A-Z0-9_]*$` (`__proto__` included, with no name in the message);
    - a design-refused name or prefix, a name outside `SECRET_VARIABLES`, and a name already set and not empty;
    - a malformed ARN, before any read.
  - With no ARN it loads nothing and the check names what is missing. A retried `register()` after a failed configuration check fails again ("set in the environment as well"), so no partial state is reachable.
- **The local marker.** `localRuntime()` is false under either `BOS_HOSTING` or `AWS_LAMBDA_FUNCTION_NAME`, set and not empty. `hostedRuntime()` then holds, and `BOS_ENVIRONMENT=local` is refused by the configuration check. Tests cover both variables and the empty case, and the test clock and the simulated incoming call follow.
- **No secret in a log, an error or the bundle.**
  - The only log line is `config.secrets_loaded` with the count, and the test checks the logged calls hold no value. Every message names at most a name.
  - The SDK's default logger is a no-op.
  - The `env` block of `next.config.ts` holds only `BOS_COMMIT_SHA`, which is public. `hosted-secrets.ts` holds names only, and no client module imports it or the read.
- **No read at import time.** The new modules (`hosted-secrets.ts`, `secrets-manager-read.ts`, `build-commit.ts`) read nothing at import. There is no module-level `process.env` read of any secret name in `apps/web/src` or `packages/*/src` (searched, multi-line forms included). `deps.ts` and its imports, loaded before the secret, read nothing at import either.
- **The lists.**
  - Every name the runtime code reads (`apps/web/src`, `packages/{domain,db,voice,contracts}/src`) is in one of the three lists, apart from the platform's own (`NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PHASE`, `AWS_LAMBDA_FUNCTION_NAME`) and the `sign-in-check` script's.
  - `BUILD_AND_LOCAL_VARIABLES` holds only names no hosted runtime needs: the role passwords and the migrator are read only by `migrate.ts` and `bootstrap.ts`, and `FIELD_ENCRYPTION_KEY` and `AI_TRANSPORT` are refused by the check anyway.
  - `AMPLIFY_VARIABLES` matches §3.6.
- **The request id.**
  - `x-amz-cf-id` wins when present.
  - An empty, unsafe or comma-joined duplicate platform header gives a new id, never the caller's.
  - `SAFE_ID` admits `=` and keeps 128, and Sentry's tag rule follows. No `x-vercel-id` is left in code or tests.
- **The commit.** `builtCommit()` is read through `process.env.BOS_COMMIT_SHA` written in full, so the `env` block inlines it, and non-40-hex reads as no commit. `turbo.json` changes only the build's env list (`VERCEL_*` out, `BOS_COMMIT_SHA` in).
- **Scope and the rest.**
  - `amplify.jsonc` matches §3.8 exactly, with no `backend` block.
  - `.env.example` has the three names blank and no Vercel name, and its AWS keys are gone.
  - The package is the lead's commit, `@aws-sdk/client-secrets-manager@3.1191.0`, on the same `@aws-sdk/core` and `@smithy` versions as the other clients.
  - Every changed file is in ND2's ownership. No table, command, query, screen or copy changed, so checks 1 to 4, 6, 7 and 9 have nothing to review.

**Run here (slot database 54331, through the lock)**
- `vitest run` on `src/config`, `instrumentation`, `request-id`, `auth/deps`, `test-clock`, the health route, `observability`, `realtime/handlers` and `print`: 23 files, 272 passed.
- `pnpm --filter web typecheck`: no errors.
- The web security suites the slice changed (`actions`, `ready`, `inbound-calls`, `outbox-route`, `imports`, `tally-connector`): 6 files, 134 passed.

**Not run or not checkable here**
- I ran no journey: this session cannot sign in, and none changed. The ones that rest on `localRuntime()` (`calling.spec.ts` with the test clock, and the simulated incoming call's screen-pop) were read, not run; the unit and security tests above cover the marker they depend on.
- Not run again: `pnpm build`, `js-budget`, the whole `pnpm test:security`, `pnpm lint`. I rely on the builder's done report for those.
- Left to the trial (ND5), as the design says:
  - whether Amplify's compute calls `register()` as `next start` does;
  - whether `x-amz-cf-id` reaches the compute and a caller's is dropped (finding 1 removes the dependence);
  - whether CloudFront's ids use only `[A-Za-z0-9_=-]` (with `+` or `/`, every request gets a new id: safe, but the platform's id is lost);
  - Amplify's 6 MB body limit;
  - whether a variable named `AWS_REGION` is accepted.

### 19-12-2026, the lead's triage
All four findings are accepted and fixed before the merge, in one fix round on seat 2.
- **Finding 1 (medium), to fix as the review says:** `onHostedPlatform()` moves to a dependency-free `apps/web/src/hosting.ts` (`auth/deps.ts` imports it from there), and `platformRequestId` never takes the caller's `x-request-id` on a hosted platform; a new id is made instead. Add the case: hosted marker set, no `x-amz-cf-id`, the caller's id refused.
- **Finding 2 (low), to fix:** `chromiumForRuntime()`'s unit test, with `@sparticuz/chromium` mocked, for each case the review lists.
- **Finding 3 (low), to fix:** with `BOS_SECRETS_ARN` set, the loader refuses to start when a name of `SECRET_VARIABLES` is already set and not empty in the environment before the load, whether or not the secret holds it; the message names the name only. ADR 0023's point is that no secret sits in Amplify's variables. Its test.
- **Finding 4 (low), to fix:** add `CLAUDE.md` (Environment variables, "and not on Vercel" becomes "and with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set") and `docs/07-security.md:43` to the list for ND4.
