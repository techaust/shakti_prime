# The owner's label guard works again, and the merge workflow's gaps (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-merge-guard` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what decides that a change to the checks may merge |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
**The guard is dead.** `checks-ok-lapse.yml` takes the owner's `checks-ok` label off when a later push changes the checks. It runs on `pull_request_target`, which GitHub refuses by default on public repositories: every run since 03-12-2026 ends in `startup_failure` (its page says so: "GitHub restricts `pull_request_target` on public repositories by default"). `automerge.yml` trusts the label alone, so a commit pushed after the owner's approval can merge a change to the checks that the owner never read. Merge this slice before every other follow-up that changes the checks. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **The merge workflow judges the label itself.** It runs from `main` on `workflow_run`, the schedule and a hand start, so it needs no new trigger. Before it merges a pull request that needs `checks-ok`, it finds the commit the owner approved, which is the pull request's head when the label was last added, and applies today's rule: the approval stands only if everything pushed since only took `main` into the branch, without a conflict, for every checks file and every `scripts` key. Otherwise it takes the label off, says why in the run's summary and skips. Move the judging code of `checks-ok-lapse.yml` over as it is; do not write a second version of it.
2. **The approved commit is found from GitHub's own records only** (the pull request's label events and the times GitHub created its runs or received its pushes), never from a commit's author or committer date, which the pusher sets. A label added before the head's own record exists, two pushes close together, a label taken off and added again, a force push, or a record that cannot be read: each one that leaves a doubt counts as not approved. Name in the report the exact records used and what each case does.
3. **`checks-ok-lapse.yml` goes,** with every document line and test that names it (`AGENTS.md` §8, `CLAUDE.md`, TESTING, slice-integration, INCIDENTS); `pull_request_target` is used nowhere, and a test in `merge-workflows.test.ts` keeps it so.
4. **A merge that answers with an error is checked.** When `gh pr merge` fails, read the pull request's state: if it merged, go on to delete the branch and start CI on `main`; if not, the run fails as today (#265).
5. **A red run caused by `main` is tried again once `main` moves.** Today a pull request whose latest CI run failed is skipped for good. When `main` has moved since that run, take `main` in as the `update` step does; a pull request that fails again on the same `main` is not tried again.
6. **A label is seen sooner.** Run the schedule every 30 minutes in place of twice a day. Do not add a trigger that runs a workflow file from a pull request's branch.
7. **The held run.** After a catch-up commit GitHub can hold the `pull_request` run (`action_required`), and the ruleset counts only that run. Find out from GitHub's documentation, through the installed `gh` and the workflow's own token, whether the workflow may re-run it; build it only if the token's present permissions allow, and otherwise leave the lead's step as documented.

**Early check:** points 1 to 3 with their tests.

**Files owned:** `.github/workflows/automerge.yml`, `.github/workflows/checks-ok-lapse.yml`, `apps/web/src/merge-workflows.test.ts`, `apps/web/src/merge-evals-gate.test.ts`, and the document lines of point 3.

**Do not touch:** `ci.yml`, `release.yml`, `migrate.yml` and every other workflow; the list of checks paths; who may merge; GitHub's settings and ruleset; any live run of a workflow (everything is tested offline, as `merge-workflows.test.ts` runs the definitions today).

**Review checklist:** no way for a push after the label to reach `main` unread, including by racing the label; every doubt fails closed; the token's permissions grow by nothing not named; no value from a pull request reaches the shell except through `env`; the loop of point 5 ends; the tests run the real definitions from the workflow file.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-merge-guard <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-merge-guard blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
