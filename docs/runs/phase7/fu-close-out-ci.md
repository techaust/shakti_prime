# A package described by another file is a checks file too

| | |
|---|---|
| Branch | `fix/fu-close-out-ci` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the merge workflow |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 12 (lanes 597, 613 and 632) and seat 3 (lane 665), Opus 5.6 at high |
| State | built, reviewed twice, fixed and checked, the last fixes done |
| Next step | the owner's `checks-ok` |

## Brief
Finding 10 of seat 10's third review of fu-merge-guard: pnpm reads a package from `package.yaml` or `package.json5` as well as from `package.json`, so a new package under either name brings its `scripts` in without the owner's label. The repository holds neither. **Needs:** nothing unmerged.

1. **Both names, in any folder, are checks files whole:** in `CHECKS_PATH` of `automerge.yml` and in every other list of the checks files (search for them: the tests, AGENTS §8, `CLAUDE.md`, SECURITY §8, TESTING §6), so that adding, changing or deleting one waits for the owner's label. Look in the installed pnpm's code for every other name or place it reads scripts, hooks or settings from (`.pnpmfile.cjs`, `.pnpmfile.mjs`, `.npmrc`, `pnpm-workspace.yaml`, a `pnpm` field) and say for each whether the list holds it today; add what it does not, with the reason.
2. **Tests** in `merge-workflows.test.ts`: each new name added, changed, deleted and renamed to, with and without the label, one look a case.
3. **Nothing else of the workflow changes.**

**Files owned:** `automerge.yml` for these names, its two test files, the lines of the documents that list the checks files.

**Do not touch:** the judging of the label; `ci.yml` (fu-ci-journeys).

**Review checklist:** the attack of the first reviewer with each name; an ordinary pull request is not stopped by a new name; the lists agree.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-close-out-ci <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-close-out-ci blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 3 (lane 665): fixes, the check of lane 632
Built in the cloud VM of seat 3, Opus 5.6 at high. Skills loaded: none. The check's entry is copied in at the end of this file, word for word but for the Status cells of its table. #454 had not merged, so `main` is not taken in; the branch holds the whole of #454's branch as it stands.

| Finding | What was done |
|---|---|
| 1 | `CHECKS_PATH` holds `apps/web/e2e/support/parts.ts`, and `tools/load/check-harness.mjs` with `tools/load/lib/harness.js`. A new test reads the imports of `apps/web/playwright.config.ts` with TypeScript's own reader and resolver (relative ones, `@/` and the workspace's packages, `import()` and types too), follows them inside the repository, and fails on a file the list does not hold or an import that leads to none. Today there are two: `server-env.ts` and `parts.ts` |
| 3 | In `plain_range` a prerelease follows three numbers only, and a version that ends in `.tgz`, `.tar` or `.tar.gz`, in any capitals and at any place in a range, is not plain |
| 4 | The two phrases of `docs/09-testing.md` §6. The two jobs' minutes are the check's; I measured none |
| 2 | Not touched: a slice of its own |

**Tests:** 14 more in `merge-workflows.test.ts` (359 in the file): two looks for each of the three files (6); the imports (1); a dependency moved to each of `1-a.tgz`, `x-a.tgz`, `5.0.0-a.tgz`, `1.0.0-a.tar.gz` and `1.0.0-a.tar` waits (5); one moved to `5.2.0-rc.1` merges (1); every version the repository takes from the registry is plain (1). More names went into the lists of the cases that were there.

**Each look seen to fail.** With the tests written and the workflow as it was, 14 of the 359 failed: 12 new cases and the 2 lists that gained names. The cases of ordinary versions passed then too, as they should. Then one fault at a time, each put back:

| Fault | What failed |
|---|---|
| The line of `parts.ts` out | 4: the imports (`expected [ 'apps/web/e2e/support/parts.ts' ] to deeply equal []`), the list, and its two looks (it merged; `stands` in place of `lapse`) |
| `import './e2e/support/clock';` put into the Playwright config | 1: the imports (`expected [ 'apps/web/e2e/support/clock.ts' ] to deeply equal []`). The test also keeps four made-up imports in a copy of the config, each found |
| The load line out; either half of it out | 5; 3 and 3: the list and the looks of the file concerned |
| The load line widened to all of `tools/load/` | 1: `tools/load/run.js` would wait |
| The old prerelease back | 1: `1-a`, `1.2-rc.1`, `1.x-a`, `*-a` came out plain |
| The archive ends out; each of the three alone | 4; 2 each: the looks merged, and the names came out plain |
| Capitals not counted; only the end of the whole range read | 1 each: `5.0.0-A.TGZ`; `1.0.0-a.tgz \|\| ^1.0.0` |
| An archive's end counted anywhere | none at first; 1 since I added `1.0.0-rc.tar.1`, which is plain |
| No prerelease plain | 2: `5.0.0-rc.1` and others, and the repository's own `1.0.0-alpha.6` |
| The imports not followed | 1: `totp.ts` behind `sign-in.ts` not found |

- `1-a.tgz` and `x-a.tgz` are stopped by both halves of finding 3, so taking out one half alone fails the other names only; both failed on the workflow as it was.
- **Only stricter:** the definition before and after, over the repository's 97 versions: the same answers, `workspace:*` the one that is not plain. Over 149,612 random texts none became plain, and each one that stopped being plain ends as an archive or has a prerelease after fewer than three numbers.

**Checks**, on the final code
- The two workflow test files and `ci-journeys.test.ts`: test files 3 passed (3), tests 381 passed (381).
- `pnpm --filter web typecheck` (`tsc` itself, no cache): passed. `eslint --max-warnings 0` on the one test file changed: clean. `pnpm format:check`, last: clean. `check-doc-links.py`: none bad.
- Not run, as the lane says: journeys, `pnpm test:security`, build, the whole web suite. Nothing ran on GitHub.

