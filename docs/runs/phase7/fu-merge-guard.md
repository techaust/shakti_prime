# The owner's label guard works again, and the merge workflow's gaps (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-merge-guard` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what decides that a change to the checks may merge |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 5 (lanes 452 and 474), Opus 5.6 at high |
| State | built: points 1 to 6 and the tested-commit point; point 7 left as documented |
| Next step | the review lane, twice (Tier A) |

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

### 22-12-2026, seat 5 (lane 452): early check, points 1 to 3
Built in the cloud VM of seat 5. Points 4 to 7 are not started; the schedule and the trigger lines of `automerge.yml` are as they were. Skills loaded: none (the brief names none).

**What was built**
- `.github/workflows/automerge.yml`:
  - `CHECKS_PATH`: the list of checks paths, unchanged, now written once for the merge rule and the judging.
  - `APPROVED_COMMIT` (new, jq): finds the commit the owner approved.
  - `OWN_CHECKS` and `PUSH_JUDGE`: the lapse workflow's code moved over. Its only changes: it prints `stands` or why not in place of editing the label, `checks_path` comes from `CHECKS_PATH`, and it runs in a shell of its own (`bash -c`), so its error trap works whatever calls it.
  - `approval()` in the step reads the two records and calls both. `judge()` asks the merge rule twice, with the label and without it; where the answers differ the label is what lets the pull request through, and the approval must stand before anything follows (merge, taking `main` in, starting the live evals). Otherwise the label comes off, the summary says why, and the look goes on to the next pull request.
  - The job's permissions are unchanged (`contents`, `pull-requests`, `actions`: write); a test holds them.
- `.github/workflows/checks-ok-lapse.yml` is deleted.
- Documents: `AGENTS.md` §3 and §8, `CLAUDE.md`, TESTING §6, slice-integration §8, and two lines the change made untrue, SECURITY's and DEPLOY §1 step 4 e's "counts the label by its presence". INCIDENTS names neither the workflow nor the label, so nothing changed there.

**The records used (point 2).** Both are GitHub's own; no commit date is read.
1. `GET /repos/{repo}/issues/{number}/events`: the `labeled` and `unlabeled` events of `checks-ok` and the base changes, with `created_at` and `id`. Permission: `pull_requests=read` or `issues=read`.
2. `GET /repos/{repo}/activity?ref=refs/heads/{branch}`: every push to the branch with the time GitHub received it, its kind, and the head before and after it; the workflow's own catch-up pushes are in it. Permission: `contents=read`.

The permissions are what GitHub's `X-Accepted-GitHub-Permissions` header answered. A workflow run's creation time is not used: a push can have no run.

| Case | What happens |
|---|---|
| Nothing pushed since the label | Approved, nothing to compare |
| Pushes since the label | Judged as one push from the approved commit to the tested one, by today's rule |
| No record of the label, or its newest record is its taking off | Not approved |
| Taken off and added again | Counts from the last time it was added |
| Label before the head's own record: no push recorded before the label, or the newest record is not the tested head | Not approved |
| A push within the 60 seconds before the label, or in its second | Not approved: the owner may have read the head before it |
| Two pushes close together, one each side of the label | Not approved (the case above) |
| Force push, branch deleted or made again, or an unknown kind of record, since the label or in the minute before it | Not approved, even when forced back to the commit the owner read |
| Force push more than a minute before the label | No doubt: the owner read what it left |
| The pull request given another base since the label (`base_ref_changed`, `automatic_base_change_succeeded`) | Not approved: the owner read another comparison (added by me) |
| The records do not follow from one another back to the approved commit | Not approved |
| A record, a comparison or a file cannot be read | Not approved |

