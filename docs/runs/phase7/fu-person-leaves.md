# When a person leaves (fu-person-leaves)

| | |
|---|---|
| Branch | `fix/fu-person-leaves` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who can sign in |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from part 2 of the review of `feat/vs-settings-people` |
| State | briefed |
| Next step | the build |

## Brief
Found by reading and by running, on `main`:

1. **Marking a person as left does not close their sign-in.** *Mark as left* (HR) ends the staff record; the sign-in, the open pages and the field app go on until an Executive also presses *Suspend*, and nothing says so. Build now, whatever the owner decides about closing it by itself:
   - HR's question says in plain words that the person can still sign in, when they can, and who closes it.
   - **Every Executive of the company is told at once** (a notice) and sees it among what waits (Home, Team members) until it is done: "<name> left on <day> and can still sign in", with *Suspend* one press away. It goes when the sign-in is closed, by whatever way.
   - A last day in the future: told on the day, not before; a person taken back into the staff list is no longer named.
   - **Leave room for the owner's answer:** one named default in `workshop-defaults.ts` decides between telling the Executives (now) and closing the sign-in by itself on the day after the last day. Build both, with their tests; the default stays *tell* until the lead says otherwise. Closing by itself never closes the last Executive.
2. **The last Executive** is counted over the whole group, whatever companies they hold. With two Executives of all companies and one of a single company, the two suspending each other at the same moment both succeed, and nobody is left who may manage people of the other companies. One who holds every company must remain, and whoever acts must still be active once the lock is theirs. Two real connections in the test, for suspend, for a role taken away and for both mixed.
3. **An invited person suspended before their first sign-in and reactivated becomes active with no password,** and counts as an Executive who remains. Reactivate gives back the status of before; only somebody who can sign in counts.
4. **`offboarded` is set by no command,** so *Left* and its sentence are never reached. With point 1 the status and the words mean what they say, or go.
5. What of a person who left still stands in their name (open leads, visits to come, approvals, a team they lead): the page that lets them go lists it and leads to *Move all leads* and the rest. The reads exist; no new rule of who gets what.

**Beside you:** `fix/fu-two-tabs` changes the form for a person's roles (two Executives on one person); `feat/vs-people-hr` draws the staff list and a person's page anew and will take this in; `fix/fu-leave-cancel` (in pull request 486) asks about approved leave in the same question: take in `origin/fix/fu-team-day` first.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-person-leaves <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-person-leaves blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: two proofs for points 2 and 3

Both seen again by the reviews of `feat/vs-settings` (D4, D6, M1): an Executive whose only company is archived counts as one who remains, though they can open nothing: they do not count. And somebody let back who never signed in reads "with their own password", stands under Working and cannot be invited again: with the status of before, *Send the invitation again* is their way in, and the sentence says so.

## Review
