# ND1 Tooling clean-up (the new deployment)

| | |
|---|---|
| Branch | `feat/nd1-tooling-cleanup` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 1 (seats protocol v2.1); the lead integrates on the PC |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the tooling every session starts with |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026; built by seat 1, Opus 5.5 at high, on the seat's own account, 19-12-2026 (early check, done and fixes) |
| State | briefed |
| Next step | build (seat 1), then review (seat 4) |

## Brief
Take Vercel's hosting tools out of the project's tooling, keep Vercel's coding skills, and add what the new deployment needs, as [the design](../../03-roadmap-appendix/new-deployment.md) §1 and §6 say. Points settled here:

1. **`.mcp.json`:** the `vercel` server goes; nothing else changes.
2. **`.claude/tooling.json`:** the `vercel` entry goes. `vercel-agent-skills` stays, narrowed to the five kept skills (`vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-native-skills`, `web-design-guidelines`, `writing-guidelines`): its `detect` pattern must not match `vercel-cli-with-tokens`, and its install line installs only those (name each skill if the installer takes names; otherwise say in the report what the owner runs). The AWS entry (`aws-mcp`) names Amplify's CLI need in its note: `aws amplifygen3`, which needs an AWS CLI newer than 2.39.3. Every other entry stays.
3. **`.claude/skills/vercel-cli-with-tokens/`** goes, with its entry in `skills-lock.json`.
4. **`.claude/hooks/tooling-check.mjs`:** its cloud note and any list name the services in use (Context7, Supabase, Upstash, AWS, Sentry and the rest), not Vercel; its tests, if any, follow.
5. **`.claude/agents/slice-builder.md`:** the hosted services it forbids are Supabase, Amplify, Upstash, AWS and Sentry; no other line changes.
6. **`tools/pc-setup/**`:** every step that installs, signs in to or checks Vercel goes; a step for the AWS CLI 2.39.4 or later, from AWS's installer in a PowerShell window opened from the Start menu, is added where the AWS sign-in is.
7. **`tools/integration/check-doc-links.py`:** its vendored-skills pattern still covers the five kept skills; nothing else changes. Run it: it must report bad 0 on your branch.
8. **Report for ND4:** list every line of `docs/runbooks/tooling.md`, `README.md` and `CLAUDE.md` that your change makes untrue, with what it should say. ND4 edits them; you do not.

**Early check (Tier B):** once points 1 to 4 are committed with `node .claude/hooks/tooling-check.mjs` run and its output pasted into the report, push `report: nd1-tooling-cleanup early check` and stop.

Files owned: `.mcp.json`, `.claude/tooling.json`, `.claude/hooks/tooling-check.mjs` (and its tests), `.claude/skills/vercel-cli-with-tokens/`, `skills-lock.json`, `.claude/agents/slice-builder.md` (the one line), `tools/pc-setup/**`, `tools/integration/check-doc-links.py`.

Do not touch: `docs/**`, `CLAUDE.md`, `AGENTS.md`, `README.md` (ND4); the kept skills' folders; `apps/**` and `packages/**` (ND2); `.github/**` (ND3).

Review checklist: no Vercel hosting tool remains installable from the project's files; the five kept skills still load and the link check still passes them; the tooling check prints the same lines as on `main` but for Vercel's; no credential in any file.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: nd1-tooling-cleanup <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's decision, a missing package, a refused tool), push `report: nd1-tooling-cleanup blocked` with the question and stop.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit unless this brief names it; an edit to a file another slice owns (the design's §6 lists them).
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (19-12-2026), each on its own branch from the design's:**
- `nd1-tooling-cleanup` (`feat/nd1-tooling-cleanup`): the Vercel plugin, MCP server and skill out of the tooling;
- `nd2-amplify-runtime` (`feat/nd2-amplify-runtime`): the hosted marker, the commit, the request id, the secrets loader, `amplify.jsonc`;
- `nd3-release-and-infra` (`feat/nd3-release-and-infra`): the release, the stacks, the scripts;
- `nd4-documents` (`feat/nd4-documents`): the documents, after ND2 and ND3 merge.

The names the four share are fixed in the design's §3; use them as written.

## Report

### 19-12-2026, seat 1: early check
Points 1 to 4 are in commit `7258032ea`.

