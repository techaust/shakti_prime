# Signing out a phone, from every screen

| | |
|---|---|
| Branch | `fix/fu-phone-signout` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): ending a phone's sign-in, and what stays on it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Three gaps around the end of a phone's sign-in, found by SR1's reviews and by fu-field-jobs. Read SR1's run file (`sr1-sessions-lockout.md`, R4 and both reviewers' second checks), fu-field-jobs' (`git show origin/fix/fu-field-jobs:docs/runs/phase7/fu-field-jobs.md`), phase 4's design §8 and API §3.1 first. **Needs:** fu-field-jobs changes the same app and merges first: take `origin/fix/fu-field-jobs` in only at the prep, and keep out of its files where you can.

1. **Sign out on the code screen reaches the office.** The refresh answers `second_factor_due` there, so `/auth/mobile/revoke` cannot be called. Let it take the phone's own live refresh token, by the same checks the refresh makes of it, and end that phone's row alone. A rotated, foreign or ended token gets the refresh's own answer and changes nothing. No code is asked to sign out.
2. **The alerts to that phone stop** with its row, by every way it ends: signed out there, signed out at the office, replaced by another person's sign-in, thirty days without use. Name each way in a table with its test.
3. **What stays on the phone.** Today every sign-out leaves records, drafts and unsent work on the phone until another person signs in. Decide by the design's own words (FLD-02, DP1, SECURITY's lines on a lost phone) and write the rule down: a person's own sign-out, a sign-out by the office, too many wrong PINs. Unsent work is never lost without the person being told; a phone the office signs out keeps nothing that names a customer once it hears so, if the design asks it. If the documents leave a real choice, build points 1 and 2, and ask with your advice.
4. **"No place was sent"** and the other words of fu-field-jobs are its own: nothing here.

**Early check:** points 1 and 2 on the server, with their tests, and point 3's rule.

**Files owned:** the revoke route and its contract, `apps/field/src/auth/session.ts` for sign-out, the push token's row, their tests; API §3.1 and SECURITY's lines.

**Do not touch:** the refresh's retry rules and the code check of SR1; the jobs' screens and drafts beyond calling what empties them.

**Review checklist:** no token of another phone or person ends anything; a sign-out with no signal, then a signal; the random run of `session-random.test.ts` with sign-outs from every state; no alert to a phone that ended; nothing secret in a log.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-phone-signout <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-phone-signout blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
