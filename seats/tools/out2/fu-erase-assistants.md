# An erasure reaches what the assistants wrote and what we sent

| | |
|---|---|
| Branch | `fix/fu-erase-assistants` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it erases personal data, by definers and a nightly job |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026 |
| State | outline, to be drafted into a brief; production waits for it |
| Next step | the brief lane; the build waits for `fix/fu-erase-own` and `fix/fu-joined-retention` |

## Brief
Found by `fu-erase-own` (its fifth question), on `main` today. **Needs:** `fix/fu-erase-own`, `fix/fu-joined-retention`.

1. **What stays after an erasure and after the 24-month clean-up,** read from the code: the text of the assistants' drafts (`agent_actions`, `inbox_items`, runs and traces kept), a lead's facts in what an assistant proposed, the words of our own WhatsApp messages and templates' filled fields, the Chief of Staff's notes, Ask's answers that name a customer. For each: what it holds, how it shows whose it is, how long it is kept today and why.
2. **What goes and what stays.** The words go with the person; what an assistant did, when, and who decided stays without them, since the promotion of an assistant and the audit trail count it. A message we sent to a person is theirs as one they sent is.
3. **Both ways:** the erasure on request, by the functions of `fu-erase-own`, and the nightly clean-up, by those of `fu-joined-retention`; the person's copy of their data holds them too.
4. **The list stays whole:** each table takes its place in `PRIVACY_COVERAGE` and `PRIVACY_SHARED`, so a new assistant's table fails the suite until it does.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-erase-assistants <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-erase-assistants blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