**Tests**
- `apps/web/src/merge-workflows.test.ts`: 36 cases, all on the definitions read from the workflow file. The lapse workflow's 12 judging cases kept, with the same scenes and reasons; 8 new on the approved commit; 10 new on the whole step with a stand-in `gh`; 3 new on the workflows (`pull_request_target` nowhere under `.github`, the permissions, no `${{` in the scripts); and the 3 on the checks list, one of them changed from "both copies equal" to "one copy".
- `apps/web/src/merge-evals-gate.test.ts`: 8 cases, `CHECKS_PATH` put before the rule.
- Nine faults put into the workflow one at a time (each doubt rule and both gates in the step) each failed at least one case.

**Checked against GitHub, reading only** (`gh api` GET; no workflow was started and nothing was changed)
- `approval()` was run on twelve merged pull requests at their merged heads, the branch's deletion record left out: it found the approved commit for each and every approval stands. Eight of them (#405, #422, #397, #417, #348, #390, #335, #329) were judged against `main` as it was before their merge. #405 was labelled 17:44, pushed 18:03 and merged; that push changed two worker files only, so it stands rightly. #433, #426, #414 and #419 were compared with today's `main`, which already holds them, so they show only that the records are read.
- Three pushes where the old workflow took the label off lapse here too: #350 (`pnpm-workspace.yaml`), #335 and #329 (`js-budget.json`). The fourth, #315, stands: it only took `main` in, and the old workflow still ran its first, blunter rule that day (today's dates from 30-11-2026).

**Checks**
- `pnpm typecheck`: 12 successful, 12 total. `eslint --max-warnings 0 apps/web/src`: clean. `pnpm format:check`: clean.
- `pnpm --filter web test`: test files 229 passed (229), tests 1768 passed | 1 skipped (1769).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page within its budget (137 pages).
- `check-doc-links.py`: one orphan, this run file, which the runs' index does not link yet (the lead's document).
- Not run: `pnpm test:security` and the journeys (no schema, command, query or screen touched). `EXPLAIN` does not apply. actionlint is not in the VM; the file parses as YAML.

**Not verified:** the workflow has not run on GitHub; it takes effect once merged. This pull request changes the checks, so the present workflow on `main` merges it on the label alone: **push nothing after the owner's label on this one.**

**Limits to know**
- GitHub records when the label was added, not which page the owner had open. A push more than a minute before the label, onto a page opened before it, counts as read. slice-integration now says to open the pull request afresh. Closing this needs the approval to name its commit, for example an owner's review comment, which GitHub stores with its commit: an owner decision, not built.
- A pull request of 300 changed files or more loses the label on any push after it, the workflow's own taking `main` in included (GitHub's comparison stops at 300). The old workflow never saw the catch-up pushes. Trusting them by their author was refused: any workflow in the repository pushes under that same name.
- A passing failure at GitHub while a record is read takes the label off, as the brief asks, so the owner now and then adds it again.
- Seen, not touched: the list of changed files is read for the pull request's current head, not for the tested commit. Two force pushes timed inside one look could hide a checks file from the rule, with no label at all. A fix would compare by commit; the lead may want it in the next lane.

**Assumptions**
- The minute before the label is my number: of the seven pull requests whose records I read in full, the shortest wait between a push and the owner's label was 81 seconds (#426).
- The approval is judged before `main` is taken in and before the live evals start too, not only before a merge, so a lapsed label is seen a CI run earlier.

### 22-12-2026, seat 5 (lane 474): done, points 4 to 7 and the tested commit
Built in the cloud VM of seat 5, on the early check as accepted.