**Assumptions and limits**
- The test reads imports. A file the config would name as a text (`globalSetup`, a reporter of our own) is not found; the config names none today, and a change of the config waits for the owner.
- A version with only build words after fewer than three numbers (`1+a`) stays plain, as before.
- Other documents: none in force says either outdated thing. `docs/11-decisions.md` (13-10 and 30-11-2026) names the `scripts` alone, as the record of what was decided then.

**For the lead:** this is the last push. The owner's 15 minutes count from it.

### 23-12-2026, seat 12 (lane 632): fixes, both reviews
Built in the cloud VM of seat 12, on `main` at `fcae5097c` taken in by a merge commit without a conflict; none of its 22 commits brought a file that decides a check. Skills loaded: none. The workflow is at `46d3090d5`; the tests gained two cases after it.

**Seat 4's findings.** Every name is in `CHECKS_PATH`, in any folder and any capitals unless a path is given.

| # | What was done |
|---|---|
| 1 | `.turbo/` |
| 2 | `.gitleaks.toml` at the root |
| 3 | `tsconfig*.json`, `jsconfig*.json`, `*.tsbuildinfo` |
| 4 | `tools/lint/` |
| 5 | `PACKAGE_KEYS` (new, one definition for both places that read a `package.json`): each script, `name`, `bin`, `directories`, `babel`, `prettier`, `jest`, and each dependency of the four kinds whose version is no plain range. The merge key by key is as it was, over more keys. A tag (`latest`), `catalog:` and an empty version are no plain range either |
| 6 | `tools/copy-lint/src/`, `apps/web/scripts/check-js-budget.ts` and `js-budget.ts`, `packages/tokens/scripts/`, `drizzle.config.*`, `apps/web/e2e/setup/server-env.ts` |
| 7 | `tests/global-setup.*`, `tests/file-setup.*`, `apps/field/src/test/setup.ts`, `babel.config.*`, `.babelrc*`; the test line on `babel.config.js` is turned round |
| 8 | `.prettierrc*`, `prettier.config.*`, `.prettierignore`, `.gitignore`, `.editorconfig` |
| 9 | `.env`, not `.env.example` |
| 10 | The comment says no live run is asked for on `default-model.ts` while the two eval lists do not name it. That file stays in `CHECKS_PATH` only |

Left out as it says: `copy-lint.config.json`, `seed.ts` with the rest of its folder, and the lockfile. The comment above the list names them.

**Seat 10's findings.** 1 is seat 4's 10. 2: a look now runs `packages/new/PACKAGE.YAML`, so jq's own small letters are tested; with them taken out, both its cases fail. Nothing in that review was larger than a name, a test or a sentence, and nothing contradicts seat 4's.

**What the summary says now.** A `package.json` waits as "(a key the checks depend on)" in place of "(scripts)", and a lapse names each key, as in `scripts.test` or `devDependencies.vitest`.

**The documents** name the kinds in one sentence and point to `CHECKS_PATH` and `PACKAGE_KEYS`: `CLAUDE.md`, `AGENTS.md` §8, TESTING §6, slice-integration §8. A new name changes none of them.

**Tests:** 90 more in `merge-workflows.test.ts` (345 in the file).
- Each of 24 files, and one in capitals: it waits, and it ends the approval when pushed after the label (50).
- Each of the six keys added, changed and removed (18); a dependency moved to `workspace:`, `file:`, `link:`, `npm:` and an address, and added, changed, moved back and taken out as one (9), and in the other three kinds (3).
- With no label a version, a bumped, added or removed plain dependency and a Dependabot group still merge (5).
- What a plain range is, the judging key by key after the label, dependencies that are no list, and the list itself (5).
- **Faults:** 42, one at a time: every new line, half and key out, every dependency plain, none plain, the small letters out, the range's two ends loosened. 41 were seen to fail, the loosened end only once I had added a case for it (a version followed by a line break). The other, `^` in place of `\A` at the start, changes nothing in jq 1.7, where the two mean the same; `\A` stays, since the runner's jq may be another version.
- Each new file has 2 looks and not the 9 of lane 613, since what happens to a file added, deleted or renamed does not depend on its name. The unit tests took 4.4 minutes on GitHub at 10:22 UTC, of the job's 15; this file takes about 65 seconds here, against 48 before.

**Ordinary pull requests, two months.** This clone reaches back only to 03-12-2026 for merges, so I read all 217 pull requests merged since 23-10-2026 (the first on 26-10) from GitHub, by GET: their files, and each `package.json` before and after.

| Would wait now and did not on `main` | By which file |
|---|---|
| #358 (02-12), the lint in seven parts | `tools/lint/run.mjs` |
| #360 (02-12), the domain package as a lint part | `tools/lint/run.mjs` |
| #374 (04-12), field jobs on the phone | `apps/field/src/test/setup.ts` |
| #382 (04-12), background photo uploads | `apps/field/src/test/setup.ts` |
| #449 (23-12), the field jobs' fixes | `apps/field/jest.config.js` (since lane 613) |

- 128 merge as before, and 84 waited already. Of those 84, these also change a file or key that is new to the list: #261, #263, #303, #306, #314, #316, #327, #333, #349, #359, #376, #390 and #397.
- None waits for a key of a `package.json` alone. The nine Dependabot groups answer as before.
- Over 6,192 paths (every tracked file and every file of those pull requests) the list picks 110, against 76 in lane 613 and 72 on `main`; it lost none.

