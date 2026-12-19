# ND4 The documents (the new deployment)

| | |
|---|---|
| Branch | `feat/nd4-documents` on GitHub, from the design's branch (`main` `956d810f0` and the design) |
| Runs on | seat 4 (seats protocol v2.1): the inventory now (a `brief` lane), the build once ND2 and ND3 have merged; the lead integrates on the PC |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the runbooks the owner follows for production |
| Usage | briefed by the lead on the PC, Opus 5.5 at high, 19-12-2026 |
| State | briefed |
| Next step | the inventory (seat 4, brief lane); the build after ND2 and ND3 merge; review (seat 1) |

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

## Review
