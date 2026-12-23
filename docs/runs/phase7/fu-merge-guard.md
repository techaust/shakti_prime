# The owner's label guard works again, and the merge workflow's gaps (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-merge-guard` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what decides that a change to the checks may merge |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 5 (lanes 452 and 474) and fixed by seat 5 (lane 514), Opus 5.6 at high |
| State | built; four reviews, the last two on the finished file: the label may be asked for |
| Next step | the owner reads the change and adds `checks-ok`; `package.yaml` and `package.json5` as checks files (finding 10 of seat 10) go to a later slice |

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

### 23-12-2026, seat 5 (lane 514): fixes, both reviews
Built in the cloud VM of seat 5. Every finding the lead marked is fixed: seat 10's 1 to 9 (3 as the lead settled it) and seat 12's 1 to 10. None was wrong against the code, and no two conflict. Skills loaded: none (the brief names none). The code is at `63e8fdb4c`, the documents at `c5ffa8c97`.

Lines are of `automerge.yml`, cases of `merge-workflows.test.ts` unless another file is named. **Each case failed when its fix was taken out**, one fix at a time: 31 of 31 faults over the two test files, some findings with more than one.

**Seat 10's**

| # | What changed | Case |
|---|---|---|
| 1 | The path of a `package.json` goes into the address with each part %-encoded (617). `scripts_at()` (497) also takes only one JSON object GitHub gives whole, and tells a file that is not there from a failed read | 1345: four odd folder names; 1321 |
| 2 | `changed_between()` (479) marks a path that is no plain file on either side, and the rule leaves it to a person, labelled or not (150) | 1370 |
| 3 | `reading_seconds: 900`, with its reason (185); the summary names the time, in India's time, from which to add the label again (`add_from`, 187; 581) | 867, 931 to 947, 1146 |
| 4 | Only a label the owner's account added counts (201). SECURITY §8 says what the label guards against and what not; SECURITY §4 and DEPLOY §1 4 e corrected | 845, 1158 |
| 5 | `BASE_REF=refs/heads/main` (573) | 1170 |
| 6 | The last read asks for the same details as the first, and any difference leaves the pull request to the next look (656) | 1300 |
| 7 | A listed file found at none of the four commits ends the approval (380); a file or branch name holding U+FFFD waits for a person (148) | 704, 1410 |
| 8 | The branch's name goes into the address %-encoded (441, 693) | 1487 |
| 9 | A pull request that cannot be compared is named, the look goes on and its run ends red (595) | 1684 |

**Seat 12's**

| # | What changed | Case |
|---|---|---|
| 1 | Every read of one pull request is guarded: named in the summary, the others go on, the run ends red (`unread`, 435). When `main` cannot be read after a merge the look stops and says so (702), since the next pull request would be judged on the old one | 1684, 1716 |
| 2 | Taking `main` into a red pull request starts no live evals (732); they start at the look after CI passes | 1562; `merge-evals-gate.test.ts` 'starts the live evals…' |
| 3 | A red run takes `main` in only when `main`'s newest push is not older than the run (`main_moved`, 469; 158) | 1537 |
| 4 | `CLAUDE.md`, TESTING §6 and slice-integration §8: the schedule asks for a look every 30 minutes, GitHub often starts it hours late, and the lead starts one by hand after the label or a re-run held run | documents, no case |
| 5 | "Could not start CI on main; start it by hand (slice-integration, section 8)." (519) | 1498 |
| 6 | Looks at every open pull request have cases, seat 12's six faults among the 31 | 1673 to the end |
| 7 | A red Dependabot pull request is left to Dependabot (157) | 1578 |
| 8 | A failed read merges nothing and leaves the label on (`unread`, 282 and 667); a definite answer (404, a file not given whole) still ends the approval | 668, 1193 |
| 9 | A `pull_request` run of CI that is not held decides before a started one (`run_state`, 455). For *Agent evals* the latest still decides, since the ruleset does not count them | 1738 |
| 10 | `--limit 200` (752) | 1764 |

**The stand-in** in the suite now takes an address apart as the client and GitHub do (`#`, the first `?`, `%`, control characters, `contents` without a `ref` reading `main`), gives only the fields asked for, and lists 30 pull requests unless told otherwise.