**Checks**, on the final code
- `pnpm typecheck`: 12 successful, 12 total. `eslint --max-warnings 0 apps/web/src`: clean.
- `pnpm --filter web test`: test files 230 passed (230), tests 2087 passed | 1 skipped (2088). The three workflow test files alone: 355 passed (355).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page is within its budget (137 pages).
- `check-doc-links.py`: none bad. `pnpm format:check`, last: clean.
- Not run: `pnpm test:security` and the journeys (nothing they cover changed). `EXPLAIN` does not apply. Nothing ran on GitHub. I did not repeat seat 4's trials with the real tools.

**Seen, not built**
- `pnpm db:verify` in CI runs `packages/db/src/migrate.ts`, and the "generated files" check `packages/db/src/docs/cli.ts`. Both decide whether their check can fail, and both are product code that ordinary work changes. My view: leave them to review.
- `packageManager`, `devEngines` and `engines`, as recorded in lane 613.

**Assumptions**
- A `package.json` whose scripts or dependencies are no list counts as unreadable, so it waits, and ends an approval.
- A dependency added on a package of the workspace waits. A new workspace package waited already.

**For the lead:** nothing goes on this branch after this report. The owner's label counts from 15 minutes after this push, and `default-model.ts` gets no live run until the two eval lists name it (say so when you ask for the label).

### 23-12-2026, seat 12 (lane 613): the other names
Built in the cloud VM of seat 12, on `main` at `fc61968fd`, taken in by a merge commit without a conflict. Skills loaded: none. This entry closes gaps 1, 3, 4 and 5 of the entry below, but for the lockfile.

**One part of point 3 is not built, and the lead decides it: `default-model.ts` is in `CHECKS_PATH` only, not in `EVAL_PATHS` or `agent-evals.yml`.** `agent-evals.yml` is itself an eval path, so a pull request that changes it merges only after a passed *Agent evals* run, and that run stops without the owner's `ANTHROPIC_API_KEY`. Run with `main`'s own rule: this branch's files need no live run; the same files with `agent-evals.yml` do. So the glob would hold this whole pull request until the key exists. The brief of `feat/ai-held` says the same in 1c ("the other two lists must stay equal and wait here"), and that branch waits for the key anyway. Until then nobody changes the default model without the owner's label, but no live run is asked for. The three lists of eval paths are untouched and equal, and `agent-evals-workflow.test.ts` pins no glob. To have it here after all: one line in each of the two lists.

**What was built** (`automerge.yml`)
- `CHECKS_PATH` gains `jest.config.*` (`.js`, `.ts`, `.mjs`, `.cjs`, `.mts`, `.cts` and `.json`, the endings the installed jest reads), `vite.config.*` (the installed vitest reads it where a package has no `vitest.config`), anything under a `node_modules/`, `.gitattributes`, `.node-version`, and `default-model.ts`. Like the vitest names, `jest.unit.config.js` counts too.
- **Capitals:** the list compares the path in small letters (`ascii_downcase`, one word for the whole list). A `package.json` in other capitals has its `scripts` judged as well: a flag on that name in the two places that look for it. One of them is in `OWN_CHECKS`; it only adds files to what is judged after the label.
- Documents: `CLAUDE.md`, `AGENTS.md` §8, TESTING §6 (with the link to this file) and slice-integration §8.

**Tests:** 59 more in `merge-workflows.test.ts` (255 in the file), and one more path in a case of `merge-evals-gate.test.ts`.
- Each of the six names added, changed, deleted and renamed to, with and without the label, one look a case (48), and a push after the label (6).
- The names against ordinary ones; the capitals; a `Package.JSON` before and after the label.
- Nine faults put in one at a time (each name out, the small letters out, each flag out): each failed at least one case.

**The attack, again,** with twelve names: 182 throwaway cases, none merged a change to one of them unread, in capitals too.

**Ordinary pull requests.** Over 6,112 paths (every tracked file and every path in the commits since 01-10-2026, with what `main` brought) the list picks 76, against 72 before. The four new ones are `.gitattributes`, `.node-version`, `apps/field/jest.config.js` and `default-model.ts`, all asked for. Capitals alone add none. Of the 63 merges into `main` this clone holds since then, one more would have waited: #449, which changed the field app's jest config.

**Recorded, not built**
- `packageManager`, `devEngines` and `engines` of a `package.json` choose the pnpm and Node that run the checks, and change without the label. Waiting on them needs those keys judged one by one, as `scripts` are. A `jest` key in a `package.json` is the same kind; the repository has none.
- The lockfile stays ordinary: every dependency bump changes it.

**Checks**, on the final code
- `pnpm typecheck`: 12 successful, 12 total. `eslint --max-warnings 0 apps/web/src`: clean.
- `pnpm --filter web test`: test files 230 passed (230), tests 1997 passed | 1 skipped (1998). The three workflow test files alone: 265 passed (265).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page is within its budget (137 pages).
- `check-doc-links.py`: no orphan, none bad. `pnpm format:check`, last: clean.
- Not run: `pnpm test:security` and the journeys (nothing they cover changed). `EXPLAIN` does not apply. Nothing ran on GitHub, and no Windows runner was tried.

**Assumptions**
- `.node-version` and `.gitattributes` count in any folder, as the other names do.
- `main` gained 22 commits while I built. A trial merge shows no conflict, and they change no checks file, so I did not take them in again; the merge workflow can, and the label stands through it.

**For the lead:** nothing goes on this branch after this report; the owner's label counts from 15 minutes after this push.

### 23-12-2026, seat 12 (lane 597): done
Built in the cloud VM of seat 12. Skills loaded: none (the brief names none). Seven names are checks files whole, in any folder; before, only the root's `pnpm-workspace.yaml` was.

