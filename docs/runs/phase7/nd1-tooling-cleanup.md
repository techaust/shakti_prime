# ND1 Tooling clean-up (the new deployment)

| | |
|---|---|
| Branch | `feat/nd1-tooling-cleanup` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 1 (seats protocol v2.1); the lead integrates on the PC |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the tooling every session starts with |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026; built by seat 1, Opus 5.5 at high, on the seat's own account, 19-12-2026 (early check and done) |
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
  - `tools/secrets/make-vapid-keys.ps1` line 18 and `set-production-secrets.ps1` name Vercel: also ND3's.

**Assumptions:**
- **`AWS_PROFILE=shakti` for `aws-mcp`:** without it, the proxy reads the default profile, which `aws login --profile shakti` does not sign in. I set the environment variable rather than add a `--profile` argument, because every AWS SDK honours `AWS_PROFILE` and I could not check the proxy's own flags offline. Whether `mcp-proxy-for-aws` accepts `aws login`'s session credentials depends on its botocore version. The trial's first `aws-mcp` start on the PC confirms it; if it fails there, `aws configure export-credentials --profile shakti` is the fallback to try.
- **AWS CLI out of the `winget` list in step 1:** the brief names AWS's own installer, and a `winget` install would put a second CLI on the PATH.
- **`tools/pc-setup/claude-memory/*.txt` left as they are:** they are the PC's memory as held on 04-11-2026, a record and not steps, and several still name Vercel and `claude-shakti`. Rewriting them would falsify the record. ND4 or the owner may decide to drop the Vercel notes when the memory is next refreshed.
- **"The GitHub workflows" kept** in `slice-builder.md`'s hosted list, so the rule does not get weaker. The brief named the five services that replace Vercel.
- **Narrowing the link checker's pattern:** the brief only said "still covers". I narrowed it to the five names so that it matches `detect` in `.claude/tooling.json`. If the removed skill is ever reinstalled, the check now reads it instead of skipping it.
- The install line's `--skill` names are still unrun (`npx` is forbidden), as the early check says.


## Review