**Seat 10's attacks and random search, run again.** Seat 10's own scripts are not in the repository, so I wrote them anew from the review: a stand-in `gh` over a real git repository that parses addresses and can change the world at any call of a look, and a separate check of what each merge left on `main`. The scripts stay outside the repository.
- 117 named scenes (attacks, attacks that failed before, controls) on the reviewed workflow (`740f8a449`) and on this one. The reviewed one shows every one of seat 10's nine findings (28 scenes); this one shows three, all the same: `hold`, the label's removal or a new base landing at the merge call itself, which seat 10 named as what stays open.
- 600 random worlds of three looks each, some with a second look inside the first: 415 merges, 172 with the label in force, 73 that changed the checks. None left an unread checks file on `main`, but for 4 whose change landed at the merge call itself.
- The search does find holes: 31 flagged in 60 worlds of the reviewed workflow, and 3, 4 and 4 in 120 worlds each with the judging, the 15 minutes or the check of who labelled taken out. The owner reads for under 15 minutes in it; a push longer than that before the label still counts as read.
- **One accident:** in its first run the stand-in started itself without end and used up the VM's memory at about 06:56 UTC; the kernel killed one of its own processes. The fault was the stand-in's, not the workflow's. A planned step now fires once, nesting stops at two, and each run has a limit on time and processes. That run counts for nothing here; everything above was run after it.