**Built:**
- `.mcp.json`: the `vercel` server is gone; `shadcn` is the only project server.
- `.claude/tooling.json`: the `vercel` entry is gone. `vercel-agent-skills` now detects exactly the five kept skills, `^(vercel-react-best-practices|vercel-composition-patterns|vercel-react-native-skills|web-design-guidelines|writing-guidelines)$` (checked: it matches the five, not `vercel-cli-with-tokens`). Its install line names the five with `--skill`. `aws-mcp`'s install note now says that Amplify's command `aws amplifygen3` needs an AWS CLI newer than 2.39.3, and points to `tools/pc-setup/README.md`. No other entry changed.
- `.claude/skills/vercel-cli-with-tokens/` is deleted, and its entry is gone from `skills-lock.json`.
- `.claude/hooks/tooling-check.mjs`: Vercel is gone from the cloud note's list of services. The hook has no tests.

**`node .claude/hooks/tooling-check.mjs`, on the PC path (`CLAUDE_CODE_REMOTE` unset), in this worktree:**
```
[tooling-check] Shakti Prime — current phase: 3
Installed: shadcn, vercel-agent-skills
MISSING (needed now):
  - aws-mcp (mcp): User-scope MCP server: claude mcp add --scope user aws-mcp -- uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp; it serves the AWS skills through its retrieve_skill tool, and the aws-core plugin stays off for this project; Amplify's command `aws amplifygen3` needs an AWS CLI newer than 2.39.3 (2.39.4 or later, from AWS's installer, as tools/pc-setup/README.md says) — needs: AWS credentials (least-privilege IAM user)
Plugins to confirm via plugin listing (not visible on disk):
  - supabase (plugin): Anthropic plugin directory: "supabase" (by Supabase) — needs: Supabase sign-in or personal access token
  - context7 (plugin): Anthropic plugin directory: "context7" (by Upstash) — needs: Optional CONTEXT7_API_KEY for higher rate limits
  - frontend-design (plugin): Anthropic plugin directory: "frontend-design" (by Anthropic)
  - security-guidance (plugin): Anthropic plugin directory: "Security Guidance" (by Anthropic)
  - upstash (plugin): Anthropic plugin directory: "Upstash Redis" (by Upstash) — needs: Upstash account email + API key
  - github (plugin): Anthropic plugin directory: "github" (by GitHub) — needs: A personal access token, as docs/runbooks/tooling.md (Connection notes, GitHub) says
  - playwright (plugin): Anthropic plugin directory: "playwright" (by Microsoft)
  - sentry (plugin): Anthropic plugin directory: "sentry" (by Sentry) — needs: Sentry sign-in
Coming in phase 4:
  - expo (plugin): Anthropic plugin directory: "expo" (by Expo) — needs: Expo account
```
**With `CLAUDE_CODE_REMOTE=true`:**
```
[tooling-check] Shakti Prime — current phase: 3 — cloud session
Plugins and MCP servers (Context7, Supabase, Upstash, AWS, Sentry and the rest) are
signed in on the owner's PC only; nothing is to be installed here. The project's skills and
agents in .claude/ work. Steps that need the PC are marked local in docs/runbooks/hybrid.md.
```
**Compared with the same hook on the branch's base (`5ddf70bec`, run from a scratch copy):** three lines differ, and nothing else. `vercel` is gone from "Installed". The `aws-mcp` line has the Amplify CLI note added. "Vercel, " is gone from the cloud note. `aws-mcp` shows as missing both before and after, because this VM has no user-scope MCP servers.

**Checks:**
- `pnpm exec prettier --check .mcp.json .claude/tooling.json skills-lock.json .claude/hooks/tooling-check.mjs`: All matched files use Prettier code style. Prettier rewrote `.mcp.json` once, after the edit.
- `pnpm exec eslint .claude/hooks --max-warnings 0`, through the lock: exit 0, no output.

**Assumptions:**
- I could not run the install line, because `npx` is forbidden to a builder and no hosted call is allowed. The `skills` CLI takes `--skill <names...>` (`-s`) after `-a`, as far as I know. If the owner finds that it does not, the fallback is to run `npx skills add vercel-labs/agent-skills -a claude-code` and then delete the `vercel-cli-with-tokens` folder under `.claude/skills/` and its `skills-lock.json` entry.
- The AWS note sits at the end of `aws-mcp`'s `install` text and not in a new `note` field, because the hook prints only `install` and `signIn`.

