# ND1 Tooling clean-up (the new deployment)

| | |
|---|---|
| Branch | `feat/nd1-tooling-cleanup` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 1 (seats protocol v2.1); the lead integrates on the PC |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the tooling every session starts with |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026 |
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

## Review