**Checks** (at `c5ffa8c97`, which this report's commit changes in this file only)
- `pnpm format:check`: clean. `eslint --max-warnings 0 apps/web/src`: clean. `pnpm typecheck`: 12 successful, 12 total.
- `merge-workflows.test.ts` 75 cases (24 more) and `merge-evals-gate.test.ts` 8: 83 passed. `pnpm --filter web test`: test files 229 passed (229), tests 1807 passed | 1 skipped (1808).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page is within its budget (137 pages).
- `check-doc-links.py`: the one orphan, this run file, as before.
- Not run: `pnpm test:security` and the journeys (no schema, command, query, suite or screen touched); actionlint (not in the VM; the file parses as YAML and its scripts pass `bash -n`). `EXPLAIN` does not apply.

**Not verified:** nothing ran on GitHub, and I read nothing from it. Assumed: that `activity` lists `main`'s merges as it lists a branch's pushes (if it cannot be read, a red pull request is left alone and the run is red), and that GitHub lists a name that is not UTF-8 with U+FFFD (if not, the check of a file found nowhere still refuses it after the label).

**For the lead and the owner**
- **15 minutes is the lead's number until the owner decides.** Any push starts it, the workflow's own taking `main` in included.
- A pull request that never can be read (no commit in common with `main`) turns every look red until it is closed.
- From here on nothing may be pushed after the owner's label on this pull request, since the workflow on `main` still merges it on the label alone.

**Assumptions**
- Finding 2 asked for links at a checks path or a `package.json`. I made it any link or submodule: a link to a folder (`packages/domain/src/ai/new`) brings a prompt in under a name the rule never sees. The repository holds none, so nothing waits today.
- Finding 8 of seat 12: I skip without removing the label, and do not read again within the look.
- A run made in the same second as `main`'s push is tried again.

### 23-12-2026, seat 9 (lane 586): the cases that ran out of time
Built in the cloud VM of seat 9. Only `merge-workflows.test.ts` and this file change. `merge-evals-gate.test.ts` needed no split (its slowest case: 75 ms). `automerge.yml` is byte for byte as reviewed (sha256 `4d58853b…409ba790` before and after). Skills loaded: none (the brief names none).

**The split is seat 5's, checked here.** Seat 5 had pushed lane 584 half done to this branch (`4802d6ffc`, "stopped by the lead"), after this lane's worktree was made. I merged it in, since the push could not leave it out without a force, and added no test change of my own. What it left open is done here: the count, web's unit tests and this entry. `main` is in up to `5500b49a2` (#448), without a conflict.

**The looks, before and after.** A counter outside the repository wrote down each run a case makes: what it was given (script, GitHub's answers, settings; the events' running numbers left out) and what came out.

| | Before | After |
|---|---|---|
| Cases, both files | 83 | 140 |
| Looks (the whole merge step) | 105 | 105 |
| Runs of the judge of a push alone | 26 | 26 |
| Runs of `jq` alone | 85 | 85 |
| Assertions made | 486 | 486 |
| Slowest case that can be split | 1,618 ms | 370 ms |

All 216 runs are the same ones, input and result. No case asserted anything across its looks, so none needed a case for that. No time limit is raised.

**The three that failed**
- "goes on to the next when one cannot be read": 9 looks, now 9 cases.
- "judges a file the pull request adds or deletes as absent, not empty": 6 runs of the judge, now 6 cases.
- "is left to the next look when hold, the label or the base changed": 5 looks, now 5 cases.

On this VM only the first passed 1,200 ms before. Seat 5 split 15 more cases of two looks or more, down to about 380 ms here, and I kept that: GitHub's machine is more than three times slower.

**GitHub against this VM**, from the log of run 51284010679: the three took 7,187, 6,547 and 5,104 ms there and 1,618, 748 and 1,147 ms here, so 4 to 9 times as long.

**Two single looks stay the slowest and cannot be split.** Neither reaches 1,200 ms here, and both passed in that run, but with little room under 5,000 ms:

| Case | Here, the two files alone | Here, among web's unit tests | GitHub, run 51284010679 |
|---|---|---|---|
| "looks at more than the 30 that gh lists by itself" (one look, 35 pull requests) | 872 ms | 999 ms | 3,644 ms |
| "finds a checks file among thousands" (one look, 3,000 files) | 660 ms | 832 ms | 3,178 ms |

If one of them runs out of time, fewer pull requests (31 is enough to pass 30) or fewer files would shorten it; that changes what it tests, so it is the lead's decision. The slowest of the other cases left whole took 2,212 ms on GitHub.

**Checks**
- The two files: 140 passed (140).
- `pnpm --filter web exec vitest run`, with nothing beside it: test files 230 passed (230), tests 1874 passed | 1 skipped (1875).
- ESLint on the two files, `pnpm format:check` and web's typecheck: clean.
- Not run: `pnpm test:security`, the build and the journeys (only a unit test file changed). `EXPLAIN` does not apply.

**Not verified:** the new times on GitHub; this push's CI run shows them. The case line numbers in the entries above are from before the split.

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

### 22-12-2026, seat 12 (lane 506): the second of two independent reviews
Opus 5.6 at high. Asked: does the workflow still do its daily work, and does it end? **Yes to both; nothing critical or high.** Six medium findings, four low. Findings 1, 2, 4 and 5 are a few lines each, and a later follow-up to this workflow needs the owner's `checks-ok` again, so I advise fixing them before the label is asked for.

How it was run: the step and the definitions as they stand in `automerge.yml` at `4f5b50133`, taken out by a YAML reader, against a stand-in `gh` that keeps a small GitHub (commits, runs, labels, pushes, merges) from one look to the next; `main`'s present workflow beside it for comparison. "Confirmed" means reproduced there, or read in GitHub's own records with GET calls. No workflow was started.

| # | Rank | Where | What is wrong, and what happens | Fix |
|---|---|---|---|---|
| 1 | medium, confirmed | `automerge.yml`, the loop's `ci=$(run_state "$head")` and the unguarded reads at the top of `judge()` | **One failed read of one pull request stops the look at all the others.** A 502 on #9's read of its runs, its details, its comparison, its tree, its evals run or its head again: the run exits 1, #8 and #7 are never looked at, and the summary says nothing. For the CI runs, the tree and the head read again this is new: today's workflow passed over a failed read of the runs (it stood inside `case "$(...)"`) and makes no such tree or head read. A pull request with no common ancestor with `main` (GitHub answers 404) stops every look at the same place, today as well. | Guard each read (`if ! x=$(...); then say "Pull request N: could not be read; the next look tries again."; status=1; return; fi`) and the two in the loop with `continue`. Not a subshell round `judge`: it would lose the new `main` after a merge, and the next pull request would merge untested. |
| 2 | medium, confirmed | `automerge.yml`, `update`: `if [ "$evaled" = true ]; then start_evals` | **A red pull request on an eval path pays for a live evals run at each move of `main`,** though it cannot merge. Labelled `checks-ok`, CI red, `main` moved five times: five `Agent evals` runs started; today's workflow starts none. A run may cost up to ₹350 (`agent-evals.yml`), against an AI budget of about ₹1,500 to ₹2,000 a month (DECISIONS, 11-12-2026). It costs nothing until `ANTHROPIC_API_KEY` is set. | `if [ "$evaled" = true ] && [ "$ci" = passed ]`. Tried: once CI passes, the "none" branch starts the evals at the next look, and it then merges. |
| 3 | medium, confirmed | `MERGE_RULE`: `elif $behind > 0 then "update"` before `$ci != "passed"` | **A red run is tried again though `main` has not moved since it.** Point 5 says "when `main` has moved since that run"; the code asks whether the branch is behind `main`. A `pull_request` run tests the merge of the branch with `main` as it was when the run was made (`ci.yml` checks out with no `ref`), so a branch behind `main` was tested with that `main` already. Of the owner's account's 18 red runs since 01-12-2026, 6 were like this (`feat/sr1-hardening` three times, `feat/hp1-help`, `feat/j11-handover-cmc`, `feat/tc4-connector-updates`). Each would get a second full CI run, about 65 minutes, and a merge commit pushed onto the branch while its builder mends it, so the builder's next push is refused until they pull. It still ends after one try. | For a red run, `update` only when `main`'s newest push (`activity?ref=refs/heads/main`) is later than the run's `created_at`. If the extra try is accepted instead, say so in slice-integration §8, whose line now reads as if `main` had to move. |
| 4 | medium, confirmed | `CLAUDE.md` ("its next look, within about 30 minutes, sees the label"); slice-integration §8 and TESTING §6 ("every 30 minutes") | **GitHub does not keep this repository's schedules, so the promise is wrong.** The last 100 scheduled looks (cron 01:23 and 09:23 UTC) began at least 6.7 hours late at the median, and up to 13.5. A shorter interval should help, but nothing shows it gives a look each half hour. The new text also lost the instruction to start a look by hand, so a session that trusts it waits for hours after the owner's label, or for a re-run held run. | Say: the schedule asks for a look every 30 minutes, GitHub often starts it hours late, so after the label or a re-run held run the lead starts a look by hand. |
| 5 | medium, confirmed | `start_ci`'s failure line, used for `main` since this slice | **The summary promises what no look does.** When CI cannot be started on `main` after a merge it says "Could not start CI on main; the next look starts it." Looks start CI on pull requests only: the next look ran and started nothing. `main` stays untested while the summary tells the lead to wait, against slice-integration §8, which says to start it by hand. | For `main`: "Could not start CI on main; start it by hand (slice-integration, section 8)." |
| 6 | medium, confirmed | `merge-workflows.test.ts`: every case is a look by hand at pull request 7 | **The look that runs every day has no test.** I put six faults in one at a time; the 59 cases missed five: `main` not read again after a merge (so the next pull request merges on a `main` it was never tested with), a held run counted as a run, a head with no run given none, an empty list of open pull requests, and only the first pull request looked at. The sixth, no evals after taking `main` in, was caught. | Cases with no number and two or three pull requests: two green together (the second takes `main` in), one that fails to read before one that merges, a held run, a head with no run. |
| 7 | low, confirmed | `automerge.yml`, `update` for a red Dependabot pull request | **It ends Dependabot's own upkeep.** Dependabot rebased its red production group itself, twice on 22-12-2026 (11:05 and 12:19 UTC), and replaced it when newer versions came. Once this workflow has pushed to the branch, Dependabot stops rebasing (slice-integration §8), so the next lockfile conflict leaves it until someone comments `@dependabot recreate`. #438 is red, 52 commits behind and known to fail, so it is the first: a full CI run at each merge, up to 15 merges a day this month. | Put `hold` on #438 before this merges. Then either leave red Dependabot pull requests out of the retry, or keep it and add red pull requests to TESTING §6's estimate of the re-test cost, which counts only green ones. |
| 8 | low, confirmed | `approval()` and `PUSH_JUDGE` | **One passing GitHub error takes the owner's label off.** A single 502 on the label's events, the pushes, a comparison or a checks file, or the REST limit reached at that moment, removes `checks-ok`, and the owner must read and label again. The brief asks for "not approved", which it is; removing the label for a failed read goes further than safety needs. | Read again once or twice before it counts, or skip without removing the label when the reason is a failed read. |
| 9 | low, confirmed, not new | `run_state()`: the first run GitHub lists decides | **A passed run of this workflow's own can hide the failed run that counts.** After taking `main` in, a commit has two CI runs made within 3 seconds, and the order they are listed in varies: of 59 such commits since 20-11-2026 the workflow's own run came first on 6. On two of them (#417's `7044622a`, `chore/chromium-158`'s `1eaf61b4`) the lead's re-run of the `pull_request` run failed while the workflow's own had passed. The look answers `merge`, GitHub refuses, the run is red at every look, and the summary advises re-running a held run that is not held. Nothing merges wrongly: the ruleset stops it. | Let a `pull_request` run that is not held decide before a dispatched one; the refusal's sentence then needs no change. |
| 10 | low, confirmed, not new | `gh pr list` with no `--limit` | It lists 30: with 35 open, the five oldest are never looked at, though TESTING says "every open pull request". Five are open today. | `--limit 200`. |

**What was asked, and found sound**
- **An ordinary green pull request** merges, its branch goes, CI starts on `main`. **`main` moved:** it takes `main` in and is tested again; three green together merged one by one, each holding the newest `main`, in three looks and with three catch-up runs, as TESTING's estimate says.
- **A red run ends:** one try per move of `main`, then nothing at each later look; the same for a cancelled, timed-out, stale, skipped, neutral or `startup_failure` run. `hold`, a missing label, a draft, a fork and a major bump stop it first. A conflict is named and fails nothing.
- **A merge that answers with an error:** merged after all, it deletes the branch, starts CI on `main` and goes on to the next pull request with the new `main`; refused, it says so, the others are still looked at (today's workflow stopped there), and the run ends red.
- **The held run:** passed over, GitHub's refusal reported once a look, and merged once re-run and passed. On GitHub the held run is mostly listed before the run this workflow starts, so its re-run is seen as running and then decides (finding 9 is the other order). The red scheduled runs of 21 and 22-12-2026 were this refusal, twice for #348, so expect a red run at each look until the lead re-runs the held one.
- **Dependabot:** groups and single minor bumps merge, a major waits even with `checks-ok`, an Actions bump waits for the label and merges with it.
- **Eval paths:** none starts a run, running waits, passed merges, failed waits and starts no other. The list of checks paths and of eval paths is unchanged, compared with `main`'s.
- **GitHub's limits:** a look reads 1 + 4 REST calls a plain pull request (61 for fifteen; 46 today), 29 with twelve `package.json` files, 85 when those are labelled and pushed to since. With the five open now it stays far under the 1,000 an hour I know for a workflow's token (from memory, not checked).
- **Permissions, line by line:** `contents: write` for the merge, the branch's deletion, taking `main` in, and reading trees, files, comparisons and the pushes (`activity` answers `contents=read`); `pull-requests: write` for the merge, the label and the label's events (`issues=read` or `pull_requests=read`); `actions: write` for the two starts and reading runs. Nothing is missing or spare. The old lapse workflow took #350's label off with `pull-requests: write` alone, so that call works without `issues`.
- **Looks by hand:** a merged number, a fork, an unknown number and a text that is not a number do nothing.
- **Checks:** the two test files, 59 passed. ESLint on both and Prettier on them and the workflow: clean. `check-doc-links.py`: this run file is the one orphan, as reported.

**Not run or not known**
- No workflow was started, so the first real look is the first proof on GitHub. Whether the token may re-run a held run (point 7) stays open: I found no record that settles it either.
- The whole web suite, typecheck and build were not run again (the builder's counts stand on this code). `pnpm test:security` and the journeys were not run: nothing they cover changed, and there is no journey spec in this slice.
- Whether a push can reach `main` unread was the other review's question; I looked at it only where it met mine.

### 23-12-2026, seat 12 (lane 576): the check of the fixes
**Verdict: the owner's `checks-ok` may be asked for.** All ten of my findings are fixed, and the fixes broke nothing I could find in the daily path. One new low finding (below) can follow later.

Opus 5.6 at high, on the workflow at `63e8fdb4c`, unchanged at the branch's tip `e7bb920e9`. I ran the step taken out of `automerge.yml` against my stand-in `gh`, which now also keeps the times of runs and pushes, `main`'s pushes and who added a label.

| # | Result | Evidence |
|---|---|---|
| 1 | Fixed | Each of the 47 calls of a look at three pull requests answered 502 in turn. 44 times all three were looked at. The other three are `main` or the list unreadable at the start, and `main` unreadable after a merge; the look then stops and says why. No label was lost, nothing merged on an untested `main`, and all three had merged within three more looks. A branch with no commit in common with `main` is named and the others go on |
| 2 | Fixed | Red, labelled, on an eval path, `main` moved five times: five CI runs, no evals run (five before). Evals start once CI passes, and it then merges |
| 3 | Fixed | A red run made after `main`'s last push: nothing, at each look; one try when `main` moves. The reviewed code took `main` in at once. GitHub does list `main`'s merges in `activity` (`pr_merge`, newest first, read by GET), which the builder had assumed |
| 4 | Fixed | `CLAUDE.md`, TESTING §6 and slice-integration §8 say GitHub often starts the schedule hours late, and that the lead starts a look by hand after the label or a re-run held run |
| 5 | Fixed | "Could not start CI on main; start it by hand (slice-integration, section 8)."; a pull request's branch keeps the other sentence, which is true there |
| 6 | Fixed | My six faults and six more, each a fix taken out: the two test files caught 12 of 12 (one of my six before) |
| 7 | Fixed | A red Dependabot group behind `main` is left alone; green groups and minor bumps still merge, majors still wait |
| 8 | Fixed, by skipping | A 502 on the events, the pushes, either comparison or a file, and the REST limit reached at that moment: the label stays, nothing merges, the run is red. The next look merges it |
| 9 | Fixed | With the passed started run listed first: a failed `pull_request` run gives a skip, a running one waits, a passed one merges |
| 10 | Fixed | 35 open, 35 looked at |

**New**

| # | Rank | Where | What is wrong, and what happens | Fix |
|---|---|---|---|---|
| 11 | low, confirmed | `MERGE_RULE`, "a failed Dependabot pull request is left to Dependabot" | A **green** Dependabot pull request behind `main` still takes `main` in. If its new run fails, every look says it is left to Dependabot, but Dependabot stopped rebasing it at this workflow's push (slice-integration §8). Nobody moves it until someone comments `@dependabot recreate`. Nothing merges wrongly | Say it in the summary and in slice-integration §8: "comment `@dependabot recreate` if this workflow took `main` into it" |

**The daily path with the other review's fixes in it**
- One green, three green together, `main` moved, a merge answered with an error, a held run, eval paths, `hold`, a draft, a fork and a conflict: as at the first review.
- One label lasts the day: a labelled pull request took `main` in four times and merged, with no second label.
- The 15 minutes: a label 14 minutes 59 seconds after the push comes off, one at 15 minutes counts. The time the summary names is right in India's time, and a label added at that time is accepted. A label by `github-actions[bot]` comes off with its reason.
- 12 random days of nine looks (mixed pull requests, failed reads, red and green runs): 40 merges, each on the `main` it was tested with; none under `hold`, without a needed label, or of a major; no evals on a red run; every day came to rest. One label came off, rightly: `main` had changed the same `turbo.json`.
- Requests a look: 61 REST calls for fifteen plain pull requests, as before; one more for each red one.
- The repository holds no link or submodule, so the new rule stops nothing today. The step holds no `${{`.

**When the label is asked for**
- `main` is over 100 commits ahead and merges into this branch without a conflict; neither the merge workflow nor its tests changed there. Take it in and let CI pass first. After the label push nothing: the workflow on `main` still counts the label alone.
- Once this merges, `main` has a changed workflow file, so every other open pull request needs `main` taken in by hand once.

**Checks:** the two test files, 83 passed; ESLint on both, Prettier on them and the workflow: clean; `check-doc-links.py`: this run file is the one orphan, as before.

**Not run:** no workflow on GitHub, so the first real look is still the first proof there. Seat 10's attacks were not repeated, since that is the other review's part. The whole web suite, typecheck and build (the builder's figures), `pnpm test:security` and the journeys (nothing they cover changed, and the slice has no journey spec).

### 23-12-2026, seat 10 (lane 575): the third review, the fixes of findings 1 to 9
**Verdict: yes, the owner's label may be asked for.** Eight of my nine findings are fixed. Finding 3 is partly fixed: the 15 minutes hold, and what stays open is the owner's to accept. The fixes opened no new way that I found.

Before the label, in this order:
1. This branch lacks commits of `main` (112 on 23-12-2026; a trial merge has no conflict). Take `main` in first and let CI pass.
2. Check that `automerge.yml` is still the file of `62761b13e`, which is the one reviewed here.
3. Ask for the label with nothing left to push. `main`'s present workflow judges this pull request, and it counts the label alone, whatever is pushed after it.
4. Tell the owner in the same message what finding 3 leaves open.

Read: `git diff 488a1adc5 HEAD` at `bb6cc4eac`, Opus 5.6 at high. The step and definitions were run unchanged from this worktree's `automerge.yml`, with my own stand-in `gh` over a real git repository, not the fix lane's.

| # | Answer | What I saw |
|---|---|---|
| 1 | Fixed | The `%64b`, `#`, `?` and newline folders: `skip: changes the checks (packages/%2564b/package.json (scripts)); waits for the owner's checks-ok label`, and the like |
| 2 | Fixed | `skip: a link or a submodule in place of a file (packages/db/package.json); waits for a person`; the same for `vitest.config.ts` after the label |
| 3 | Partly, as the lead settled it | A push less than 15 minutes before the label lapses, and the summary names the time to add it again. A push 901 seconds before it still merges, though the page was opened before that push. SECURITY §8 says so |
| 4 | Fixed | `skip: checks-ok was added by github-actions[bot], not by the owner`, and the label comes off |
| 5 | Fixed | With a stand-in that prefers the tag: `skip: the push changed .github/workflows/ci.yml beyond taking main into the branch`. Which one GitHub prefers no longer matters here |
| 6 | Fixed | `hold`, the label's removal or a new base at any call before the merge call: nothing merged. At the merge call itself they come too late, and nothing in this workflow can close that |
| 7 | Fixed | `skip: a file or branch name that cannot be read back; waits for a person`. The second guard, a file found at none of the four commits, I only read; the suite has its case |
| 8 | Fixed | `victim#x` merges and `victim#x` is deleted; `victim` stays |
| 9 | Fixed | `Pull request 2: skip: it could not be compared with main (…)`, then pull request 1 merges; the run ends red |

**Looking for what the fixes opened**
- **A failed read** now leaves the label on, so I failed each read of a look in turn, in four scenes: a bad push after the label, a clean one, changed `scripts` and a changed checks file without the label. Only the clean one ever merged.
- **The merge call.** I made 20 kinds of change exactly there. A new head is refused by the commit the merge names. In every other case what merged was the commit that was read.
- **A red CI run** takes `main` in and never merges: 48 random worlds, no merge.
- **By reading:** a merge needs a branch level with `main` and a passed run. No text from a script's name or a path can turn `lapse` into `stands`. The `pull_request` run of CI that now decides first is the one the ruleset counts.

**The random search**, made harder: the owner reads the page as it stood up to 890 seconds before the label, and labels by a bot, links, odd names, a tag `main`, `hold`, failed reads and a second look inside the first are in it.
- **This file:** 855 worlds of up to three looks, 194 merged, 158 of them with the label in force. None left an unread checks file, a new link or a merge under `hold`. Five merges had something change at the merge call itself, and the search leaves those out: the 20 kinds above cover them.
- **It still finds holes.** I broke eight copies, one fault each, and it caught all eight. The full mix caught four: no judging, no 15 minutes, any account's label, links allowed. The other four it missed in the full mix and caught when aimed at the fault: paths not encoded, the head alone read again, the bare name `main`, a failed read taken as approval. The real file, given the same aim, showed nothing.

**One new finding, not from the fixes, and not in the label's way**

| # | Severity | What | Status | Fix |
|---|---|---|---|---|
| 10 | Medium | A new package described by `package.yaml` (or `package.json5`) in place of `package.json` brings its `scripts` in with no label. pnpm reads both names, also under `packages/*`. `main` has the same gap, and the brief closed the list of checks paths to this slice | The merge is confirmed in the definitions (`packages/new/package.yaml` with a `postinstall`: `merge`); that pnpm reads the names is read in the installed pnpm's code, not run | A follow-up: count both names as checks files. The repository holds neither |

**GitHub's behaviour**
- **Confirmed** (my first review, by GET): how an address with `%`, `?` or `#` is read, that `compare` takes `refs/heads/main`, and that the label's events name their actor.
- **Assumed:** that a name that is not UTF-8 is listed with U+FFFD; that `activity` lists `main`'s merges, newest first; the activity's kinds for a force push, a deletion and a rename; one look at a time through the concurrency group. The first real look on GitHub is the first proof of the whole.

**Checks:** `merge-workflows.test.ts` and `merge-evals-gate.test.ts`: 83 passed (83), run by me. The changed document lines match the code. Not run: the journeys (no sign-in, and the slice changes no screen or journey spec), `pnpm test:security`, `pnpm build` and the whole-repository checks (the builder's figures, not repeated). Seat 12's findings were not my question; I read their fixes only where they touch mine.