**Next (after continue):** point 5 (`slice-builder.md`), point 6 (`tools/pc-setup/**`), point 7 (`check-doc-links.py`, bad 0), and point 8 (the list for ND4).

### 19-12-2026, seat 1: done
The lead accepted the early check and added one change: `aws-mcp`'s sign-in. Points 5 to 8 and that change are in commits `783ebfb0e` and `fd2db89db`.

**Built:**
- `.claude/tooling.json`:
  - `aws-mcp`'s `signIn` is now "aws login --profile shakti, as an IAM admin user, never the root account (tools/pc-setup/README.md)", as the lead asked.
  - Its install line now adds `-e AWS_PROFILE=shakti`, so the server reads the profile that `aws login` signs in (see Assumptions).
- `.claude/agents/slice-builder.md` (point 5): the hosted services it forbids are now "Supabase, Amplify, Upstash, AWS, Sentry, the GitHub workflows". No other line changed.
- `tools/pc-setup/` (point 6):
  - `README.md` step 1: the AWS command line is no longer in the `winget` list, and the step says it comes from AWS's own installer in step 7.
  - `README.md` step 7: the bullet for the `claude-shakti` access key is replaced by two bullets:
    - the AWS CLI 2.39.4 or later, from AWS's installer (`msiexec.exe /i https://awscli.amazonaws.com/AWSCLIV2.msi`) in a PowerShell window opened from the Start menu, then a check with `aws --version`;
    - the sign-in, `aws login --profile shakti`, as an IAM admin user and never the root account, with no access key made or kept.
  - `claude-settings/project-settings.local.json`: `vercel` is gone from `enabledMcpjsonServers`.
  - `claude-settings/user-mcp-servers.json`: `aws-mcp` gets `"env": { "AWS_PROFILE": "shakti" }`.
  - No other step installed, signed in to or checked Vercel.
- `tools/integration/check-doc-links.py` (point 7): the vendored-skills pattern now names the five kept skills and ends at their folder: `^\.claude/skills/(vercel-react-best-practices|vercel-composition-patterns|vercel-react-native-skills|web-design-guidelines|writing-guidelines)/`. Checked: it matches 131 of the 137 tracked Markdown files under `.claude/skills/`, all in those five folders, and the six project skills stay checked.
- The `tooling-check` hook has no tests, and I added none: the brief asks for tests only if any exist. Its before-and-after output is in the early-check report. Since then, only the `aws-mcp` line changed, by the new `signIn` and `-e AWS_PROFILE=shakti`.

**Checks, all through the lock:**
- `pnpm format:check`: All matched files use Prettier code style! (exit 0).
- `pnpm typecheck`: Tasks: 12 successful, 12 total (exit 0).
- `pnpm exec eslint .claude/hooks --max-warnings 0` and `pnpm exec eslint tools/integration --max-warnings 0`: exit 0, no output. `tools/pc-setup` holds no file ESLint lints, so ESLint refuses the folder.
- `python3 tools/integration/check-doc-links.py`: bad 0. Before that, it reported `bad 1`: the early-check report's own fallback line named the deleted skill's folder without a trailing `/`. I reworded that line.
- No unit tests, `test:security`, copy-lint, build or journeys apply: no package, `apps/**` or `en.json` file is touched.
- Review checklist:
  - `git grep` outside `docs/` and `CHANGELOG.md` finds no `mcp.vercel`, `vercel-cli` or `"vercel"` server. The only hit is a frozen memory note (see Assumptions).
  - The five kept skills are unchanged and still exempt from the link check.
  - No credential is in any changed file. The only new value is the profile name `shakti`.