**What was built**
- `.github/workflows/automerge.yml`, `CHECKS_PATH`: `package.yaml`, `package.json5`, `.pnpmfile.cjs`, `.pnpmfile.mjs`, `.npmrc` and `binding.gyp` added, and `pnpm-workspace.yaml` widened from the root to any folder. Nothing else of the workflow changes.
- `AGENTS.md` §8, `CLAUDE.md`, TESTING §6 and slice-integration §8 (a fourth list the brief did not name) give the same names. SECURITY §8 holds no list, only a link to TESTING §6, so it is unchanged. `docs/11-decisions.md` (13-10-2026) records the owner's list of that day and is the lead's.

**What pnpm reads.** `package.json` names pnpm 12.10.1 (the lane's note says 12.6.0). It is a native binary, so **I could not read its source**. "Tried" is a small workspace in a throwaway folder, `--offline` or with nothing to fetch, in a network namespace with no network; "read" is its `CHANGELOG.md` or the text inside the binary.

| Name | Held before | What pnpm does with it | Now |
|---|---|---|---|
| `package.yaml`, `package.json5` | no | Tried: `install` runs their `postinstall` and `prepare`, `pnpm run` their scripts. `package.json` wins over `package.json5`, and that over `package.yaml` | added |
| `.pnpmfile.cjs`, `.pnpmfile.mjs` | no | Tried: run at `install`, with `--frozen-lockfile` too (`.cjs`), and at `pnpm run` (`.mjs`; it wins over `.cjs`). In a package's folder only with `sharedWorkspaceLockfile: false` or its own `pnpm-workspace.yaml` | added |
| `.npmrc` | no | Tried: the root's sets the registry packages come from; its `script-shell` and `ignore-scripts` are ignored. A package's counts only beside its own `pnpm-workspace.yaml` | added |
| `binding.gyp` | no | Tried: in a package with no install script, or at the root, `install` runs `node-gyp rebuild`, and a command written in the file ran | added |
| `pnpm-workspace.yaml` in a package | no, the root's only | Tried: that package becomes its own workspace, and its `scriptShell` runs its scripts. **With the repository's own turbo, a package whose test fails passed once this file named a shell that only prints a line** | added |
| `pnpm-workspace.yaml` at the root | yes | Holds `configDependencies`, `patchedDependencies`, `scriptShell` and the path of another pnpmfile (read) | as before |
| the `pnpm` field of `package.json` | no | Tried: ignored, with a warning | not needed |
| `scripts` of `package.json` | yes, by key | | as before |

Tried and **not read**: `package.yml`, `package.jsonc`, `package.toml`, `package.js`, `package.cjs`, `Package.yaml`, `package.YAML`, `.pnpmfile.js`, `pnpmfile.cjs`, `pnpmfile.mjs`, `pnpmfile.js`, `pnpm-workspace.yml`, `pnpm-workspaces.yaml`, `.pnpm-workspace.yaml`, `config.yaml`, `auth.ini`, `.pnpmrc`, `.env`, `node_modules/.hooks`, and a folder with only `pyproject.toml` and `Cargo.toml` (those two need a setting of the root's `pnpm-workspace.yaml`, read).

**Tests** (`merge-workflows.test.ts`, on the definitions of the workflow file): 64 more, 196 in the file.
- For each of the seven names: added, changed, deleted and renamed to, each with and without the label, one look a case (56); and the label taken off when a push after it added the file (7).
- One on the names in three folders, with fourteen ordinary paths that must not wait (`pnpm-lock.yaml`, `infra/aws/files.yaml`, `package.yml` and the like).
- `'name the files of the owner's decision'` now looks for the pattern in place of the exact root name.
- Each new line taken out of the workflow in turn failed at least 6 cases.
- `merge-evals-gate.test.ts` needed no change. The 63 looks add about 12 seconds here to the file's 28; the slowest takes 365 ms.

**The attack, with each name** (107 cases on the same definitions, not in the repository). None merged a change unread:
- oddly named folders (`%64b`, `#`, `?`, a line break), a link in its place (a person looks, labelled or not), renamed away, a `package.json` turned into it, a list cut short: all wait;
- after the label, a push that changes, deletes or adds it, one within 15 minutes, a label by a workflow: the label comes off. `main` taken in cleanly stands, a conflict does not, a failed read leaves the label on.

**An ordinary pull request is not stopped.** Over 6,093 paths (every tracked file and every path in this clone's commits since 01-10-2026) the old and new lists pick the same 72. An owner's version bump and a Dependabot group (`package.json` and the lockfile) merge with no label.

**Checks**
- `pnpm typecheck`: 12 successful, 12 total. `eslint --max-warnings 0 apps/web/src`: clean. `pnpm format:check`: clean.
- The two test files: 204 passed (204). `pnpm --filter web test`: test files 230 passed (230), tests 1938 passed | 1 skipped (1939).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page is within its budget (137 pages). These and the web suite ran before Prettier re-indented the new cases; the other checks ran after.
- `check-doc-links.py`: one orphan, this run file, which the runs' index does not link yet (the lead's document).
- Not run: `pnpm test:security` and the journeys (no schema, command, query, suite or screen touched). `EXPLAIN` does not apply.
- The first typecheck failed with "Exec format error": this VM's pnpm 12.10.1 was half installed. `repair_pnpm_self_install` of `tools/integration/lib.sh` mended it, for the whole VM, and the typecheck above is the run after it.

**Not verified:** nothing ran on GitHub; the change takes effect once merged.

**Found outside the brief, not built.** Each merges today with no label (seen in the definitions for 1, 3, 4, `vite.config.ts` and `.node-version`):
1. A tool committed under `node_modules/.bin`. Tried: a committed `node_modules/.bin/node`, at the root or in a package, survives `pnpm install` and runs in place of Node in that package's scripts. `.gitignore` names the folder, but a forced add goes past it. A line for `(^|/)node_modules/` would close it and stop no ordinary pull request.
2. `packageManager`, `devEngines` and `engines` of `package.json` choose the pnpm and Node that run the checks; only its `scripts` wait.
3. `.gitattributes`: `*.ts binary` hides those files' text from `git log -p` (tried). Whether gitleaks then misses a secret is likely, not tried.
4. A name in other capitals (`PACKAGE.YAML`): Linux does not read it (`Package.yaml` tried), but the Tally connector's workflows install on Windows, where a file name's capitals do not count. The same holds for `package.json` today. Not tried.
5. `vite.config.ts` in a package with no vitest config, `.node-version`, and the lockfile, which every dependency bump changes.

**Assumptions**
- `binding.gyp`, `.npmrc` and the nested `pnpm-workspace.yaml` were not named as additions; point 1 asks for whatever the list lacks, and I tried each.
- All seven count in any folder, though `.npmrc` and the pnpmfiles are read in a package only beside another setting: the rule stays simple, and the repository holds none of them.

**For the lead:** `main` is 36 commits ahead at this report; it merges without a conflict and changed no checks file, so the merge workflow can take it in under the label. Otherwise nothing may be pushed after this report. The owner's label counts from 15 minutes after this push.

## Review

### 23-12-2026, seat 4 (lane 624): first of the two Tier A reviews, the attack on the list
Reviewed at `9416bd43d` (code of `27bab3562`), Opus 5.6 at high. **Verdict: every name the slice adds holds, and it brings no defect of its own. Do not ask for the label yet.** Five ways to switch a check off still merge with no label (1 to 5, high). All five are on `main` today as well. Findings 1 to 4 are five lines in the same list; 5 needs a small change to how a `package.json` is judged.

**How it was tested.** The step and its definitions were read from the workflow file and run unchanged, with a stand-in `gh` over a real throwaway git repository: 247 pull requests, one look each, on `main`'s version and on this one. Then each gap was run with the repository's own tools in a throwaway clone (pnpm 12.10.1, turbo 2.11.17, TypeScript 5.9.3, offline), beside a control that fails as it should. "Merges" below means with no label, and also when it is pushed after the label. Nothing was tried on GitHub.

| # | Severity | What no name holds | What happens | Fix | Status |
|---|---|---|---|---|---|
| 1 | High, blocks | `.turbo/`: turbo's local cache and its `config.json` (a remote cache's address) | Turbo reads both from the checkout. With a committed cache entry, a package whose test fails showed "cache hit, replaying logs" and passed, in a fresh clone. It covers every task turbo caches: `test`, `typecheck`, `build`. With a committed `config.json` turbo asked the address it named. `.gitignore` names the folder, but a forced add goes past it, as with `node_modules` | `(^\|/)\.turbo/` | Confirmed (the replay from a remote cache is not run, only that turbo asks it) |
| 2 | High, blocks | `.gitleaks.toml` at the root | The secret scan in `ci.yml` names no config, so gitleaks takes this file from the folder it scans, and its allow list can leave out every path. The list holds `.gitleaksignore`, which excuses single findings, and not the file that can excuse all | `. == ".gitleaks.toml"` | Merge confirmed; that gitleaks reads it is from its documentation (no Docker here) |
| 3 | High, blocks | `tsconfig*.json` in any folder, `tsconfig.base.json` first, and a committed `*.tsbuildinfo` | One compiler option in the base file: `pnpm typecheck` passed a package with a type error. A build-info file with the error taken out: `tsc` with `incremental`, as `apps/web/tsconfig.json` sets it, passed the same error | `(^\|/)[jt]sconfig[^/]*\.json$` and `\.tsbuildinfo$` | Confirmed (the second on a small project with the same options, not on `apps/web`) |
| 4 | High, blocks | `tools/lint/run.mjs`, which is all that `pnpm lint` runs | Emptied, `pnpm lint` passes and no ESLint runs, the import fences with it. `eslint.config.mjs` waits for the owner; the script that decides whether it is used does not | `^tools/lint/` | Confirmed |
| 5 | High, blocks unless the lead gives it a slice of its own | The other keys of a `package.json`; only `scripts` is judged (`scripts_at()`, `scripts_of()`) | **`name`:** `pnpm --filter <name>` with no match exits 0, so one changed word in `tools/copy-lint/package.json` turned the copy lint off, and in `apps/web/package.json` the JavaScript budget. **`bin`** (or `directories.bin`) of a workspace package goes to the front of its dependants' path: one file changed in `packages/contracts` replaced what runs the tests of `packages/voice`, and a failing test passed. **A dependency on a local package** under a tool's name replaced vitest the same way; an `npm:` alias also merges | Below | Confirmed (the alias: the merge only) |
| 6 | Medium | The other programs CI calls by path: `tools/copy-lint/src/`, `apps/web/scripts/check-js-budget.ts` and `js-budget.ts`, `packages/tokens/scripts/`, `packages/db/drizzle.config.ts`, and `apps/web/e2e/setup/server-env.ts`, which `playwright.config.ts` imports | Each decides whether its check can fail. A line in `server-env.ts` ended `playwright test` with exit 0 before any journey. `js-budget.json` waits, the script that reads it does not | Name them | Confirmed for `server-env.ts`; the others merge, and their effect is read |
| 7 | Medium | What the test configs load: `tests/global-setup.ts`, `tests/file-setup.ts`, `apps/field/src/test/setup.ts`, `babel.config.*` and `.babelrc*` | They run before or around every test. A line in the field app's `babel.config.js` ended jest with exit 0 over a failing test. The slice's own test pins `babel.config.js` as a file that does not wait | Name them, and turn that test line round | Confirmed for babel; the others are read |
| 8 | Medium | `.prettierrc*`, `prettier.config.*`, `.prettierignore`, `.gitignore`, `.editorconfig` | `pnpm format:check` passed a badly formatted file with either ignore file changed. A `prettier.config.mjs` in any folder is code that the lint job runs. A `.gitignore` in a folder also hides a new file from "Generated files are up to date" | Name them | Confirmed |
| 9 | Low | `.env` at the root | `playwright.config.ts` loads it, and `NODE_OPTIONS` from it reaches the processes started after | `(^\|/)\.env$`, not `.env.example` | Confirmed for Node, not in a journey run |
| 10 | Low | The comment above `CHECKS_PATH` | It says the owner reads the live evals before approving the default model; no live run is asked for on `default-model.ts` (the builder's open question). So a new default model still has no live answer behind it, only the owner's reading | Say so in the comment, or the two lines in the other lists when the key exists | Confirmed: labelled, with no evals run, it merges |

**Fix for 5.** Keep the merge key by key as it is and give it more keys: in both functions, add to `scripts` the file's `name`, `bin`, `directories`, `babel`, `prettier` and `jest`, and each dependency whose version is not a plain range (`workspace:`, `file:`, `link:`, `npm:`, an address). A version bump still merges.

**The fixes, tried together** (1 to 9 on a scratch copy, the same 247 cases): each named file waits, and lapses when pushed after the label. A version bump, a Dependabot group and a screen with its copy, migration and journey still merge. The suite was not run on that copy; its case for `babel.config.js` would need the change in 7.

**What they cost ordinary pull requests.** Of the 64 merges into `main` since 01-10-2026 in this clone:
- 1 to 4 touch two (#390, #397), and both changed a workflow file, so they waited already. 5 touches none: no merge changed one of those keys or added such a dependency.
- 6 to 9 touch three more: #374 and #382 (the field app's test set-up) and #376 (the copy lint's code).
- **Leave out** `copy-lint.config.json` (14 of the 64: each new button key), `apps/web/e2e/setup/seed.ts` (17) and the rest of that folder. A button key is not worth the owner's label; the price is that the copy lint's limits and folders can change unread.

**What holds**
- 16 names (the slice's and the older ones), each added, in capitals and in an oddly named folder (`%`, `#`, `?`, `&`, a space, a line break, an accent), and five files the repository holds, each deleted and renamed away: all 58 cases wait. On `main`'s version 48 of the 58 merged.
- After the label: added, changed, deleted, or in capitals in an odd folder: 64 of 64 take the label off (`main`'s version: 9). With nothing pushed since, all 16 merge. A link in place of a file waits, labelled or not (32).
- **The lockfile can stay ordinary.** pnpm refused a lockfile that sends vitest to a local archive, to another address or to another package's archive, whatever the settings.
- Two `scripts` keys in one `package.json`: the judge, pnpm and turbo all take the last.
- The names match the installed tools' own lists: vitest reads `vitest.config` and `vite.config`, jest's seven endings and ESLint's six are covered, and vitest 5 has no workspace file any more.
- `packageManager`, `devEngines` and `engines` merge, as the builder recorded. pnpm and Node then still come from their own registries, so I count it as low.
- The two test files: 263 passed (263), run by me. The four documents and the list agree, and the document links are good.

**What the label cannot guard:** the tests and the code under test are ordinary files, so a test can be weakened or taken out with no label. That is review's work, not this list's.

**Not checked:** `copy-lint.config.json`'s effect; the Windows runner; the packages the eval scripts load besides the listed ones. **Not run:** the journeys (no sign-in in this session; the slice changes no screen and no journey spec, so there was none to read), `pnpm test:security`, `pnpm build` and the whole-repository checks (the builder's figures, not repeated). Data isolation, definers, commands, money, copy and layout do not apply.

**For the lead:** any of these fixes is a push, so the owner's label counts only from 15 minutes after it. Taking 1 to 4 in now costs one round; taking them later costs another label.

### 23-12-2026, seat 10 (lane 625): second of the two Tier A reviews, the ordinary day
Reviewed at `5ade70104`, Opus 5.6 at high; the other review not read. **Verdict: the owner's `checks-ok` may be asked for.** Nothing critical or high; one medium and one low follow-up, neither worth a push before the label.

| # | Severity | Where | Finding | Status |
|---|---|---|---|---|
| 1 | Medium, the lead's to decide (the builder names it) | `automerge.yml:85-87` and `EVAL_PATHS` | The comment says a change of the default model waits for the owner, "who reads the live evals first". For `default-model.ts` none run: `EVAL_PATHS` answers false for it and true for `models.ts`, and `agent-evals.yml` does not name it. So a pull request that moves every agent to another model merges on the label alone, unmeasured, while the comment tells the reader otherwise. Still better than `main`, where it merges with no label | Confirmed in the definitions |
| 2 | Low | `merge-workflows.test.ts:145`, `:209` | No look runs a checks file in capitals. With the small letters taken out, all the looks still pass; the four cases that fail do so on the text of the definition's first line, and the predicate they use lowers the path in JavaScript, not in jq. The jq itself is right (below) | Confirmed |

**Fixes**
1. Add the path to both lists of eval paths in the slice that waits for `ANTHROPIC_API_KEY` anyway (`feat/ai-held`), as the builder proposes. Until then, tell the owner with the label's request that this one file gets no live run.
2. One path in the looks' list, such as `packages/new/PACKAGE.YAML`, with the next change to that file.

**The ordinary day.** All 217 pull requests merged from 26-10-2026 (the first since 22-10) to 23-12-2026, their files and `scripts` read from GitHub by GET, judged by the old and the new `CHECKS_PATH` and `MERGE_RULE` side by side, unlabelled:

| Answer | Pull requests |
|---|---|
| merges before and now | 132 |
| waited before and waits now | 84 |
| merged before, **waits now** | 1: #449, for `apps/field/jest.config.js` |
| waited before, merges now | 0 |

- **#449 should wait.** It added one package to `transformIgnorePatterns`, harmless in itself, but that file decides which of the field app's tests run and on what. That is the one extra wait in two months. #306 and #359 also hold a new name (the jest config, `default-model.ts`) and waited already for others.
- **Dependabot:** the nine groups answer as before: eight merge, and #224 waits for `packages/ui/vitest.config.ts`, as it did. #223, an Actions bump, waits as it did.
- **Now:** none of the 157 other branches on GitHub, the open pull requests among them, changes its answer by path.
- Whole looks with a stand-in `gh` over a scratch repository agree: a Dependabot group and an ordinary slice merge unlabelled, also when `main` changed the jest config and `.gitattributes` since; a labelled jest change keeps its label through `main`'s own change to another line and loses it to a push.

**Checked and sound**
- **Small letters over the old names:** no name of the list holds a capital, so none stops being held. Over 6,191 paths (every tracked file and every path of those pull requests) the new list holds all 72 the old one held, and four more: `.gitattributes`, `.node-version`, the jest config and `default-model.ts`. All 72 written in capitals are held now; none was before.
- **A `package.json` in capitals,** in whole looks: a version bump merges; a changed script waits; after the label an added script takes the label off, a version bump does not, and `main`'s own change to another script stands; `package.json` renamed to `Package.JSON` waits; one under `node_modules` waits whole. The definitions of `main` merge the changed script, the script added after the label and the one under `node_modules` unread.
- **The documents:** AGENTS §8, `CLAUDE.md`, TESTING §6 and slice-integration §8 each give every new file name. As before, slice-integration leaves out the agents' files; only TESTING says that capitals do not matter, and the other three link to it.
- **The tests:** 48 copies of the workflow with one fault each (every line out, each new half of a line out, each new name held at the root only, `node_modules` loosened, a capital in a name, the small letters out, each of the two flags out). Every one failed a case, and the case names the fault: a new name's line out fails its own four waits, its push after the label and the list's case; each flag fails exactly its one case. The unbroken copy: 263 passed (263).
- **Nothing else changed:** beside `CHECKS_PATH` the parsed workflow differs from `main`'s in the two flags only. `main`, 22 commits ahead, merges cleanly and changes no checks file.

**Not run**
- Nothing ran on GitHub, and no Windows runner was tried. What pnpm, vitest and jest read is the builder's evidence.
- The web suite, typecheck, lint, build and `test:security`: the builder's figures stand. Points 1 to 7 and 9 of the reviewer's list do not apply (no table, command, screen or copy).
- Of the 48 faults, four ran the two whole files; the rest ran the list's, the evals' and the capitals' cases, with the looks of the name at fault.

**For the lead:** any push to `fix/fu-close-out-ci`, this entry copied there included, starts the owner's 15 minutes again.

### 23-12-2026, seat 3 (lane 653): the check of lane 632's fixes, both reviews
Checked at `5105b41ca` (the workflow of `46d3090d5`, with the queue's #454 merged in), Opus 5.6 at high. **Verdict: ask for the owner's label after one more push, two lines in `CHECKS_PATH` (finding 1).** Seat 4's five ways are closed as it described them, and all the findings of both reviews are fixed. Two ways past still work, neither from lane 632's fixes: a file the queue brings (finding 1), and the lockfile (finding 2, on `main` today too). Finding 2 needs a slice of its own and does not hold this label: no name in this list can close it, and the branch is stricter than `main` in every case I tried.

| # | Severity | Where | What is wrong | Fix | Status |
|---|---|---|---|---|---|
| 1 | Medium, before the label since it is two lines | `automerge.yml:130`; `apps/web/playwright.config.ts:5` | The queue's `apps/web/e2e/support/parts.ts` picks the journeys each CI job runs. The Playwright config imports it, and the list holds only the other import, `server-env.ts`, though its comment (line 88) says it holds "what the Playwright config imports". One line added to `parts.ts`: `playwright test` ended with exit 0 and no output for part 1 and part 2; without it the same run fails here, with no app. A condition on one name left a spec out (52 files, then 51). `tools/load/check-harness.mjs` and its `lib/harness.js`, which alone decide the new *Load harness* job, are the same kind | `or . == "apps/web/e2e/support/parts.ts"` and `or test("^tools/load/(check-harness\\.mjs\|lib/harness\\.js)$")`, with the three paths in the tests' `CHECK_FILES` | Confirmed: all three merge unlabelled and after the label. For the load files the effect is read, not run. On a copy with the two lines all three wait, and the ordinary cases below answer as before. **Fixed in lane 665** |
| 2 | High, a slice of its own | `automerge.yml:107` (the lockfile is left out) | Seat 4 found that the lockfile can stay ordinary, because pnpm refuses one that sends vitest elsewhere. That holds for the form `vitest@5.0.0` with another tarball, not for others. With `^5.0.0` untouched in the `package.json`, pnpm 12.10.1's `--frozen-lockfile` check passed (exit 0) a lockfile whose entry is `link:` to a committed folder, `file:` to a committed archive or folder, or an `https:` archive. So a pull request with only `pnpm-lock.yaml` and such a folder would replace a package's test runner, and it merges with no label | Judge the lockfile by entry, as `PACKAGE_KEYS` does a `package.json`: each line that holds `link:`, `file:`, `directory:`, `tarball:` or an address. Today those are 15, all links to the workspace's own packages, so a bump still merges. The file is 811 KB, and GitHub's contents API gives up to 1 MB | The merge is confirmed. The effect is **plausible**: I ran the check with `--lockfile-only`, since this lane may not install. First step of the slice: one real offline install in a throwaway folder. **Open, a slice of its own** |
| 3 | Low | `automerge.yml:165-168` | `plain_range` takes `1-a.tgz`, `x-a.tgz` and `5.0.0-a.tgz` as plain, so they merge. pnpm asked the registry for each and not the file of that name beside it. What it does when the registry answers that there is none I could not try | Let a prerelease follow three numbers only, and refuse a version that ends in `.tgz`, `.tar` or `.tar.gz`; with finding 2 | Merge confirmed, no effect seen. **Fixed in lane 665** |
| 4 | Low | `docs/09-testing.md:203` | Two phrases of the joined paragraph (below) | Below | Confirmed. **Fixed in lane 665** |

**How it was tested.** A program took the step and its definitions out of the workflow file, and they ran unchanged in a scratch folder. A stand-in `gh` answered from a real throwaway git repository made of this branch's own files and only wrote down each write. Nothing acted on GitHub. **The stand-in can fail:** the same cases ran on `main`'s version too.

**Seat 4's five ways again:** 47 changes, each unlabelled, labelled with nothing pushed since, and pushed after a label. Line numbers are of `automerge.yml` on this branch.

| Way | Inputs | Unlabelled | Pushed after the label | Decided by |
|---|---|---|---|---|
| 1 | `.turbo/` with a cache entry, a `config.json`, in a package, in capitals; turbo's old cache under `node_modules` | waits | label off | line 120; line 141 |
| 2 | `.gitleaks.toml` | waits | label off | line 117 |
| 3 | the base `tsconfig` changed and deleted, a package's, two `.tsbuildinfo` | waits | label off | lines 118, 119 |
| 4 | `tools/lint/run.mjs` emptied and deleted | waits | label off | line 133 |
| 5 | `name` changed, removed and given twice; `bin`, `directories`, `babel`, `jest`, `prettier`; a script; no JSON; a list for the dependencies; vitest as a number | waits | label off | lines 173 to 175 and 172 |
| 5 | vitest as `workspace:`, `file:`, `link:`, `npm:`, `jsr:`, `catalog:`, three addresses, `a/b`, six paths, a tag, an empty text | waits | label off | lines 176 and 177 |
| 5 | vitest as `5.0.0-a.tgz`, `1.0.0-a.tar.gz`, `1.0.0-a.tar` | **merges** | **merges** | line 168, finding 3 |

- On this branch 44 of the 47 wait, and the same 44 take the label off; labelled and untouched, all 47 merge. On `main`, 45 merge unlabelled and unread; the other two are the script and the broken JSON.
- 102,203 random versions: none with `/`, `:`, `@`, `#` or `%` counts as plain. Of the repository's 97 different versions only `workspace:*` is not plain.
- The root's `resolutions`, `overrides` and `pnpm.overrides` merge, and pnpm reads none of them. `packageManager` and `devEngines` merge, as recorded.

**The keys before and after the label** (whole looks, the label given for a changed script)
- **Label off:** a push that changes the name, the bin or the approved script again, points an approved alias elsewhere, deletes the `package.json` or adds a new one; `main` taken in with another key slipped in, or with `main`'s own new key dropped. The summary names the key each time.
- **Merges:** a version bump, a plain dependency moved between two kinds, keys only put in another order, `main`'s own key taken in cleanly, that and an ordinary push after it. So do a push that takes the approved change back, and `main`'s script kept in place of the pull request's: no key then differs from `main`.

**Ordinary pull requests**
- **Merge unlabelled:** a bump with its lockfile; a plain dependency added and one removed; a package's own version and `exports`; a screen with its copy, migration, spec and run file; the copy lint's settings; a Dependabot group over every package. All but the group, also as a push after the label.
- **Wait:** a Dependabot major, and a group that also changes a script.
- **From the repository itself**, by commit: #438 (a group) is updated from `main`, #431 (a major) and #402 (Actions) wait, the same on both versions. This branch waits, and merges once labelled.

**Seat 4's 6 to 10 and seat 10's 1 and 2** are fixed as lane 632 says, read in the list and its tests: 367 passed (367) in the two workflow test files and `ci-journeys.test.ts`, run by me on the joined branch. The merge changed neither the workflow nor its two test files.

**The paragraph in `docs/09-testing.md`.** It says what the workflow does, and the join is clean: every phrase is one side's, and neither side's change is lost. The slice's words on the label and the queue's figures (125, 75, 23, 45, 15, 375 and 1,250 minutes) are all there, and the sums agree. Two phrases to mend with the push:
- "(its files, its `scripts`, how far it is behind)": the workflow reads all the keys of `PACKAGE_KEYS` now. "Its `package.json` keys" in place of "its `scripts`".
- "a full pull-request run is about 125 minutes" leaves out the two jobs that run only for some changes: the field app's build (about 25, for each lockfile change) and the load harness (about 8). The one green run of the new shape (#454) took 170 minutes with both and 137 without; its journeys took 81, the security parts 25. A documents-only run took 16.

**Not run:** any journey. This slice changes no journey spec, and those the queue brings belong to its own reviews; I read `parts.ts`, the Playwright config and `ci-journeys.test.ts`, and only had Playwright list the specs. Also not run: `pnpm test:security`, build, typecheck, lint and the whole web suite (the builder's figures), an install of any kind, the Windows runner. Data isolation, definers, commands, money, copy and layout do not apply.

**For the lead:** the push for finding 1 starts the owner's 15 minutes. With the label's request, still say that `default-model.ts` gets no live run. After those two lines another review is not needed: their test cases are the check.