**What was built** (all in `.github/workflows/automerge.yml`)
- **Everything the rule reads of a change comes from the tested commit** (the lead's added point). The changed files are the difference between two commits' own trees (`GET /git/trees/{commit}?recursive=1`, the tested commit and its merge base with `main`), in place of the pull request's own list; the `scripts`, the commits behind and the live evals' run were by commit already. A renamed file counts under both names. The list has no 300-file limit; a tree GitHub cuts short waits for the owner, as a cut list did.
  - The head is read again after everything is judged and before anything is done. When it moved, the look skips, says so and leaves the label alone.
  - The merge and the taking in of `main` stay bound to the tested commit (`--match-head-commit`, `expected_head_sha`).
  - Two gaps closed on the way: a `package.json` that could be read at neither commit counted as unchanged and now waits for the owner; and a list of a thousand files or more no longer has to fit in one shell argument, which would have stopped the look for every pull request.
- **Point 4:** when `gh pr merge` fails, the pull request is read up to five times over some seconds. Merged at the tested commit: the branch is deleted and CI started on `main`. Otherwise the run fails and says so, touching neither. A branch that cannot be deleted no longer keeps CI from starting on `main`.
- **Point 5:** a failed pull request goes through the same rule, with one line more: behind `main`, it takes `main` in; level with it, it is skipped. The loop ends there, since the new commit holds the `main` it was tested with, and only a later move of `main` starts it again. `hold`, a missing or lapsed `checks-ok`, a fork, a draft or a major bump stop it first. When `main` conflicts with it, the summary says so and the look does not fail, since its red CI run has told its author already.
- **Point 6:** the schedule is every 30 minutes, at 7 and 37 past. A test holds the three triggers as they were.
- **Point 7: not built; the lead's step stays as documented.** I could not establish that the workflow's token may re-run a held run:
  - `gh run rerun --help` names no permission. GitHub's documentation repository is refused by this session's `gh`, and I did not go round that.
  - This repository's own runs show no re-run by the workflow: the held run #51055271852 has attempt 1 `action_required` by `github-actions[bot]` and attempt 2 by `techaust`, and each re-run in the last 500 runs was started by `techaust`.
  - From memory, unverified: the call needs *Actions* write, which the token has, but GitHub holds these runs for a person so that a workflow does not start itself. Only a live try would settle it, which the brief rules out.
- **Documents:** `CLAUDE.md`, TESTING §6 and slice-integration §8 say all this. `docs/10-status.md`'s lines on the merge workflow and the lapse workflow are the lead's to close.

**Tests** (on the definitions read from the workflow file, `gh` a stand-in)
- `merge-workflows.test.ts`: 51 cases, 15 more than at the early check. Six are on what a look reads: the two force pushes inside one look (the pull request's own list shows a harmless file and its head is the tested one at each read, yet the checks file is found, and that list is never asked for), the head moved during the look, a cut list or an unreadable `package.json`, scripts, deleted and renamed checks files, and thousands of files. Three are on a merge that answers with an error, four on a failed CI run, one on the triggers, and one was split off.
- `merge-evals-gate.test.ts`: 8 cases, given the rule's two new inputs.
- Twelve faults put in one at a time, the old way of listing files among them, each failed at least one case.

**Checked against GitHub, reading only** (nothing started or changed)
- The tree comparison gave exactly GitHub's own list for six pull requests (#433, #422, #397 with 118 files, #405, #438, #350), in about 1.2 seconds each.
- The whole step was run on the five open pull requests with each change to GitHub printed in place of made: #441 not open (it had merged), #438 would take `main` in, #431 a major bump waits, #428 and #402 wait for `checks-ok`.

**Checks on the final code**
- `eslint --max-warnings 0 apps/web/src` and `pnpm format:check`: clean. `pnpm typecheck`: 12 successful, 12 total.
- `pnpm --filter web test`: test files 229 passed (229), tests 1783 passed | 1 skipped (1784).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page is within its budget (137 pages).
- `check-doc-links.py`: the one orphan of the early check, this run file.
- Not run: `pnpm test:security` and journeys (no schema, command, query, suite or screen touched); `EXPLAIN` does not apply.

**Not verified:** the workflow has not run on GitHub, and takes effect once merged.

**For the lead**
- With 48 looks a day, a standing failure turns a run red every 30 minutes, not twice a day: a held `pull_request` run whose merge GitHub refuses, or a green pull request that cannot take `main` in. GitHub refuses that whenever `main` changed a workflow file, so **once this pull request merges, every other open pull request that would otherwise merge fails each look, until the lead takes `main` into it by hand** or puts it on `hold`.
- #438 (the React Native bump known to fail) will now take a full CI run at each move of `main`. `hold` stops it.
- This pull request is still merged by the old workflow, on the label alone: push nothing after the owner's label.

**Assumptions**
- A merge GitHub refuses fails the run at its end, where it used to stop the look at once, so the other pull requests are still looked at.
- A failed pull request that conflicts with `main` does not fail the look (above).

## Review

### 22-12-2026, seat 10 (lane 505): first of the two Tier A reviews, the attack on the label
Reviewed at `740f8a449` (code of `4f5b50133`), Opus 5.6 at high. **Verdict: do not merge yet.** The order of pushes and the label holds against everything I tried, but a change to the checks still reaches `main` unread by five other ways: two I confirmed in the definitions with GitHub's part confirmed or observed (1, 3), two confirmed in the definitions with GitHub's part assumed (2, 4), one plausible (5). Findings 1 and 2 (for a `package.json`) and the address in 8 are on `main` today as well; the slice did not bring them.

**How it was tested.** The step, `CHECKS_PATH`, `MERGE_RULE`, `APPROVED_COMMIT`, `OWN_CHECKS` and `PUSH_JUDGE` were read from the workflow file and run unchanged, with a stand-in `gh` over a real git repository that parses addresses as a web client does and can change the world at any call of a look. A separate check compared the checks files each merge left on `main` with what the head at the label implied. "Seen" below is the step's own summary. No workflow was started, and nothing was written to GitHub but this branch.

| # | Severity | Where (`automerge.yml`) | Finding | Status |
|---|---|---|---|---|
| 1 | High | `scripts_at()` and the loop that calls it | A `package.json` in an oddly named folder is compared with another file, so its `scripts` merge with no label | Confirmed, GitHub's side too |
| 2 | High | `scripts_at()`, `fetch()` in `PUSH_JUDGE` | A checks file or `package.json` turned into a link counts as unchanged; the link's target can then change with no label | Confirmed in the definitions; that GitHub answers a link with its target's text is assumed |
| 3 | High, the owner's to decide | `APPROVED_COMMIT`, `$added - 60` | A push while the owner reads, more than 60 seconds before the label, counts as read | Confirmed in the definitions; the builder names it as a limit |
| 4 | High | `approval()`, the events' `--jq` | The label counts whoever added it, a workflow on the branch included | Confirmed in the definitions; that a branch's workflow can add it is assumed |
| 5 | High if it holds | `BASE_REF=main` in `approval()` | A tag named `main` could stand in for the branch in both comparisons | Plausible |
| 6 | Medium | the last read of the head in `judge()` | `hold` added, or `checks-ok` taken off, during a look does not stop the merge | Confirmed |
| 7 | Medium | `fetch()` in `PUSH_JUDGE` | A checks file that answers 404 at all four commits counts as unchanged | Confirmed in the definitions; whether a real name does this on GitHub is plausible |
| 8 | Medium | the branch's `DELETE` | A branch named `other#x` deletes the branch `other` | Confirmed in the definitions and the real `gh` client |
| 9 | Low | `compared=` in `judge()` | One pull request that cannot be compared stops the look for all after it | Confirmed in the definitions; GitHub's 404 is assumed |

**1. An oddly named folder.** `scripts_at` puts the path into the address as it is; only `OWN_CHECKS` encodes it.
- Sequence: a pull request with no label adds `packages/%64b/package.json` with a `postinstall` script; CI passes; a look runs.
- Seen: `merge | Merged pull request 1.` The same file under `packages/new/` gives `skip: changes the checks (packages/new/package.json (scripts))`. The folders `package.json#x` and `package.json<newline>packages` merge too.
- GitHub, by GET on this repository: `contents/packages/%64b/package.json` answers with `packages/db/package.json`, and `contents/package.json?x/package.json` and `contents/package.json#x/package.json` with the root `package.json`, so both commits read alike.
- `packages/*` is a workspace glob, so the folder is a real package, and `release.yml` runs `pnpm install`.
- Fix: end the loop's own `jq` filter with `| split("/") | map(@uri) | join("/")`, as `judged` does. Tried on a copy: all three wait for the label.

**2. A link in place of the file.** Both readers compare text and never the file's mode.
- Sequence with no label: pull request 1 makes `packages/db/package.json` a link to a new `manifest.json` with the same text. Seen: `merge`. Pull request 2 changes `manifest.json` to `"test": "true"`. Seen: `merge`. The package's `scripts` on `main` are then `{"test":"true"}`.
- Sequence after the label: the owner labels a pull request that changes `vitest.config.ts`; a push makes it a link to `src/v.ts` with the same text. Seen: `merge`. Any later change of `src/v.ts` needs no label.
- The repository holds no link today, in its tree or in the history this clone has, so I could not see GitHub's answer for one.
- Fix: `changed_between` already has the mode; mark a path whose mode is `120000` on either side, and skip for a person, labelled or not, when it is a checks path or a `package.json`.

**3. A push while the owner reads.**
- Sequence: the owner opens the pull request at commit 1; commit 2 changes `ci.yml` again; 61 seconds or more after that push the owner adds the label on the page still open. Seen: `merge`, of commit 2.
- A minute is shorter than reading a change to the checks takes, and the pusher chooses the moment. It needs no trick, and a builder's routine push does it by accident. The documents ask the owner to open the page afresh, which is a habit, not a guard.
- Fix: the approval names its commit (an owner's review comment holds it, as the builder says; not checked by me). Smaller, and only a mitigation: raise 60 seconds to 15 minutes, at the price of the owner adding the label again after a recent push. **The owner either picks one or accepts the limit in DECISIONS before this goes live.**

**4. Who added the label.** The events carry `actor`, which the step drops.
- Sequence: a push adds a workflow to the branch that runs on `push` with `pull-requests: write` and labels its own pull request; no person labels anything. Seen, with the event's actor `github-actions[bot]`: `merge`.
- GitHub's records do tell the two apart: on #350 the owner's `labeled` is by `techaust` and the old workflow's `unlabeled` by `github-actions[bot]`.
- Fix: read `actor: .actor.login` and answer `lapse` unless the newest `labeled` is by `techaust`. It cannot tell the lead from the owner, who share the account.
- **What this does not close:** somebody who can push a workflow to a branch may need no label at all. The ruleset asks for no review and for six check names from GitHub Actions (read today), so a branch's own workflow could give those names and merge with its own token. Plausible, not tried, outside this slice. SECURITY should say that the label guards against an unread change by those trusted to push, not against a hostile account.

**5. A tag named `main`.** The rule reads `main` by its commit, but `PUSH_JUDGE` compares with the bare name `main`.
- Sequence: after the label, push a change to `ci.yml`, then a tag `main` on that commit. If GitHub reads the name as the tag, both comparisons list no file. Seen, with a stand-in that prefers the tag: `merge`. The ruleset covers the default branch only, so it does not refuse such a tag.
- Which one GitHub prefers I could not find out without pushing a tag.
- Fix: `BASE_REF=refs/heads/main`. GitHub accepts that form in `compare` (checked by GET).

**6. `hold` or the label's removal during a look.** The last read asks for the head only.
- Seen, for a labelled pull request with nothing pushed since: `hold` added at any call from the first comparison to the merge itself, and `checks-ok` taken off from the read of the pushes on, are both ignored and it merges. So is a change of base from the read of the pushes on, which (in the stand-in) then merges into that other branch. The window is seconds, longer for a large change.
- Fix: make the last read the same `gh pr view … --json` as the first and skip when the two differ. Tried: only the merge call itself is left.

**7. A file that is nowhere.** `fetch` takes 404 for "absent", and absent on all four sides is "the same".
- Sequence: after the label, push `.github/workflows/a<byte FF>.yml`. The tree and the comparison list it with a replacement character, and the contents address for that name finds nothing. Seen: `merge`.
- Fix: a listed file must exist on at least one side, or the approval lapses; and a name holding U+FFFD waits for a person.

**8. A branch named `other#x`.** git allows the name, and `gh api -X DELETE …/git/refs/heads/other#x` sent `DELETE …/git/refs/heads/other` to a local server.
- Sequence: a harmless pull request from `victim#x` merges. Seen: `victim` is deleted, which on GitHub closes its pull request, and `victim#x` stays. For `main#x` only the ruleset saves `main`.
- Fix: encode the branch part by part, as in 1. No case covers it: the suite's stand-in takes addresses as plain text, so 1 passes it too. Give it the parsing of a real address.

**9. One pull request stops the look.** Its branch forced to a commit with no history in common with `main`: the comparison fails, `set -e` ends the step (exit 1, empty summary), and the pull requests after it are not looked at, at every look. Nothing merges wrongly. Fix: say so, set `status=1` and go on to the next.

I tried the fixes of 1, 2, 4, 5, 6, 8 and the name rule of 7 together on a scratch copy: each attack was refused (in 8, the right branch was deleted) and the controls still merged or waited as they should. The copy was not run through the suite, whose stand-in needs `actor` in its events.

**Attacks that failed**
- Pushes and the label in every order, 0, 1, 2, 30, 59, 60, 61, 62 and 200 seconds apart. Up to 60 seconds before the label lapses, except exactly 60, which counts as read, as the rule says.
- The label taken off and added again, before and after pushes.
- A head that moves at any call of a look: changed, changed and forced back, forced, branch deleted and made again, `main` moved, label or base changed.
- A second whole look inside the first, at any call, although the concurrency group should not allow it.
- A checks file renamed out of its path (waits), and out and in again with a change (lapses).
- A merge commit that names `main` as a parent but keeps the branch's older checks: waits without the label, lapses with it. Two merge bases that hide such a revert: the look takes `main` in first, and the next one sees it.
- A commit dated 1973: no date is read.
- Base changed and changed back after the label: lapses.
- 310 files: the checks file is found without the label. 299 files, then more than 300 after the label: lapses.
- The head branch renamed onto a name used before: lapses (whether GitHub records a rename is assumed; without a record it lapses too).
- Shell characters in a branch's name: every use is quoted or a `jq` argument (read; the suite's case passes).
- A random search over 473 such worlds of up to three looks each: 113 merged, 96 of them with the label in force, and none left an unread checks file on `main`. One was flagged and was my own check's fault (it compared the head, not the merge's result); it replays clean. The search does find the hole when the judging, or the lapse on a doubt, is taken out of a copy. It cannot judge the 60 seconds, since it takes the head at the label as read; that is finding 3.

**GitHub's behaviour: confirmed by reading**
- How `contents` treats `%`, `?`, `#`, a missing file and a missing commit; `compare` with `main`, `heads/main`, `refs/heads/main` and a commit.
- The label events with their actors; the branch's activity as `push` and `branch_creation`; the ruleset.

**Assumed, not confirmed:** a link answered with its target's text; which of a tag and a branch wins; how a name that is not UTF-8 is listed; a branch's workflow adding a label; the activity's kinds for a force push, a merge, a deletion and a rename; one look at a time through the concurrency group. GitHub's documentation is closed to this session.

**The rest of the slice**
- `merge-workflows.test.ts` and `merge-evals-gate.test.ts`: 59 passed (59), run by me, on the definitions of the workflow file.
- Points 3, 4 and 6 are as the report says (read). Point 5's loop ends: a failed pull request level with `main` is skipped. The job's permissions are unchanged, and `pull_request_target` is used nowhere.
- The document lines match the code. SECURITY and DEPLOY say the label counts whoever added it, which changes with the fix of 4.
- Not run: the journeys (no sign-in in this session, and the slice changes no screen or journey spec, so there was none to read), `pnpm test:security`, `pnpm build` and the whole-repository checks (the builder's figures, not repeated). Data isolation, definers, commands, money, copy and layout do not apply.