**Report for ND4 (point 8): lines this slice makes untrue**
- `docs/runbooks/tooling.md`:
  - Line 19, the `vercel` row (`MCP (.mcp.json)`, Vercel sign-in): delete the row.
  - Line 21, the `vercel-agent-skills` row ("without `vercel-optimize`, which the install adds…"): it should read "skills (`.claude/skills`): the five kept, `vercel-react-best-practices`, `vercel-composition-patterns`, `vercel-react-native-skills`, `web-design-guidelines` and `writing-guidelines`, installed by name (`--skill`)".
  - Line 24, the `aws-mcp` row's sign-in ("The read-only IAM user `claude-shakti`"): it should read "`aws login --profile shakti`, as an IAM admin user, never the root account; the server reads that profile (`AWS_PROFILE=shakti`)".
  - Line 34, the AWS note (`aws configure` credentials for `claude-shakti`, `tools/secrets/set-aws-login.ps1` saving an access key): it should say:
    - `aws-mcp` runs through `uvx` with the profile `shakti`, which `aws login --profile shakti` signs in (region `ap-south-1`);
    - no IAM user's access key is made or kept;
    - the CLI must be 2.39.4 or later, because `aws amplifygen3` needs a version newer than 2.39.3 ([tools/pc-setup](../../../tools/pc-setup/README.md) step 7);
    - the `PYYAML_FORCE_LIBYAML=0` sentence stays.
    The files-bucket sentence ("rather than widening the user") belongs with ND3's `files.yaml` change.
  - Line 35 ("**Supabase, Upstash and Vercel** hold no project…"): it should name Supabase and Upstash only, and since the stack is now chosen (stack A), say that they stay signed out until the trial (ND5).
