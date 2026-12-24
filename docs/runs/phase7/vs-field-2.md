# The field app: the person's own day (vs-field-2)

| | |
|---|---|
| Branch | `feat/vs-field-2` on GitHub, from `main` once `vs-field` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it sends a person's own check-ins and colleagues' names to the phone |
| Usage | the outline by the lead on the PC and the brief by seat 6, both Opus 5.6 at high, 23-12-2026; taken out of [`vs-field.md`](vs-field.md) by seat 13, Opus 5.6 at high, 23-12-2026 |
| State | brief drafted; waits for `vs-field` |
| Next step | the lead opens it once `vs-field` is on `main` |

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

## Review
