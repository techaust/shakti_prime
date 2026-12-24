# The field app: the person's own day (vs-field-2)

| | |
|---|---|
| Branch | `feat/vs-field-2` on GitHub, from `main` once `vs-field` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it sends a person's own check-ins and colleagues' names to the phone |
| Usage | the outline by the lead on the PC and the brief by seat 6, both Opus 5.6 at high, 23-12-2026; taken out of [`vs-field.md`](vs-field.md) by seat 13, Opus 5.6 at high, 23-12-2026; the early check and the screens built by seat 13, Opus 5.6 at high, 23-12-2026; the fix round by seat 13, Opus 5.6 at high, 24-12-2026 |
| State | the review's 13 findings are mended and the checks are green (Report, the fix round) |
| Next step | seat 20 looks at the last mends |

## Brief
Part two of [the field app's screens](vs-field.md), whole as that brief had it: Check in, Claims, the list of what the phone keeps, and Changes to check, with two small server reads. It stands on part one's parts (`apps/field/src/components`). Read what `vs-field.md` names first, its report, and [the borders](visual-borders.md), whose rows `field` hold where this brief says otherwise. No package is installed.

### Part two: the person's own day
13. **Check in** (F12, F14, F19). Where are you: today's visits first, with hour, customer and place, then the office, then other jobs. One main button, **Take my photo and check in**, and the shutter checks in; with the place not found it still lets the person in and says that the office will look at it, as now. The photo is kept as a draft from the shutter on, so that closing the app while the place is looked for loses nothing (today it is in memory only). Whoever is in sees since when and where, and the main button becomes Check out, which asks. Today's and yesterday's check-ins stand under it (**new; missing query A**). A second company is still asked for when the person has two. The words about who sees the photo stay.
14. **Claims** (F12, F16, F23, F27). A list with a state label each, and "To be paid back to you" above it: the sum of the claims sent and not yet paid back or turned down, worked out in paise by a tested function from what the phone has, which is the claims of the last 30 days and every draft; the line says so. A claim shows its company, its spends, its total and what is still missing; a spend has its own page, with the bill's photo, its amount in rupees, its day typed DD-MM-YYYY (sent as the command wants it), what it was for and which job. Remove is under More and asks. **Save for later goes** (lead to confirm): a claim is kept as it is typed, and its draft goes to the office on leaving once each spend is complete; until then the list says "On this phone only". Several claims can be open at once, so a draft is kept per claim; a draft kept under the old single key is carried over, never lost. A claim that was turned down says so and to ask the manager: no reason is stored anywhere.
15. **Kept on this phone.** **New screen**, from the strip on Today and from Settings: each change by its name and job, each photo by what it is of, what is being sent now and how far, and Send now. All of it is on the phone already (`waitingCommands()`, `engine.ts:838`; the uploader's status), and no server read is added. The words are true to how it works: work is sent while the app is open.
16. **Changes to check** (F16, F19). Each change is headed by its step or survey, its customer and place, from the project named in what was sent; today none names its job. For an answer both sides changed, the two values are two choices, each with who and when (**missing query B**), and one main button sends the choices. That needs **a choice for each answer**: `engine.resolve()` (`engine.ts:896`) takes one choice for a whole change, so it learns which fields are the person's; the rest are left out of what is sent again. The server does not change. A step refused because its checklist was sent back offers Correct the checklist. The rest are read and taken off with one press. An empty list says that nothing needs checking, and never that everything has reached the office while something waits.
17. **What part two reads that is missing.**

| Read | For | What it costs |
|---|---|---|
| A. The person's own check-ins of today and yesterday, as a collection of the pull (`packages/domain/src/sync/collections.ts`) | point 13 | One more read in every pull: a few rows by the person's own staff record, through `attendance_events_employee_idx`, under `attendance_events_read`, which already lets a person read their own. No policy and no migration of Postgres. A new record, a new table in the phone's store with its own migration, a wrong-person and a wrong-company test, and `EXPLAIN (ANALYZE)` at volume. Never the photo or the coordinates. The collection's name is a strict list (`sync.ts`), so an older app would refuse the pull: nothing is deployed, and the lowest version that works (`FIELD_MIN_APP_VERSION`) is raised with the first release that has it. |
| B. The name of who marked a step done, and of who changed a survey's answer | point 16 | Two names looked up by key for each page of a pull; `principals_read` lets every signed-in person read a name. The two collections take new codes, so each phone reads them once again. The office keeps the person beside the time in `field_changed_at`; the pull drops it (`collections.ts:660-668`). |

   Not built, each for its reason (lead to confirm):

| What it would show | What it would cost |
|---|---|
| The pump's size ("5 HP solar pump") | No record of the phone has it. It would be a definer over the order's lines and the items' specification for each project of the pull. The place and the company stand there instead. |
| The time a photo or a signature reached the office, and the signature's picture later on another phone | Signatures are not pulled, and the phone drops its copy once the office has it. A collection of its own, and a download of the file. "Sent" stands there instead. |
| Why a claim was turned down | Nothing stores a reason. A column, a change of the command and of the web's screen: `vs-money`'s ground. |

**Early check:** the reads A and B with their security tests and `EXPLAIN`, the claims' sum, and `resolve()` with its choice for each answer, before the screens.

**Journeys and pictures,** made as part one made its own: in, then out, and the app closed in between; two claims at once; the list sending; one change with one answer mine and one theirs.

**Files owned:** in `apps/field`: `app/check-in.tsx`, `app/expenses.tsx`, `app/conflicts.tsx`, the new screen for what is kept and its hidden tab, `check-in-screen.tsx`, `expenses-screen.tsx`, `conflicts-screen.tsx`, `src/capture`, `src/sync`, and the tests of these; `packages/contracts/src/api/sync.ts` and `sync-records.ts`; `packages/domain/src/sync` with its suites. The lines of `phase4.md` §7.4 and §8.5 that become untrue. `messages/en.json` of the app is append-only; a word nothing uses any more is taken out.

**Do not touch:** `packages/ui`, `packages/tokens` and `docs/08-design-system.md` (`vs-kit`: a colour or an icon that is missing is reported); `src/auth` (`sr1-sessions-lockout`, `fu-phone-signout`); how the engine sends and the uploader works, beyond `resolve()`; every page of `apps/web` (a project's page, visits and papers are `vs-projects`', leftovers and returns `vs-stock`'s, claims to approve `vs-money`'s); any command, state machine, permission or policy; `package.json` and the lockfile.

**Review checklist:** that of [part one](vs-field.md), and:
- A person never gets another's check-in, in the same company or another; the pull's plan uses the index at volume; an old store on the phone opens after its migration with its drafts and unsent work whole.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-field-2 <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-field-2 blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026, seat 13 (lane 765)
Built by a slice builder on Opus 5.6 at high, in the cloud VM's worktree `vs-field-2` (Postgres 54331; the full suite on 54334). Skill loaded: `vercel-react-native-skills`. No new screen: only the server's reads, the phone's store and what a sign-out does with it.

**The full security suite is not green: it exited 1.** One file, `packages/domain/tests/commands/tax.test.ts`, stopped in its set-up; the slice does not touch it. See "Checks" and "For the lead", 1.

**What the server sends, and to whom**

| What | Who gets it | Never sent |
|---|---|---|
| `attendance_events` (new, code `ae1`): when, in or out, the office or the job, of today and yesterday in India | Only the person whose staff record it is, in the companies of the request, whatever else their role reads | The photo, the coordinates, the distance, the review mark |
| `expense_claims` (`ec2`): `rejectionReason` ([borders](visual-borders.md), the row on why a claim was turned down) | Only the person whose claim it is, as before | |
| `project_milestones` (`pm2`): `doneByName` | Who had the step before: the people on the project and its owner | |
| `surveys` (`sv2`): `answeredBy`, a name for each answer | The same | |

No migration of Postgres was needed: the policies and `app_reader`'s grants were there. Nothing is numbered after 0446. The names are one lookup by key for each page.

**The phone**
- The store's version 5 adds `attendance_events`. A test opens a version 4 store with a waiting command, a change to check, a photo and two drafts, all whole.
- `engine.resolve()` takes `mine`, `theirs` or `{ mine: [fields] }`. Only the chosen fields the office had kept are sent again, dated now. This changes plain `mine` too: it no longer sends again the fields that had already gone in, so a later change by the office to one of those stays.
- A claim is a draft under its own id. The one claim under the old key is carried over. The expenses screen has the smallest change that keeps it working: it still shows one claim at a time.
- A check-in is a draft from `recordCheckIn` on, until the place is found (`src/capture/check-in.ts`). One the app was closed on is sent at the next start, with its own time and no place. **Today that is the press of Check in, not the shutter:** the selfie before it is still in memory only until the new screen joins the two.
- `toBePaidBack()` adds the claims `submitted`, `manager_approved` and `approved`, in whole paise.

**What a sign-out does with them** (the same when another person's sync comes first)
- Leaves the phone: the check-ins, the claims pulled, and the colleagues' names, also those inside a change still waiting for a choice and in an answer that lands after the sign-out.
- Stays, unseen by the next person, and goes once when the first is back: unsent commands, each claim's draft, a check-in under way (also when its place is found while the second person is signed in).
- After 30 days: the drafts go with their photos, as `fu-phone-signout` made it.

**Tests added:** 22 in the field app (552 to 574): `shared-phone.test.ts` 6, `check-in.test.ts` 6, `engine.test.ts` 4, `store.test.ts` 2, `draft-kinds.test.ts` 2, `capture.test.ts` 2. On Postgres: `apps/web/tests/field-day.test.ts` 11, through the real routes by person and company, and 1 in `attendance-expenses.test.ts` (HR, an Executive, a colleague, an agent). 1 in contracts. The sweep's list has the new collection. In existing tests: `store.test.ts`'s version numbers moved to 5, its older stores open with their own tables' models, `session-sync.test.tsx` waits for the draft's write, and fixtures carry the new fields.

**Checks**

| Check | Exit | Result |
|---|---|---|
| `pnpm test:security` in full on 54334, `--concurrency=1`, clean tree at `33e4d3699` | **1** | db 3,847 passed; domain 3,069 passed, 12 skipped, 1 file failed; web 874 passed, 3 skipped |
| `tax.test.ts` alone on 54331 | 0 | 12 passed |
| `pnpm lint` whole; `pnpm typecheck` (12 tasks); `pnpm format:check`; `pnpm copy-lint` | 0 each | |
| Unit tests | 0 each | field 574; domain 4,399; contracts 383; web 2,756, 1 skipped |
| `check-doc-links.py` | 1 | its one finding is the known orphan `vs-kit.md`, older than this slice |

**Not run:** any journey or picture, `pnpm build`, `js-budget` (no source of `apps/web` changed), and the app on a phone or emulator. The store's migration is proved on the tests' LokiJS adapter, not on SQLite.

**`EXPLAIN (ANALYZE, BUFFERS)`** as the person, under the policies, on 54331. The first two rows: 2,000 people, 40,037 check-ins, 40,008 claims. The last: 35,005 projects, 175,000 steps; that script adds no surveys, so the survey times show the path and not a volume.

| Read | Plan | Time |
|---|---|---|
| Check-ins: membership; a full page | `employees_user_entity_unique`, then `attendance_events_employee_idx` with the day in its condition; 10 buffers | 0.18 ms; 0.29 ms |
| 20 colleagues' names; claims, membership and page | `principals_pkey`; `expense_claims_employee_idx` | 0.07 ms; 0.25 and 0.20 ms |
| Steps, Field Engineer and Project Manager; surveys | | 2.2 to 4.8 ms; 1.4 to 2.6 ms |

**For the lead**
1. **The failed file.** `dcr-loan-gates.test.ts:556` and `duplicates.test.ts:1234` take `(select id from price_lists limit 1)`. With one database for the three packages, that was the db suite's own fixture list, and both left a quote on it (I read the two rows on 54334), so `tax.test.ts` could not remove the list. CI runs each package as a job of its own. I changed neither file: they are not this slice's. Until they name a list of their own, the one-database run can fail this way.
2. **Found, not caused here: some roles cannot sync the app at all.** The pull answers 500 for HR and a Sales Team Lead (seen on both): `app.sync_project_sites()` refuses a person without `projects.read`. By the seed, a tele-caller for cold calls, a Store Manager and an Inventory Manager lack it too. Every staff role may check in, so this matters for Check in. It needs a definer or the pull changed, which this brief does not allow me.
3. **One full pull a day.** A record that leaves the set makes the next round a full one, so a person who checked in gets one after midnight. Visits and claims do this already. The brief counted only "a few rows".
4. The new records are strict: an older app would refuse them. `FIELD_MIN_APP_VERSION` rises with the first release, as the brief says.

**Assumptions**
- `needsReview` is not sent: the brief names when and where only.
- A check-in the phone refuses to keep (it is full, or the app must be updated) leaves no draft, since the screen still holds the selfie for another press.
- A check-in under way is not named among the unsaved work before a sign-out; it goes when the person is back.
- A choice of no answer counts as the office's.

**Documents:** `phase4.md` §7.4 and §8.5, `06-api.md` §3.2, `07-security.md` (Mobile), `09-testing.md`.

**Left for `continue`:** the four screens, their words, journeys and pictures, and the drafts' use from the shutter on.

### 24-12-2026, the lead: two small ones from the check of part one

N1 and N2 of seat 12's check (`origin/feat/vs-field`, its last part) are yours: the camera does not listen to Back while something covers it, and what the office takes away while a question is open. Take `origin/feat/vs-field` in when the lead has put `main` into it.

### 24-12-2026, seat 13: done (lane 787)
Built by a slice builder on Opus 5.6 at high, in the cloud VM's worktree `vs-field-2` (Postgres 54331; the full suite on 54334). Skill loaded: `vercel-react-native-skills`. Part one's fixes (`origin/feat/vs-field` at `2e9bac3d6`) came in by one merge commit, `5eb32dc7c`, and `main` to pull request 475 by a second one of the same branch (at `f99657b5d`), `6f2efc34b`. Neither had a conflict, and the lockfile did not move.

**The full security suite passed, exit 0, at `32f0d158d`, before `main` came in. On the merged tree it exited 1 for one test of 3,303 in the domain package,** in `warranty.test.ts`, which this slice does not touch: the claim's random id held the digits the test refuses. The file passed three times when it was run again by itself. See "For the lead", 2. The app has not run on a phone or an emulator: the pictures are its own screens drawn in a browser.

**What was built**
- **Every staff role can sync.** The pull answered 500 to each role that does not read projects. The sites' read now asks `projects.read` first, so such a person gets their own check-ins and claims, and nothing of a job (`packages/domain/src/sync/collections.ts`). No definer, policy or migration changed.
- **Check in** (`check-in-screen.tsx`). Today's visits, then the office, then other jobs. The shutter checks in, and the photo is kept from that moment: closing the app while the place is looked for loses nothing. Whoever is in sees since when and where; Check out asks, and names the visits left. Today's and yesterday's check-ins stand under it.
- **Claims** (`expenses-screen.tsx`, `src/capture/claim-list.tsx`, `claim-page.tsx`, `spend-page.tsx`). Several at once, each kept as it is typed, with "To be paid back to you" above. A claim that was turned down shows its reason ([borders](visual-borders.md)). Save for later is gone.
- **Kept on this phone** (`/kept`, `kept-screen.tsx`), from Today's strip, Settings and To check: each change and photo by its name and job, how far the one being sent is, and Send now.
- **Changes to check** (`conflicts-screen.tsx`). Each change by what it was, customer and place. For an answer both sides changed, two values with who and when; one button sends the choices.
- **An alert that opens a job** closes a question, a sheet or a camera on these screens, by part one's parts. The place, job and spend chosen stay.
- **The lead's two small ones** (`5cf291af0`), each with tests that failed first.
  - N1: the camera does not listen to Back while the authenticator code page covers it (`src/capture/device.tsx`).
  - N2: what is open when the office takes a job away does not open again when the job comes back. Every question and sheet closes as its screen stops drawing it, in one place (`src/components/overlay.tsx`); the cameras of the survey, the checklist and the delivery close with their job.
  - The same on this slice's screens. **Check in had a real fault here:** with the camera open for a job the office then took away, the shutter would have recorded a check-in at the office. The camera closes now, and the place is chosen again. A claim that is gone, or was sent from the website meanwhile, goes back to the list. In Changes to check, an answer sent again and changed again by the office is asked afresh; before, the old choice was still marked.

**Tests.** The field app has 659 (574 at the early check; the tests of part one's fixes are among them). New files: `day-journeys.test.tsx` 4 (in, the app closed, out; two claims at once with the list sending; one answer mine and one theirs, with an alert between; the pages at 1, 1.3 and 2 times the text), `kept-screen.test.tsx` 4, `change-names.test.ts` 2. Grown: `capture-screens.test.tsx` 14 to 23, `conflicts-screen.test.tsx` 1 to 6, `parts.test.tsx` 25 to 27, `camera.test.tsx` by 1, and `job-routes.test.tsx` by 3 places an alert can find the person and 13 of a job taken away and given back. On Postgres, `field-day.test.ts` now asks for a sync as each of 11 staff roles, 23 tests in all. Put back on the early check's `collections.ts`, five of them fail, so they do hold the fix. No test was skipped or removed; the ones of the old Check in, Claims and To check screens were rewritten for the new ones.

**Checks**

| Check | Exit | Result |
|---|---|---|
| `pnpm exec turbo run test:security --concurrency=1 --continue` in full on 54334, clean tree at `32f0d158d`, **before the merge of `main`** | 0 | db 3,847 passed; domain 3,081 passed; web 886 passed, 3 skipped |
| The same on the merged tree, clean at `b3d1993db`, on an empty database, run by the seat | **1** | db 3,898 passed; domain 3,302 passed, 1 failed; web 914 passed, 3 skipped |
| `warranty.test.ts` by itself after it, three times | 0 each | 15 passed each time |
| `field-day`, `sync`, `field-jobs` and `phase4-sweep` suites on 54331, merged tree | 0 | 60 passed |
| The field app's whole suite | 0 | 659 passed |
| `turbo run typecheck --force` (12 tasks); `pnpm format:check`; `pnpm copy-lint` | 0 each | |
| `pnpm lint`, whole | 0 | |
| Unit tests: contracts; domain | 0 each | 383; 4,423 |
| `check-doc-links.py` | 1 | its one finding came with `main`: a path in `fu-label-files.md` that is a branch, not a file |

All but the first three ran on `5cf291af0`, with both merges in it; only this file changed after it.

**Not run:** the app on a phone or an emulator, and with it TalkBack, the real camera and the store's migration on SQLite; `pnpm build` and `js-budget` (of `apps/web` only a test changed); `db:docs` (no migration); web's unit tests in this lane; the web journeys (no web page changed).

**`EXPLAIN (ANALYZE, BUFFERS)`** of the changed read, as the person, on 54331, before the merge of `main`, with 35,005 projects, 175,000 steps, 69,667 assignments and 2,005 sites:

| `customer_sites` as | Membership | A full page | Since an hour ago |
|---|---|---|---|
| Field Engineer, 12 projects | 3.3 ms | 2.1 ms | 2.0 ms |
| Project Manager, 200 projects | 3.6 ms | 3.4 ms | 2.8 ms |
| HR Admin, who reads no projects: `sync_project_sites` is never executed | 0.20 ms | 0.10 ms | 0.10 ms |

The other reads are in the early check.

**The sheets,** at commit `0eafce329` and out of the tree since. Each was looked at, at 360 and 320 px and at 1, 1.3 and 2 times the text; the last run found no cut or broken word, and nothing to press under 44 px.

- Check in: [beside the drawing](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-01-check-in.png), [dark and higher contrast](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-02-check-in-looks.png), [sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-03-check-in-sizes.png), [sizes with no place found](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-04-check-in-no-place-sizes.png)
- Checked in: [beside the drawing, and the question](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-05-checked-in.png), [sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-06-checked-in-sizes.png), [the camera, and the question large](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-07-check-out-question-and-camera-sizes.png)
- Claims: [the list](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-08-claims.png), [its sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-09-claims-sizes.png), [one claim](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-10-one-claim.png), [its sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-11-one-claim-sizes.png)
- A spend: [beside the drawing](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-12-a-spend.png), [looks and the camera](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-13-a-spend-looks-and-camera.png), [sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-14-a-spend-sizes.png), [its questions on a small phone](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-15-a-spend-questions-small-phone.png)
- Kept on this phone: [beside the drawing](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-16-kept.png), [looks](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-17-kept-looks.png), [sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-18-kept-sizes.png)
- Changes to check: [beside the drawing](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-19-changes.png), [looks](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-20-changes-looks.png), [sizes](https://github.com/techaust/shakti_prime/blob/0eafce329b85a71329d7a600909e4db450948865/docs/14-reviews/2026-12-vs-field-2/day-21-changes-sizes.png)

**Scores,** by my own count, for the reviewer to confirm. Points 6 and 7 have none: axe and the page weight are checks of a web page.

| Screen | 1 | 2 | 3 | 4 | 5 | 8 | 9 | 10 | What keeps it from ten |
|---|---|---|---|---|---|---|---|---|---|
| Check in | 10 | 9 | 10 | 10 | 10 | 9 | 8 | 9 | with no place found, Find me again is cut by the foot at 360 px; no pump size |
| Checked in | 10 | 10 | 10 | 10 | 10 | 9 | 8 | 9 | the main button is Check out, not the next site's check-in |
| The selfie | 9 | 9 | 10 | 10 | 10 | 8 | 8 | 9 | no real camera; no oval for the face; it says "in or out" even when checking in |
| My claims | 10 | 10 | 10 | 10 | 10 | 9 | 9 | 9 | at twice the text the first claim is under the first screen |
| One claim | 10 | 10 | 10 | 10 | 10 | 9 | 9 | 9 | at twice the text on a small phone Add a spend is under the fold |
| A spend | 10 | 9 | 10 | 10 | 10 | 9 | 9 | 8 | a long list of jobs is not folded; the day is typed, with no calendar |
| Kept on this phone | 10 | 10 | 10 | 10 | 10 | 9 | 8 | 9 | each photo stands in its change and again in its own list, so the page is long |
| Changes to check | 10 | 10 | 10 | 10 | 10 | 9 | 9 | 9 | with many changes the main button is far from the first choice |

**Where it differs from the drawing, and why**
- Checked in: Check out is the main button and Check in again the other, as the brief says; the drawing has "Check in at Dudu" as the main one.
- No pump size (the brief). No "Found just now" line, and no distance beside a past check-in: the pull does not send it.
- Other jobs are folded under "Show 3 other jobs". The drawing leaves them out.
- The shutter checks in, with no second look at the selfie. This is the brief's.
- Money shows its paise. New claim has no plus sign: the app has no such icon.
- The label is "On this phone only", the brief's words, where the drawing has "Not sent yet".
- The company is a choice of buttons, not a list that opens, and stays fixed once a receipt is kept under it.
- No answer is chosen beforehand in Changes to check, and pressing the button with one missing says so. The drawing starts on "yours"; a choice nobody made could then overwrite a colleague's answer.
- While it sends, the page keeps its title and a band says so. What has gone stays on the list, marked Sent, until the person leaves it.
- There is no count beside "Spends" (`08-design-system.md`: a section's note is never a count of its own rows).

**Decisions the brief did not settle**
- A new spend starts with no category chosen, and on office spending until a job is chosen.
- Sending a claim does not ask first. A claim already sent is not opened from the list.
- Correct the checklist shows only when the office sent it back; one not yet signed off offers to open it. A step whose checklist is not on the phone has only Take it off the list, as in the sheet.
- The button "Take my photo and check in" is 26 characters, two over the limit for a button's words. It is the brief's own label, its key is not on `copy-lint`'s list, and on one line it fits at 320 px.

**For the lead**
1. **The early check's red file is settled.** The coordinator ran the domain suite alone on a fresh database at `cd0c53cdc`, as CI does: `tax.test.ts` passed, 12 of 12. In this lane's full run it passed too.
2. **Tests that fail by chance on any branch; two of them did so in this lane.** They write out rows with random ids in them and refuse a bare run of digits, which an id can hold.
   - `packages/domain/tests/commands/warranty.test.ts:572` refuses `/12000/`: the claim's id was `01a2a594-6018-75f1-9819-1fef1a812000`.
   - `packages/domain/tests/commands/dispatch.test.ts:1388` refuses `/500(\.00)?\b/`: a document's id was `01a2a500-ac82-…` (the domain suite alone at `cd0c53cdc`: 3,080 passed, 1 failed).
   - The same shape, by reading and not seen to fail: `purchase-orders.test.ts` (`1180`, `20000`, `1000`), `project-qc-costs.test.ts` (`1200`, `3000`), `inventory-report-export.test.ts` (`18000`, `36000`) and `dcr-loan-gates.test.ts` (`150000`), all in `packages/domain/tests/commands`. Whether each one's text holds an id was not checked.
   - The mend is in the tree: `packages/db/tests/security/handover-cmc.test.ts` takes the ids out before it looks. None of these files was touched here.
3. **A photo that lands while a sync runs.** The engine answers that it is busy, so the change that names the photo waits for the loop's next round, up to 5 minutes. Send now asks once more by itself; without it the wait stays. The loop is not this slice's to change.
4. `FIELD_MIN_APP_VERSION` rises with the first release, as the early check says.
5. The words "checks you in or out" of the selfie camera (`checkIn.whoSees`) could be split in two.

**Documents:** `phase4.md` §7.4 and §8.5, `06-api.md` §3.2.

### 24-12-2026, seat 13: the fix round (lane 871)
Built by the slice's builder on Opus 5.6 at high, in the cloud worktree `vs-field-2` (Postgres 54333; the full suite on 54336). All 13 findings of the review are mended. Neither `main` nor `feat/vs-field` came in. No migration.

**What was mended, and the test that failed on the code before it** (each new test was run on the old code, the app's files or the contract's and commands' of `e72429baa`, and failed there for the finding's own reason; `day-hands.test.tsx` is new and drives the real app)

| # | The mend | Its test |
|---|---|---|
| 1 | Whether the office has a claim is read, as each change is kept, from what the phone has of it: the office's record, the outbox (what is sent included) and the draft. So it is changed, never made again. The page drops what it began with once anything of the claim is kept. A photo that ends after an alert goes into the claim as it is by then. When the sending stops half-way the draft knows that the claim itself was kept | `day-hands.test.tsx`: "is changed, not made again, when the pull after its first sending was lost" (a); "keeps a spend whose photo was being kept as an alert opened a job" (b, and c by the same path); "is one claim when its sending stopped half-way" (d) |
| 2 | A command the office applied stays in the outbox as `sent` until a pull that began after it has ended, whatever the command. The pages read drafts, then the outbox, then the office's records, the order the work travels in, and keep the last reading until the next is whole | "stays on the page from the shutter to the office's own record, however long that takes": it looks at the page every millisecond. And the flaky test of `capture-screens.test.tsx`, whose waiting was not touched |
| 3 | A draft with nothing unsaved in it gives way to the outbox's or the office's claim, and is dropped when the claims are next read. **The two side by side:** a change of a claim carries the spends the person began from. After the pull and before the push the engine compares them with the office's; where the website changed the claim since, the change is not sent but waits in Changes to check, both claims with their totals and spends, and one is chosen. Its sending for approval waits behind it | "shows what the website added, and the next change keeps it"; "changed here with no signal and on the website, is a choice of the two side by side" (mine, theirs) |
| 4 | After each pull a change waiting for a choice takes the office's record as the phone has it now. A choice belongs to the value it was made over, and is asked afresh when that changes | `conflicts-screen.test.tsx`: "sets the choice beside what the phone knows of the office now, and asks afresh" |
| 5 | A check-in's `at` is the engine's office time. The phone's own stands beside it as `deviceAt`. The page tells its day and hours by the office's clock | "is made at the office's time on a phone whose clock is … hours off" (48 and 2 behind, 3 ahead); on Postgres, `attendance-expenses.test.ts`: "keeps the phone's own time beside the office's, in the audit row alone" |
| 6 | A job with no site is not offered, and is named with the reason; the first visit that has a site is the one chosen | "is not offered at a job with no site, which is named, and never becomes one at the office" |
| 7 | A check-out from a job names that job and its site, from the check-in itself | "out of a job the office took away is out of that job, not of the office" |
| 8 | A check-in the phone cannot keep as a command stays its draft, now with the place found, and goes at the next start or when the app comes back to the screen | "stays when the phone cannot keep the change, with its place, and goes when it can"; `check-in.test.ts`, whose old case said the opposite |
| 9 | The label of a claim has a line of its own, under the day and the amount | `capture-screens.test.tsx`: "gives the day of a claim a line that no long label shares"; sheet 4 |
| 10 | A day still to come is refused by the phone, with a sentence at the box, and by the office (`expense_day_to_come`), by India's day | "takes no day still to come, and says so"; `capture.test.ts`; on Postgres: "takes no spend of a day still to come, today in India being the last" |
| 11 | A second press finds the claim on its way | `capture.test.ts`: "goes once, however often it is pressed in one instant" |
| 12 | The list shows such a claim as the office has it, with the office's sum, and says that what is typed here is not in it. It opens on the two side by side: the spends the office lacks go into a new claim, or what was typed is taken off, after a question | "sent from the website while more is typed here, shows both, and … loses neither unseen" (both ways out) |
| 13 | One comment is left | |

**What changed outside the app, all small**
- `CheckInRequest` takes an optional `deviceAt`. It was `phoneAt` until the full suite showed that the audit trail takes any key with "phone" in it for a phone number and hid the time; the redaction is as it was. It is kept in the audit row's input alone: no column, no migration, and the review mark and the rights are as they were. An app that sends none is taken as before (tested).
- The check-in in the pull (`attendance_events`) has `siteId`, the id of the job's site and nothing about it. Without it a phone that has only the office's record cannot say which site a check-out is from. The collection is this slice's own and has not been released, so its code stays `ae1`.
- `expense_day_to_come` in the two claim commands, with its sentence on the website and in the app. Three test files that claimed spends of 02-03-2031, or of today in a month of a past century, now use a day that has come.

**For the lead**
1. **6: a check-in at a job with no site cannot be recorded without a change of the database.** The contract, the check `attendance_events_place_check` and the policy `attendance_events_insert` all ask for the site. That is not small, so the visit is left out and named. If the office should take a job's id with no place, it is a slice on the server.
2. **7: the office refuses the check-out of a person it has taken off the job.** `visitPlace()` and the same policy ask for an assignment. The app sends the true thing, and it comes back in Changes to check as "This site was not one of your visits". A job completed or put on hold, with the person still on it, is recorded. Taking a check-out on the strength of the person's own check-in there would be a change of rights; I did not make it.
3. **1, on the server:** `finance.expense.claim.create` still answers "applied" to a second `create` with other lines. No path of this app sends one any more. The route `POST /expenses` already refuses it (`expense_claim_lines_differ`, `apps/web/src/field-capture/routes.ts`); the command could do the same.
4. **3, on the server:** the comparison is made on the phone after its pull, so a change the website makes in the second or two before the push is still written over. Only the command can close that, by taking what the change began from.
5. A person who sent a claim for approval and then keeps the office's version sends that one: the sentence over the choice says so.

**Checks**

**The commits the checks ran on.** `d501ebef2`: the mends and their tests. `db0294c58`: after it, the app's two words moved, one test typed, and this report. `e85555a67`: the check-in's `deviceAt`. `17600abe8`, the last: `apps/web/tests/field-day.test.ts` alone changed since `e85555a67`.

| Check | Commit | Exit | Result |
|---|---|---|---|
| `capture-screens.test.tsx` by itself, ten times (`va-c1.log` to `va-c10.log`) | `d501ebef2` | 0, ten times | 24 passed each time |
| The field app's whole suite, three times (`va-f1.log` to `va-f3.log`) | `d501ebef2` | 0, three times | 679 passed each time |
| The same, twice more after the app's later changes | `e85555a67` | 0, 0 | 679 passed each time |
| `pnpm typecheck`, all workspaces | `db0294c58`, `e85555a67` | 0, 0 | web again at `17600abe8`: 0 |
| `pnpm lint`, the whole repository | `db0294c58` | 0 | `e85555a67` was committed while it ran, so the folders that changed were linted again there and at `17600abe8`: 0 each. None of these logs holds an out-of-memory line |
| `pnpm format:check`, `pnpm copy-lint` | `17600abe8` | 0, 0 | |
| Unit tests: contracts, domain | `d501ebef2` | 0, 0 | 383 and 4,423 passed |
| Unit tests: web | `d501ebef2`, `e85555a67` | 1, 0 | first 1 failed: `expense-words.test.tsx`, red since this slice put the phone's own two words among the office's states. They have a place of their own now (`expenses.unsent`); the test is as it was. Then 2,789 passed, 1 skipped |
| `check-doc-links.py` | `d501ebef2` | 1 | one line, not this slice's: `docs/runs/phase7/fu-label-files.md` names a branch in a way the check takes for a path, on `main` too |
| `attendance-expenses`, `expense-approval` (domain), `field-day`, `attendance-expenses` (web), on 54333 | `e85555a67` | 0, 0 | 61 and 39 passed |
| `field-day.test.ts`, five times, on 54333 | `17600abe8` | 0, five times | 23 passed each time |
| **The full security suite**, on 54336, empty | `db0294c58` | 1 | db 3,898 passed; domain 3,304 passed, **1 failed**; web 914 passed, 3 skipped. The failure was a fault of this round: the audit trail hid `phoneAt`. Mended as `deviceAt` |
| **The full security suite**, on 54336, empty again | `e85555a67` | 1 | db 3,898 passed; domain 3,305 passed; web 913 passed, **1 failed**, 3 skipped. The failure was the test's: it looked for "26.45" in the bare text, and a time read "13:23:26.456Z". The records are compared whole now; with a coordinate, the distance or the photo's id sent on purpose, the test fails |
| The web suite alone (`--filter=web`), on 54336, empty again | `992ca2ac7` | 0 | 914 passed, 3 skipped. db and domain were not run a third time: only that web test changed since `e85555a67`. `17600abe8` takes one unused import out of it |

I looked through the tests this slice added for the same shape, a short number sought in a bare text: there is no other.

**Not run:** the app on a phone or an emulator; any Playwright journey (no web page changed); `pnpm build` and `js-budget` (of `apps/web` only one sentence of `en.json` and two suites changed); `db:docs` (no migration); `EXPLAIN` again (one more column of a row already read).

**The sheets,** at commit `3c221c593` and out of the tree since, drawn as before, at 360 and 320 px and at 1, 1.3 and 2 times the text. I opened each: nothing is cut or off the screen, and nothing to press is under 44 px. One label was cut at 320 px and twice the text; it was mended and drawn again.
[two claims side by side](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-01-two-claims-sizes.png), [dark and higher contrast](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-02-looks.png), [the choice in Changes to check](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-03-to-check-sizes.png), [my claims](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-04-my-claims-sizes.png), [a job with no site](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-05-job-with-no-site-sizes.png), [a day still to come](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-06-day-to-come-sizes.png), [taking mine off](https://github.com/techaust/shakti_prime/blob/3c221c5937eb097f68598cab35de36919a3ce902/docs/14-reviews/2026-12-vs-field-2/fix-07-take-mine-off-sizes.png).

**Documents:** `phase4.md` §7.4 and §8.5, `06-api.md` §3.2.

### 24-12-2026, the lead: the fixes are accepted for their check

A round that ran each new test on the old code first. "For the lead", 1 to 4, go to `fix/fu-field-server`, which stands on this branch. The review begins now with another seat, since the first reviewer has two pieces under way.

### 24-12-2026, the lead: the check, and the last mends

Seventeen scenarios that fail on the old code and pass on the new, and one that the round itself brought: exactly why it is looked at twice. **N1 and N2 now, and what else the check lists as new:** a choice between two versions is part of the claim until the office has it; a later change of the same claim builds on the version chosen, and none is ever sent that the person did not choose. For N2 the phone asks what the office holds when the answer to a first sending was lost, before it changes anything on it. Each with the reviewer's scenario as the test. `report: vs-field-2 last mends`; seat 20 looks at these alone, and then it merges.

### 24-12-2026, seat 13: the last mends (lane 981)
Opus 5.6 at high, in the cloud worktree `vs-field-2`. N1 to N6 are mended. **Nothing outside `apps/field` and one line of `phase4.md` §7.4 changed, so no suite on Postgres was run.**

| # | The mend | Its test |
|---|---|---|
| N1 | A claim of two versions is neither changed nor sent before the choice. Its row in My claims says "Choose which one to keep" and opens Changes to check (`claims.ts` `waitingClaims()`, `handOverClaim()`, `sendClaim()`; `claim-list.tsx`). The phone shows the person's version until then, so whatever comes after stands on it. A spend being typed as the choice comes up stays open and stays typed, and goes on from the version chosen: after the office's, `buildOnTheirs()` adds it to that one. Where a spend of the version given up was changed too, the person is asked again | `day-hands.test.tsx`: "of two versions …" (the reviewer's three ways; the app locked, and closed); "whose second version comes as a spend is typed …". `claim-versions.test.ts` (new): "a claim that waits for a choice", with another change in the outbox already, and changed on the website between the choice and its sending |
| N2 | A waiting `create` whose claim the office has is compared too: with what it holds, and with the changes behind it (`engine.ts` `holdCrossedClaims()`). The one kept is then a change, never a second `create`. The same holds when only its sending for approval waits behind it: that would have sent a spend the person never saw | `claim-versions.test.ts`: "a claim whose first sending the office answered to nobody" |
| N3 | The office's claim is the person's own when it equals what they began from or any of the changes that wait | "a change of a claim whose answer was lost" |
| N4 | The spend is put back only when it was left out for being empty; else its photo goes | `day-hands.test.tsx`: "stays without a spend removed while its photo was still being kept" |
| N5 | `settle` looks for each row first | "an engine of before a lock" |
| N6 | A claim whose `create` was refused is made again and not changed; taking the refusal off clears what the draft noted | "a claim whose first sending was refused", changed before and after |

**One more, found by these tests:** a complete spend left open as the app was put away closed by itself for a moment's old reading, back to the claim. Nothing was lost. The page now goes by the draft until the phone has read again (`claimWork()`).

**Seen to fail on `d860ac2e3`:** 19 of the 23 new tests, each at what the office then holds or at the choice that is missing; that of N5 with the store's own error. For that run three names the tests import were given the old behaviour. Four pass there too, and are kept as guards: the office has the claim as it was sent; both changed it after a lost answer; the office's chosen, then a spend; changed again on the website before the sending.

**What the change does to the review's findings:** 1: `known` is still read from the phone, and only a refused `create` makes a claim new again. 2: the readings are in the same order; a claim that waits for a choice is read beside the outbox, in the store's one turn. 3: a draft with nothing unsaved still gives way, but not to a reading older than itself. 4: untouched. 11: the second press still finds the first; a claim that waits for a choice is not said to be sent. 12: a claim sent from the website shows both as before.

**Left, for the lead:** when the website sends the claim for approval while the choice still waits, "mine" can no longer be made: the office refuses it, and Changes to check says so. It was so before.

**Checks,** at `da87c9d30`; after it only this report

| Check | Exit | Result |
|---|---|---|
| `day-hands`, `capture-screens`, `conflicts-screen`, each by itself, five times | 0, all fifteen | 24, 24 and 7 passed each time |
| The field app's whole suite, three times | 0, three times | 702 passed each time |
| `pnpm typecheck`, all workspaces; `pnpm lint`, the whole repository | 0, 0 | no out-of-memory line in either log |
| `pnpm format:check`, `pnpm copy-lint` | 0, 0 | |
| `check-doc-links.py` | 1 | the one line of `fu-label-files.md`, as before |

**The sheet,** at commit `847a6664a` and out of the tree since, 320 and 360 px, at 1, 1.3 and 2 times the text; I opened both, and nothing is cut, off the screen or under 44 px: [the row of a claim of two versions](https://github.com/techaust/shakti_prime/blob/847a6664a7fd88c47b5c42a9fe5d443318f5ba76/docs/14-reviews/2026-12-vs-field-2/last-01-two-versions-sizes.png), [dark and higher contrast](https://github.com/techaust/shakti_prime/blob/847a6664a7fd88c47b5c42a9fe5d443318f5ba76/docs/14-reviews/2026-12-vs-field-2/last-02-looks.png). **Not run:** the app on a phone or an emulator.

## Review

### 24-12-2026, seat 10 (lane 851): the review of part two
Opus 5.6 at high, seat 10 (lane 851), in the cloud worktree `vs-field-2` (Postgres 54332). Read against `origin/feat/vs-field` (merge base `f99657b5d`) at `2c877ac7b`; after it only this file changed.

**Verdict: not ready to be prepared for the merge.** Findings 1 and 2 are high and block it: money a person typed is lost without a word, and a check-in the office has is shown as not made and is made twice. Finding 2 also fails the field app's own suite in half its runs. Findings 3 and 4 write over a value nobody saw; I would mend them in the same round, 3 with 1. The rest are follow-ups or small mends. The server's reads are sound.

**How it was tried.** My own tests with the real app, router, lock, sync and store, and the office in memory (`src/test/open-app.tsx`), as the check of part one did; and one suite of mine through the real pull and push on Postgres. All were untracked files and are gone; each scenario below says enough to write the test again. Not tried on a phone.

#### Findings

| # | Rank | Where | What is wrong |
|---|---|---|---|
| 1 | **High**, confirmed | `expenses-screen.tsx` (`work`, `onTaken`), `capture/claims.ts:99` and `handOverClaim`, `sendClaim` | A claim the office already has is sent again as a new one; the office answers "applied" and ignores its lines, so a spend or a receipt is lost |
| 2 | **High**, confirmed | `sync/engine.ts` (`settle`), `capture/check-in.ts` (`send`), `capture/records.ts:85-105` | A check-in, and a claim, leaves the page between two of its keepers; the person reads "You are not checked in yet today" and checks in twice |
| 3 | Medium, confirmed | `capture/claims.ts:99`, `handOverClaim({ left: false })` | A claim's draft with nothing unsaved in it hides the office's later claim, and the next change writes over it |
| 4 | Medium, confirmed | `sync/describe.ts:272`, `conflicts-screen.tsx`, `engine.resolve()` | Changes to check compares with the office's answer as it was at the push, not as the phone knows it now; "mine" writes over one nobody saw |
| 5 | Medium, confirmed | `check-in-screen.tsx:161`, `:100` | A check-in carries the phone's own clock, though the engine knows the office's |
| 6 | Medium, confirmed | `check-in-screen.tsx:150-159` | A visit to a job with no site is offered, chosen first, and recorded as a check-in at the office |
| 7 | Medium, confirmed | `check-in-screen.tsx:150-159` | Checking out of a job the office has since taken away is recorded as "out of the office" |
| 8 | Low, confirmed | `capture/check-in.ts:85` | When the phone cannot keep the change after the place is found, the check-in is thrown away: its comment says the screen still holds the photo, and it does not |
| 9 | Low, confirmed | `capture/claim-list.tsx:151-160` | At 320 px, normal text and two companies, the day of a claim breaks inside the year ("19-12-20", "26") beside "Approved by the manager" |
| 10 | Low, confirmed | `capture/records.ts`, the spend's day | A day to come is taken, by the phone and by the office (01-12-2099 was applied); a slip in the year reaches the approver |
| 11 | Low, confirmed | `capture/claims.ts` (`sendClaim`) | Two presses of Send for approval in one instant leave two creates and two submits; the second submit is a conflict and comes back in To check. The office's claim is right |
| 12 | Low, confirmed | `capture/claims.ts` | A claim half typed here and sent from the website meanwhile stays "On this phone only", can be sent, and only then goes to To check |
| 13 | Low, by reading | `capture/claim-list.tsx:42-43` | Two comments over `isOpen` say the same |

**1. A spend or a receipt lost.** The page learns that the office knows a claim (`known`) from its draft; `handOverClaim` takes the draft away, and what is left on the page, `begun` or the `work` the camera closed over, still says `known: false`. The next change makes a draft from it, and the phone sends `create`. `createExpenseClaim` answers a second `create` of the same id with the claim as it stands (`packages/domain/src/commands/finance/expenses.ts:204-205`); on Postgres the second one was "applied" with ₹640.00 and one line, whatever it held. Four ways, each run:

| Way | What the person did | What the office has |
|---|---|---|
| a | A claim of ₹640 handed over; the push arrives, the pull after it is lost. The open page is empty. They type Lunch, ₹180, with its receipt, and send | ₹640 only |
| b | A second spend begun with its photo; an alert opens another job while the photo is being kept. They come back, finish it: the phone shows ₹640 and ₹180, together ₹820, and they send | ₹640 only, submitted; nothing in To check |
| c | The same with one spend: the photo is on its way as an alert opens a job | The spend, with no receipt |
| d | Send for approval fails half-way (the phone is full: the create is kept, the submit is not). They add Tea, ₹90, and send | ₹640 only, submitted |

The claim is then waiting for approval, so the person cannot put it right. **Mend:** `known` must not live in the draft alone. Take it from what the phone has of the claim (the office's record, a command in the outbox) and, for the time between, from a note kept when its `create` is enqueued, which outlives the draft; drop `begun` once the claim was handed over; `onTaken` must start from the claim as it now is, not from the `work` it closed over. Beside it, the server should refuse or apply a second `create` whose lines differ, not answer "applied"; that command is outside this slice, so it is a follow-up. Tests for a, b and d.

**2. A check-in that vanishes.** A check-in is held by its draft, then by the outbox, then by the office's record, and there is a gap at each change of hands.
- *The outbox to the office's record:* `settle` destroys the applied command, and the record comes only with the next pull. While that pull runs, and for as long as it fails, the page says "You are not checked in yet today" with the button to check in. Run: push answered, pull lost, the person presses again: two `office_in` at the office. On a weak signal this is an ordinary morning. A claim leaves My claims in the same way.
- *The draft to the outbox:* `send` takes the draft away at once, while the page reads the outbox again in its own time, so the page goes from "You are checked in" back to "You are not checked in yet today" and forward again.

The second is what fails `capture-screens.test.tsx`, "says how far the office is, and the shutter checks the person in", at the line for "At the office since 10:00": **5 of 10 runs by itself failed**, and it failed in my one run of the whole suite. The report's 659 passes were the other half. **Mend:** keep what was applied until a pull brings its record (leave the row marked as sent, or write the record from what was sent), and take the draft away only once the page can read the command. Not a longer wait in the test.

**3. The website's change written over.** The app goes to the background with a claim open: `handOverClaim({ left: false })` sends it and keeps the draft. Android closes the app. On the website the person adds a spend of ₹500. The phone still shows ₹640, since `claimWork` takes any draft before the office's record; they add Tea and the ₹500 is gone. On Postgres the update left Diesel and Tea only. Sent from the website instead, the list shows ₹640 with 1 spend beside "To be paid back" ₹1,140, and the draft never goes. **Mend:** a draft that holds nothing unsaved (`claimUnsaved` false) gives way to the outbox's or the office's claim; and drop it when the claims are next read.

**4. A choice against an old answer.** The village was changed by both; the choice shows Kishangarh and the office's Rupangarh. The office then changes it to Sursura, and the pull brings it. The page still shows Rupangarh; "mine" is dated now and writes over Sursura, which nobody was shown. **Mend:** show the office's side from the store's record where the phone has one, and ask afresh when it changes while the page is open, as the page already does for an answer sent again.

**5. A wrong clock.** The place's age is measured by `engine.officeTime`, and every edit is dated by it; the check-in's `at` is `capture.now()`. Two hours behind: recorded two hours early, unmarked. Two days behind: it leaves the page once sent and can be made again. More than 5 minutes ahead the office only marks it for review (`attendance.ts:284`, read, not run). The old screen did the same. **Mend:** the engine's time for `at` and for the day the page shows.

**6 and 7. A check-in at a job recorded at the office.** `shoot` falls back to `office_in` or `office_out` when it has no site.
- 6: `projects.site_id` may be null. A visit today to such a job stood first and chosen as "Bhanwar Lal, Kishangarh, Survey at 11:53"; what was sent was `office_in` with no project, and the page said "At the office since 11:53". The screen before this slice left such visits out. **Mend:** leave them out, as Other jobs does, or say that the job has no site yet.
- 7: in at a job, the job is taken away, Check out: `office_out`, listed as "Out at the office". **Mend:** check out with the job and site of the check-in itself.

**8.** With the store full after the place was found, the notice shows and nothing is kept: no draft, no command. **Mend:** keep the draft; `sendLeftCheckIns` already sends it later. The comment and the early check's assumption on this are of the old screen.

#### The cameras, questions and sheets, by the ways they can be left
Eight things (the question of check out; the camera for in, out, and in again; More for a spend; remove a spend; take a receipt off; the receipt's camera) by fifteen ways, 120 runs. In each, the button of what was open was pressed where the person then stood, and again once back.

| Ways | What happened |
|---|---|
| An alert of another job; three alerts, B, A, B; two at once; the phone's Back; the bar to Today and to another place; the app locked and opened; an alert while locked; signed out from elsewhere; an alert under the code page | All 80 closed, and stayed closed on the way back; nothing written |
| The screen off and on; the code asked and then given | All 16 stayed open and wrote to their own job, claim or spend |
| The office takes job A away; takes it away and gives it back; puts it on hold | The two cameras for coming in at A close, as mended. The question of check out, and the five of claims that hang on no job of today, stay and write to their own. **The camera for out of A writes `office_out`** when A is taken away: finding 7 |

Nothing went to another job, claim or spend. Beside them, and sound: a selfie still being kept when an alert opens another job, or when the app locks, gives one check-in, at its own job, with its time and place; the camera open for a job taken away closes; a claim gone, or sent from the website, goes back to the list when nothing of it is typed.

**Two people on one phone.** The first checks in and types a claim with no signal, and signs out; the second signs in and opens every page: nothing of the first is seen, their own check-in goes to their own office's list. The first comes back: the one check-in goes once, with its own time, and the claim is there as typed.

#### Who gets what, on Postgres
A suite of mine through the real routes, 14 of 14: each of the 11 staff roles, beside a colleague of the same role in another company and a person of their own company, each with jobs, visits, a survey, check-ins and claims.
- Every role syncs, and gets its own check-ins and claims and nobody else's.
- No role gets a job, site, visit, survey, customer's name, amount or turned-down reason of another company; nor does a person who holds two roles in two companies and asks for one of them, the other or both.
- A role that reads no projects gets no job, step, site or survey.
- No answer holds a key of cost or price.

`customer_sites` relies on the planner to look at `projects.read` first; the report's `EXPLAIN` shows it does, and the suite would fail with a 500 if it did not.

#### The pictures
The eight screens in 16 states, at 360 by 780 and 320 by 568, at 1, 1.3 and 2 times the text, in light, dark and higher contrast of both: 384 pictures drawn in Chromium from the app's own trees and styles. I measured the 96 layouts, looked at about 40 pictures, and set Checked in and My claims beside the drawing on the builder's sheets of `0eafce329`.

**"Take my photo and check in" stands on one line at 320 px, so it stays:**

| | 1 time | 1.3 times | 2 times |
|---|---|---|---|
| 320 px | one line, 44 px high | two lines, 73 px | two lines, 104 px |
| 360 px | one line, 44 px | one line, 45 px | two lines, 104 px |

No text is cut or off the edge, nothing to press is under 44 px, and at twice the text each main button stands under the title. The one fault is finding 9; the report's "no broken word" came from claims with one company. The example day in the spend's help also breaks at 320 px and 1.3 times, which reads well enough. The differences from the drawing are those the report lists.

#### Checks

| Check | Exit | Result |
|---|---|---|
| The field app's whole suite, once | **1** | 658 passed, 1 failed (finding 2) |
| That test by itself, ten times | | 5 passed, 5 failed |
| `field-day`, `sync`, `field-jobs`, `phase4-sweep` on 54332, migrated and seeded by the run | 0 | 60 passed |
| My suite on Postgres | 0 | 14 passed |

- **`warranty.test.ts`: I agree that it is chance, by reading.** Line 572 refuses `/12000/` in rows that hold random ids, and the report's id ends in `812000`. The slice touches nothing of it. It is a follow-up of its own.
- **Documents:** `phase4.md` §7.4 and §8.5, `06-api.md` §3.2, `07-security.md` and `09-testing.md` match the code. `phase4.md`'s "a check-in is kept from the photo on" is true but for finding 8.
- **Known and as the report says:** a change that names a photo waits for the loop's next round, up to 5 minutes, with the app open. It holds for every check-in and receipt, so it makes the gaps of findings 1 and 2 longer in the day. Worth its own slice soon.

**Not run or not checked:** any journey (no sign-in in this session). This slice changes no web page and adds no Playwright spec; its journeys are `day-journeys.test.tsx`, which ran in the suite. Nor the full security suite, lint and typecheck (the report has them); the app on a phone or emulator, with TalkBack, the real camera and SQLite; the field app's native build; `EXPLAIN` again.

#### Scores
I agree with the report's count but for the points where a finding stands: 5 (its states and words), 8 (its journeys) and 10 (the critique). Points 6 and 7 have none, as before.

| Screen | 1 | 2 | 3 | 4 | 5 | 8 | 9 | 10 | Why it differs from the report |
|---|---|---|---|---|---|---|---|---|---|
| Check in | 10 | 9 | 10 | 10 | 8 | 7 | 8 | 7 | findings 2, 5 and 6; its test is red half the time |
| Checked in | 10 | 10 | 10 | 10 | 8 | 7 | 8 | 7 | findings 2 and 7: it says "not checked in" to one who is |
| The selfie | 9 | 9 | 10 | 10 | 10 | 8 | 8 | 8 | finding 8 |
| My claims | 10 | 10 | 10 | 10 | 8 | 8 | 9 | 8 | findings 2, 9 and 12: a sent claim leaves the list |
| One claim | 10 | 10 | 10 | 10 | 10 | 7 | 9 | 7 | findings 1 and 3 |
| A spend | 10 | 9 | 10 | 10 | 9 | 7 | 9 | 7 | findings 1 and 10 |
| Kept on this phone | 10 | 10 | 10 | 10 | 10 | 9 | 8 | 9 | the same |
| Changes to check | 10 | 10 | 10 | 10 | 8 | 8 | 9 | 8 | finding 4 |

**Before the merge:** 1 and 2, each with a test that fails first, and the whole field suite green several times over; 3 and 4 in the same round. 5 to 9 are small and near the same lines. 10 to 13 can follow. Then a re-check of the fixes only.

### 24-12-2026, seat 20 (lane 970): the check of the fixes
Opus 5.6 at high, seat 20 (lane 970), in the cloud worktree `vs-field-2` (Postgres 54332, new). The diff `2c877ac7b..d860ac2e3`, read whole; after it only this file changed. Another reviewer than the one of the first review, whose descriptions were the recipe.

**Verdict: not yet to the prep. One thing blocks it, N1, and it is new:** the choice between two versions of a claim, which this round built, is not kept when the claim was touched from My claims before the choice was made. The person chooses theirs, and the office gets the other, sent for approval, without a word. The mend is small. Findings 1, 2 and 4 to 13 are mended. Finding 3 is mended as it was described, and one way into it is still open (N2), in the same function as N3. I would mend N1 to N3 together; the rest can follow.

**How it was tried.** I wrote the review's scenarios again, 17 tests with the real app, router, lock, sync and store, and ran the same file on a copy of `2c877ac7b` first. All 17 fail there, each for its finding's own reason, and all 17 pass now. (Two of them had mistakes of mine at first. Two passed on the old code until I made them as the review had: 1d with the app never put away in between, and 3 with the app really killed, so that the store holds what it held at that moment. Those were run again on both.) Then 12 more tests of what the fixes brought, and 14 on Postgres through the real pull and push. All were untracked and are gone.

#### Findings 1 to 13

| # | State | How it was tried |
|---|---|---|
| 1 | **Mended,** all four ways | Run. a: the pulls lost after the hand-over, then Lunch. b and c: the photo on its way as an alert opens a job, with two spends and with one. d: the phone full between the two commands, and the office has the first before Tea is added. Each time one claim, every spend with its receipt, submitted. On Postgres: `create`, then `update` and `submit`, as the phone sends them now: ₹820.00, both spends |
| 2 | **Mended,** both gaps | Run. The pulls lost after the push, and the app killed and opened again: still checked in, no second check-in offered, one at the office. The page looked at without pause from the shutter to the office's record, ten check-ins: "not checked in yet" never (73 times on the old code). A claim stays in My claims, once |
| 3 | **Mended at both ends; N2 is left** | Run. The app killed with a claim open, a spend added on the website, then Tea: all three stay. Sent from the website: the list has the office's sum, and the draft goes |
| 4 | **Mended** | Run, choosing mine and choosing theirs, with a second change by the office while the page is open: the new value shows, the choice is asked afresh, and nothing is sent before it is made |
| 5 | **Mended** | Run, 2 and 48 hours behind and ahead: the office's time to the minute, the page and its hour right, and still checked in once sent. On Postgres the phone's own time is in the audit row alone, and never in the pull |
| 6 | **Mended** | Run. The visit is named with the reason, not offered and not chosen |
| 7 | **Mended** | Run: `site_out` with that job and its site |
| 8 | **Mended** | The builder's two tests, in my run of the suite, and by reading |
| 9 | **Mended** | Its test, in the twenty runs below, and by reading; not drawn again |
| 10 | **Mended** | Run on Postgres: tomorrow and 01-12-2099 are refused in both commands, today in India is taken |
| 11 | **Mended** | Its test, and by reading: the second press finds the submit in the outbox |
| 12 | **Mended** | Its tests, and by reading. A spend changed here under the same id counts as one the office has: "Put mine in a new claim" leaves the change behind. The page shows both amounts, so it is not unseen |
| 13 | **Mended** | Read |

**`capture-screens.test.tsx` by itself: 20 of 20 runs passed,** 24 tests each.

#### What is new

| # | Rank | Where | What goes wrong |
|---|---|---|---|
| N1 | **High**, run | `sync/engine.ts:1195` (`resolve`), `:722` (`holdCrossedClaims`); `capture/claims.ts:86`, `:201`, `:306` | A choice of "mine" on a claim is written over by a later change of the same claim, and is lost without a word |
| N2 | Medium, run | `sync/engine.ts:735` | The rest of finding 3: when the answer to a claim's first sending was lost, the next change still writes over what the website added |
| N3 | Medium, run | `sync/engine.ts:745` | The person's own change is taken for the website's, and they are asked to choose between two versions they made themselves |
| N4 | Low, run | `screens/expenses-screen.tsx:294-298` | A spend that was removed comes back when its photo ends after the removal |
| N5 | Low, run | `sync/engine.ts:827` | An engine from before a lock, whose answer comes late, now throws |
| N6 | Low, run; older than this round | `capture/claims.ts:246` | A claim whose first sending was refused can never be sent, however it is put right |

**N1.** While a claim waits in Changes to check, its commands are not among those My claims reads (`unseenCommands` leaves a conflict out), so the page shows the office's version, open to change and to send, and says nothing of the choice. Whatever is done there goes behind the change that waits. "Mine" then sends the person's version first and the later one straight after it, which was made from the office's. Three ways, each run, each beginning with ₹640 at the office, Tea ₹90 added here with no signal and Toll ₹500 added on the website:

| Before choosing "mine", the person | The office then has |
|---|---|
| opens the claim in My claims and presses Send for approval, adding nothing | Diesel and Toll, **submitted**; Tea is gone |
| adds Parking ₹30 there | Diesel, Toll and Parking; Tea is gone |
| the same, and the website adds Rope: two choices of one claim, "mine" in both | Diesel, Toll and Parking; Tea is gone |

Nothing is left in To check. The sentence over the choice says "the one you keep is sent", and in the first case the claim is waiting for approval, so the person cannot put it right. This is the harm of finding 1, by a narrower door. **Mend:** a claim that waits for a choice is not changed or sent from My claims: its row says so and opens Changes to check, and `handOverClaim` and `sendClaim` keep nothing for it meanwhile. A test for the first and the second way.

**N2.** The office took the first `create`, and its answer was lost. The website adds Toll; Tea is added here. The outbox holds `create`, then `update`. `holdCrossedClaims` leaves the claim alone, since a `create` carries nothing it began from, and Toll is gone: Diesel and Tea are left. **Mend:** when the office already has the claim of a waiting `create`, compare the office's with what that `create` holds.

**N3.** The answer to a change (Tea) was lost, and Parking is added. The office has Diesel and Tea, by the person's own hand. That is neither what the change began from nor the last one, so the claim stops in To check with "This claim was also changed on the website", which nobody did, and its sending for approval waits behind. The code before this round sent all three. Nothing is lost unless they choose the office's. **Mend:** the office's claim is the person's own when it equals any of the waiting changes, not only the last. N2 and N3 are one change of a few lines in one loop.

**N4.** An alert opens a job while Tea's photo is being kept; the person comes back and removes Tea before the photo ends; Tea is in the claim again, with its receipt. The time is short on a real phone. The old code did not do this. **Mend:** put the spend back only when it was left out because it was empty (`untouched(spend)`).

**N5.** `settle` marks a row as sent where it used to remove it, and the store refuses a change of a row that another engine has already removed. The loop catches it, the other engine has done the work, and nothing was lost or sent twice. **Mend:** look for the row before marking it; it can wait.

**N6.** The claim is open as its first sending is refused (I used a receipt used twice). The person changes it, and takes the refusal off. The draft still says that the office knows the claim, so an `update` goes, and comes back as "no longer on your list". It is the same on the old code. Now that `save` reads the truth from the phone, `claim.known ||` can go, or be cleared when a `create` is refused. A follow-up.

**Read or tried and sound**
- **What stays on the phone.** A row marked as sent leaves with the first pull that began after it, at a sign-out, and when another person's sync comes. Run: a check-in at the office whose record the phone had not seen, then a second person on the phone, who sees nothing of it and has no count of it; the first comes back and has it once. A pull that fails half-way leaves the row, by reading.
- **Twice on the page:** no. A check-in and a claim are each listed by their id, whichever of the three places hold them; an answer given twice is `replayed` and settles in the same way.
- **An app updated over an older store:** rows without what the change began from are sent as before, a check-in draft without the phone's own time goes without it, and there is no change of the store's tables. By reading.
- **A receipt's row after a sign-out:** `idsInCommands` (`draft-people.ts:42`) does not look at what a change began from. I tried to make a false question of it and could not: once the record has come, the change begins from the office's own ids.
- **A clock put right with no signal** is still corrected by the old difference until the next sync, so a check-in then is wrong by as much. Every edit has done this from the start, the office marks one that is ahead for review, and `deviceAt` holds the truth. By reading; no change asked.

**The server's side, on Postgres.** Each of the 11 staff roles, through the real push: a second `create` of one id with one more spend is "applied" and changes nothing, as the first review said; the same id from a colleague of the same role is a conflict with no record in the answer, for `create` and for `update`; the same id for a company the person is not in is forbidden. The claim stayed as it was, and no answer held anything of another person's.

**Is the slice safe without the four points "For the lead" until `fix/fu-field-server`?** Yes, for all four.
1. A job with no site: the visit is named with the reason, and nothing false is recorded.
2. A check-out of a job the person was taken off: refused, and it says why in To check. The page then still says that they are in at the job. Run: Check in again at the office and check out from there works, so nobody is stuck; the day has no check-out from the job itself.
3. A second `create` with other lines: in no run did a claim lose a spend by it.
4. The second or two between the pull and the push: open, and short.

#### Checks

| Check | Exit | Result |
|---|---|---|
| The field app's whole suite, once | 0 | 679 passed |
| Its typecheck; `eslint --max-warnings 0 apps/field` | 0, 0 | |
| `attendance-expenses`, `expense-approval` (domain) on 54332 | 0 | 61 passed |
| `field-day`, `attendance-expenses`, `sync` (web) on 54332 | 0 | 54 passed |
| My 14 on Postgres | 0 | 14 passed |

**Documents:** the changed lines of `phase4.md` §7.4 and §8.5 and of `06-api.md` §3.2 were read as a diff only, not against each line of the code.

**Not run or not checked:** the app on a phone or an emulator, with the real camera and SQLite; any picture (the builder's sheets were not opened, and finding 9 was not drawn); any browser or journey; the full security suite, and the lint and typecheck of `packages/domain`, `packages/contracts` and `apps/web` (the report has them); `EXPLAIN` for the one more column.

**Before the prep:** N1, with N2 and N3 beside it, each with a test that fails first. Then a look at those lines only.

### 24-12-2026, seat 18 (lane 1036): the last look
Opus 5.6 at high, seat 18, in the cloud worktree `vs-field-2`. The diff `ac94d4ca4..49597bedd` alone, read whole; another reviewer than those of the first review and of the check. Only this file changed.

**Verdict: to the prep. Nothing blocks it.** N1, the one that blocked, is settled: a choice of "mine" was not lost in any order I tried. N2 to N5 are settled, N2 but for one narrow gap. N6 is settled as it was described, and open in the way a person will mostly meet it; that part is older than this slice's fixes, and is a follow-up.

| # | State | How |
|---|---|---|
| N1 | **Settled** | Run, and read |
| N2 | **Settled;** a narrow gap is left (L2) | Run, and read |
| N3 | **Settled** | Run, and read |
| N4 | **Settled.** An empty spend cannot be removed while its photo is kept: Cancel and Back wait for it | Run the builder's test with and without the mend; the rest read |
| N5 | **Settled.** The pull that takes sent rows away twice does not throw either | Run |
| N6 | **In part** (L1) | Run |

#### How it was tried
All trials were outside the repository, on a copy of the app at `49597bedd` and one at `d860ac2e3`.

- **The whole app,** real router, lock, sync and store: 19 trials. On the old code 13 fail; on the new one 18 pass, and the one that fails is L1. For N1: send, or add Parking, before "mine"; the same with Rope added on the website; chosen first, mine and theirs, then Parking, then sent, with the app closed after each step and without; the answer to the chosen one lost, with Rope and without; sent for approval here before the choice came up, closed, and the answer lost; sent from the website while the choice waits; a spend being typed as it comes up. For N2: the answer to the first sending lost, both sides add, mine and theirs, closed between and not. For N3: Tea's answer lost, Parking, sent: nothing asked, all three there.
- **Orders nobody wrote down:** 16 random steps each (add, leave, send, a change or a sending on the website, a lost answer, a lost pull, the app closed, a choice), through the app's own functions, then checked for a spend lost, given up and back, written over unasked, or sent unseen. 2,000 runs, one step after another: 9 end badly, all L3. 700 with steps during a sync: 5 are L3, and one has a website's spend written over, which fits L2 (not traced step by step). The same on the old code: 21 of 300, with N1 and N2 among them.
- **Each mend taken out,** 14 times, against `claim-versions`, `day-hands` and `conflicts-screen`: 12 fail at the test meant for them. Two do not (L4).

#### What is left, none of it blocking

| # | Rank | Where | What goes wrong |
|---|---|---|---|
| L1 | Medium, run; the same on `d860ac2e3` | `capture/claims.ts` `handOverClaim()`, `sendClaim()`, `takeOffClaim()` | A claim whose first sending is refused can be put right only while its page was never left. After Back, or Send for approval, or going to To check, the draft is gone and My claims does not list the claim ("No claims yet"). To check has only its day and total, "This change was not accepted" and Take it off the list; that press loses its spends and receipts. After Send for approval a second refusal follows, for the sending. The office refuses so when, for one, the person was taken off the job of a spend. The builder's test "changed after the refusal is taken off" passes because it never leaves the page, which the app always does. **Mend:** keep a refused `create` as the claim's draft, by its input, until it is put right or taken off |
| L2 | Low, run | `sync/engine.ts` `holdCrossedClaims()`, `push()` | The rest of N2. The comparison is made once, before the push. Where only the repeated `create` waits, it goes; a spend kept during that round trip goes in the next round of the same push, over what the website added. Point 4 "For the lead" of the check, seen from the phone. **Mend:** the server's check in `fix/fu-field-server`, or end the push after a repeated `create` |
| L3 | Low, run; the same on `d860ac2e3` | `sync/engine.ts` `resolve()` | Sent for approval, then the choice, then "theirs": the sending waits alone. A spend added on the website before it goes is sent for approval too, and the person did not see it |
| L4 | Low, run | `capture/claims.ts` `claimWork()` (`later`), `save()` (`from: last…`) | No test fails without either of these two lines, `capture-screens` and `day-journeys` among those I ran. By reading, the first is right and needed: without it an open spend closes for a moment |
| L5 | Low, run | `screens/expenses-screen.tsx` | A complete spend typed while the choice waited says "On this phone only" after it, until the claim is opened and left or sent. Nothing is lost |

**Read and sound:** a waiting `create` that becomes an `update` holds what the server's `UpdateExpenseClaimInput` takes, the same three fields; both versions show their total and spends before the choice; the two new sentences are plain, and the row still leads to the choice; the line of `phase4.md` §7.4 says what the code does.

#### Checks

| Check | Exit | Result |
|---|---|---|
| The field app's whole suite, at `49597bedd` | 0 | 702 passed |
| Its typecheck; `eslint --max-warnings 0 apps/field`; `prettier --check apps/field`; `pnpm copy-lint` | 0, 0, 0, 0 | |
| The suite and the typecheck again on `d9a777a52`, which has `main` in it (`edde6ffa2`), after `pnpm install --frozen-lockfile` | 0, 0 | 702 passed |

**The builder's two sheets,** opened at `847a6664a`: nothing cut, overlapping or out of line at 320 and 360 px, in light, dark and higher contrast.

**Not run or not checked:** the app on a phone or an emulator, with the real camera and the phone's own store; the native build; anything on Postgres, since these mends touch nothing of the server; the whole repository's lint and typecheck; any journey. The slice changes no journey, and the web's three of the field app (`field-jobs`, `field-notices`, `field-phones`) open no claim: I searched them for it and did not run them. The builder's count of new tests that fail on the old code was not repeated; the mends taken out one by one stand in its place.