- `README.md`: no line is made untrue by this slice. Setup and Commands name no Vercel tool or AWS sign-in.
- `CLAUDE.md`: no line is made untrue by this slice. Its Vercel lines (109, 162) are runtime and region text, which belong to ND2 and ND4's own rewrite. Its tooling section names no Vercel tool.
- Beyond the three, for ND4:
  - `docs/01-blueprint.md` line 749, the "Vercel MCP" tooling row: delete it.
  - `docs/runbooks/hybrid.md` lines 23, 47 and 130 list "Vercel" among the cloud's absent tools: drop the word.
  - `docs/runbooks/files-setup.md` lines 12 and 23 name the user `claude-shakti`, which is deleted and no longer planned: ND3 and ND4.
  - `tools/secrets/set-aws-login.ps1` (ND3's folder) saves a `claude-shakti` access key, which `tools/pc-setup/README.md` no longer names. It is ND3's to delete or rewrite.
  - `make-vapid-keys.ps1` (in `tools/secrets`) line 18 and `set-production-secrets.ps1` name Vercel: also ND3's.

**Assumptions:**
- **`AWS_PROFILE=shakti` for `aws-mcp`:** without it, the proxy reads the default profile, which `aws login --profile shakti` does not sign in. I set the environment variable rather than add a `--profile` argument, because every AWS SDK honours `AWS_PROFILE` and I could not check the proxy's own flags offline. Whether `mcp-proxy-for-aws` accepts `aws login`'s session credentials depends on its botocore version. The trial's first `aws-mcp` start on the PC confirms it; if it fails there, `aws configure export-credentials --profile shakti` is the fallback to try.
- **AWS CLI out of the `winget` list in step 1:** the brief names AWS's own installer, and a `winget` install would put a second CLI on the PATH.
- **`tools/pc-setup/claude-memory/*.txt` left as they are:** they are the PC's memory as held on 04-11-2026, a record and not steps, and several still name Vercel and `claude-shakti`. Rewriting them would falsify the record. ND4 or the owner may decide to drop the Vercel notes when the memory is next refreshed.
- **"The GitHub workflows" kept** in `slice-builder.md`'s hosted list, so the rule does not get weaker. The brief named the five services that replace Vercel.
- **Narrowing the link checker's pattern:** the brief only said "still covers". I narrowed it to the five names so that it matches `detect` in `.claude/tooling.json`. If the removed skill is ever reinstalled, the check now reads it instead of skipping it.
- The install line's `--skill` names are still unrun (`npx` is forbidden), as the early check says.

### 19-12-2026, seat 1: fixes
Both findings are fixed as the lead's triage says, in commit `94624ce55`.

**Built:**
- **Finding 1:** `aws-mcp`'s install line in `.claude/tooling.json` now reads `claude mcp add --scope user aws-mcp -e AWS_PROFILE=shakti-read -- uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp`, with the name before `-e`. No other file in `tools/pc-setup/**` or `.claude/` holds the line (`git grep "claude mcp add"`; the pc-setup README names only `claude mcp add --scope user`, with no `-e`).
- **Finding 2, option (a):** the AWS MCP server reads the read-only profile `shakti-read`.
  - `.claude/tooling.json`: `-e AWS_PROFILE=shakti-read`, and `signIn` is now "aws login --profile shakti-read, as the read-only IAM user (AWS's ReadOnlyAccess policy, console sign-in only, no access key); the admin profile shakti is the owner's own, and no agent's tool reads it (tools/pc-setup/README.md)".
  - `tools/pc-setup/claude-settings/user-mcp-servers.json`: `aws-mcp`'s `env` is `"AWS_PROFILE": "shakti-read"`.
  - `tools/pc-setup/README.md` step 7: the one sign-in bullet is now two profiles, with no access key made or kept:
    - `aws login --profile shakti-read`, as the read-only IAM user (`ReadOnlyAccess`, console sign-in only), the only profile `aws-mcp` reads;
    - `aws login --profile shakti`, as an IAM admin user, never the root account, the owner's own for the trial's and production's steps in a PowerShell window, which no agent's tool reads.

**`node .claude/hooks/tooling-check.mjs` (PC path, `CLAUDE_CODE_REMOTE` empty), the one changed line:**
```
  - aws-mcp (mcp): User-scope MCP server: claude mcp add --scope user aws-mcp -e AWS_PROFILE=shakti-read -- uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp; it serves the AWS skills through its retrieve_skill tool, and the aws-core plugin stays off for this project; Amplify's command `aws amplifygen3` needs an AWS CLI newer than 2.39.3 (2.39.4 or later, from AWS's installer, as tools/pc-setup/README.md says) — needs: aws login --profile shakti-read, as the read-only IAM user (AWS's ReadOnlyAccess policy, console sign-in only, no access key); the admin profile shakti is the owner's own, and no agent's tool reads it (tools/pc-setup/README.md)
```
Every other line, and the cloud path's whole output, is as in the done report.

**Checks, all through the lock:**
- `pnpm format:check`: All matched files use Prettier code style! Prettier named none of my files.
- `pnpm typecheck`: Tasks: 12 successful, 12 total (exit 0).
- `pnpm exec eslint .claude/hooks tools/integration --max-warnings 0`: exit 0, no output.
- `python3 tools/integration/check-doc-links.py`: bad 0.
- Both changed JSON files parse. No credential is in any changed file: the only new value is the profile name `shakti-read`.
- No unit tests, `test:security`, copy-lint, build or journeys apply, as in the done report.

**Changes to the list for ND4 (point 8):**
- `docs/01-blueprint.md` line 755, the `aws-mcp` row: it stays true ("AWS credentials (least-privilege IAM user)"), since the server reads only the read-only profile. ND4 may name the profile: "the read-only IAM user's profile `shakti-read` (`aws login`)".
- `docs/runbooks/tooling.md` line 24, the `aws-mcp` row's sign-in: it should read "`aws login --profile shakti-read`, as the read-only IAM user (`ReadOnlyAccess`, console sign-in only); the server reads only that profile (`AWS_PROFILE=shakti-read`)". This replaces the done report's text for line 24.
- `docs/runbooks/tooling.md` line 34, the AWS note: as the done report says, but with the profile `shakti-read` in place of `shakti`, the install command in the order `claude mcp add --scope user aws-mcp -e AWS_PROFILE=shakti-read -- uvx …`, and one more sentence: the admin profile `shakti` is the owner's own, for steps in a PowerShell window, and no agent's tool reads it.

**Assumptions:**
- `tools/pc-setup/README.md` step 7 runs both sign-ins "in that PowerShell window", the one opened from the Start menu for the AWS CLI, since `aws login` opens the browser from the owner's own shell.
- The read-only user is made by the owner when the trial (ND5) starts, as the triage says. The README does not say how to make it, because the brief's AWS steps belong to ND4's documents and the trial's runbook.
- Whether `mcp-proxy-for-aws` accepts `aws login`'s session credentials is still the done report's open assumption. The trial's first `aws-mcp` start checks it.


## Review

### 19-12-2026, seat 4: slice reviewer (cloud VM worktree `nd1-tooling-cleanup`), reviewed `54f9e4d16`

**Verdict:** no critical or high finding, so nothing blocks the merge. Fix finding 1 before the merge, because the fix is one line. Finding 2 is a medium follow-up, and it needs a decision from the lead or the owner.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `.claude/tooling.json:79` (`aws-mcp`'s `install`) | The install command, `claude mcp add --scope user -e AWS_PROFILE=shakti aws-mcp -- uvx …`, does not run. `-e, --env <env...>` takes a list of values, so it also takes `aws-mcp` as a second variable. The CLI's own help example puts `-e` after the name: `claude mcp add my-server -e API_KEY=xxx -- node ./my-server.js`. | The session hook prints this line as the step for the missing `aws-mcp`. Anyone who copies it on the PC gets `Invalid environment variable format: aws-mcp, environment variables should be added as: -e KEY1=value1 -e KEY2=value2`, exit 1, and no server is added. I got exactly this by running the line with `HOME` and `CLAUDE_CONFIG_DIR` set to a scratch folder. | Put `aws-mcp` before `-e`: `claude mcp add --scope user aws-mcp -e AWS_PROFILE=shakti -- uvx mcp-proxy-for-aws@latest https://aws-mcp.us-east-1.api.aws/mcp`. In the same scratch folder this order added `{"type":"stdio","command":"uvx","args":["mcp-proxy-for-aws@latest","https://aws-mcp.us-east-1.api.aws/mcp"],"env":{"AWS_PROFILE":"shakti"}}`. The ND4 text for `docs/runbooks/tooling.md` line 34 should use the same order. | Confirmed (reproduced) |
| 2 | Medium | `.claude/tooling.json:79-80`, `tools/pc-setup/claude-settings/user-mcp-servers.json:19-21`; the ND4 list above | The AWS MCP server now runs as the owner's **administrator** session. The sign-in is `aws login --profile shakti` "as an IAM admin user", and the builder's own `AWS_PROFILE=shakti` points the server at that profile. Before this slice, the server used the read-only user `claude-shakti`, and BLUEPRINT §20 (`docs/01-blueprint.md:755`) still says "AWS credentials (least-privilege IAM user)". No owner decision drops that rule. The ND4 list names blueprint line 749 but not line 755. | A PC session with `aws-mcp` connected can make any AWS call the proxy's tools offer, with administrator rights: delete the Amplify app, the SES identity or the files bucket's key policy. Only the written rule "no hosted change without the owner's go-ahead" stops a mistaken call. Before this slice, IAM refused such calls. | Choose one: (a) give the server a read-only identity, either a second profile signed in to a read-only role, or the proxy's own read-only switch if it has one (`--read-only` in `mcp-proxy-for-aws`; check its `--help` on the PC); or (b) keep the administrator session, record the owner's decision in DECISIONS, and have ND4 rewrite `docs/01-blueprint.md:755` to match. With either choice, add blueprint line 755 to the ND4 list. | Confirmed (configuration read end to end). That the proxy accepts `aws login`'s session credentials at all is plausible: the builder's assumption, which the trial checks. |

**Checked and sound:**
- **No Vercel hosting tool is left in the project's files:**
  - `.mcp.json` keeps only `shadcn`, and `tooling.json` has no `vercel` entry.
  - `.claude/skills/vercel-cli-with-tokens/` (its only file was `SKILL.md`) and its `skills-lock.json` entry are gone.
  - `project-settings.local.json` no longer enables a `vercel` server, and `user-settings.json` enables no Vercel plugin.
  - Outside `docs/`, `CHANGELOG.md` and other slices' folders, `git grep -i vercel` finds only:
    - the five kept skills' metadata and source URLs;
    - the copy-lint banned word;
    - `.gitignore`'s `.vercel/` line, which is harmless and in no slice's list;
    - the frozen memory notes.
- **The five kept skills:**
  - Each folder is unchanged, its `SKILL.md` `name` equals its folder and its `skills-lock.json` key, and the lock's hashes are untouched.
  - `detect`, `^(vercel-react-best-practices|vercel-composition-patterns|vercel-react-native-skills|web-design-guidelines|writing-guidelines)$`, matches the five and not `vercel-cli-with-tokens`.
  - `check-doc-links.py`'s `VENDORED` names the same five, ends at the folder's `/`, and still checks the six project skills. My run printed `bad 0`.
- **The tooling check prints the same lines as on `main`, except Vercel's.** I ran the hook on this branch and on `origin/main`'s `.claude` and `.mcp.json`, extracted to a scratch folder. On the PC path, two lines differ:
  - `vercel` is gone from "Installed";
  - the `aws-mcp` line has the Amplify CLI note and the new sign-in, which the lead asked for.

  On the cloud path, the only difference is "Vercel, " removed from the note, whose list is the brief's.
- **`slice-builder.md`:** only the hosted-services line changed. Keeping "the GitHub workflows" in it keeps the rule as strong as it was.
- **`tools/pc-setup/README.md`:**
  - The AWS CLI is out of the `winget` list.
  - Step 7 installs the CLI with AWS's own `msiexec.exe /i https://awscli.amazonaws.com/AWSCLIV2.msi`, in a PowerShell window opened from the Start menu, checks `aws --version`, then signs in. This is the place the brief named.
  - No other step installs, signs in to or checks Vercel.
- **No credential in any changed file:** the only new value is the profile name `shakti`. All six JSON files parse.
- **Scope:** the diff touches only the brief's files and the run file. It touches no `docs/**`, `CLAUDE.md`, `README.md`, `apps/**`, `packages/**`, `.github/**` or kept skill.
- **Checks, run through `heavy.sh`:**
  - `prettier --check` on the changed JSON, the hook and the PC set-up folder: clean.
  - `eslint --max-warnings 0 .claude/hooks tools/integration`: exit 0.
- **The ND4 list (point 8)** is complete for `docs/runbooks/tooling.md`, `README.md` and `CLAUDE.md`. I checked with `git grep` for `vercel`, `mcp.vercel`, `vercel-optimize`, `claude-shakti`, `aws configure` and `set-aws-login`. The one gap is blueprint line 755 (finding 2).

**Not a finding, noted:** `tools/pc-setup/claude-memory/dev-environment.txt:18-24` still says the Vercel MCP server is in `.mcp.json`, and that `aws-mcp` uses `claude-shakti`'s `aws configure` keys. Step 5 copies these notes into a new PC's Claude memory. The folder's own note says the notes are a record of 04-11-2026 and the documents are the record, so the builder's choice to leave them stands. Refresh them when the memory is next refreshed.

**Not run or not checkable here:**
- **Install lines:** the `npx skills add … --skill <five names>` line was not run, because a reviewer runs no `npx` and makes no network call. Whether the `skills` CLI takes the five names after one `--skill` is unverified. The builder's fallback is in the report.
- **AWS sign-in:** `aws login --profile shakti` and the proxy's use of that session were not run, since nothing hosted is allowed. The trial (ND5) checks them.
- **Suites and journeys:** I ran no journeys. The slice changes no screen, route or `apps/**` file, so no journey spec covers it. `pnpm typecheck`, the unit tests and `pnpm test:security` were not rerun: the slice touches no TypeScript, package or migration, and the builder's typecheck was green. The gitleaks scan needs Docker, which a seat does not run. I read the diff instead and found no key-like literal.

### 19-12-2026, the lead's triage
Both findings are confirmed and fixed before the merge, in one fix round on seat 1.
- **Finding 1, to fix:** the reviewer's order, `claude mcp add --scope user aws-mcp -e AWS_PROFILE=… -- uvx …`, everywhere the line appears (`.claude/tooling.json`, `tools/pc-setup/**`).
- **Finding 2, to fix, option (a):** the AWS MCP server keeps a read-only identity, as BLUEPRINT §20 requires. It reads the profile `shakti-read`, signed in with `aws login --profile shakti-read` as a read-only IAM user (AWS's `ReadOnlyAccess` policy, console sign-in only, no access key), which the owner makes when the trial (ND5) starts. The profile `shakti` (an IAM admin user, never the root account) is the owner's own, for the trial's and production's steps in a PowerShell window, and no agent's tool reads it. So: `aws-mcp`'s install uses `-e AWS_PROFILE=shakti-read`, its `signIn` names the read-only profile and user, `user-mcp-servers.json` uses `shakti-read`, and `tools/pc-setup/README.md` step 7 signs in both profiles and says which is which. Add BLUEPRINT line 755 to the list for ND4 (it stays true: the server's identity is least-privilege).
