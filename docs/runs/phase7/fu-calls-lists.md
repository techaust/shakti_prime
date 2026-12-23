# A call saved on the right lead, and lists that say what happened

| | |
|---|---|
| Branch | `fix/fu-calls-lists` on GitHub. Taken in by merge commits (lane 695): `fix/fu-money-confirm` at `16adcd644` (merge `ffe612220`), then `fix/fu-calling-lead` at `031bb6856` (merge `2f615ca85`) |
| Tier | B: the call log, the import worker and its undo |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built to the early check by seat 15 (lane 695), Opus 5.6 at high |
| State | building, to the early check |
| Next step | points 3 to 7, then the early check |

## Brief
**Paths:** `components/`, `screens/` and `workers/` are under `apps/web/src/`; `commands/`, `queries/`, `imports/`, `ai/` are under `packages/domain/src/`; `schema/` is `packages/db/src/schema/`.

**Points 1 and 2 are built by `fix/fu-calling-lead`, not here.**

**Calling** (lines of `fix/fu-sales-assistants` at `24857d1c8`). `proposal-questions.txt` gives points 1 and 2 to `vs-leads`. That brief does not hold them, and an outcome saved on the wrong customer cannot be taken back, so they are here (the lead confirms it).
1. **Calling saves nothing on the lead being left.** `components/calling/calling-screen.tsx` has the fault mended on Converting: `open()` (`:228`) takes any answer that comes, and the keys (`:320`), Dial (`:252`) and the outcomes (`:303`) stay live for the old lead while the next one loads. A key pressed in that time saves the outcome on the customer just left.
   - Use Converting's `useCallLogging(lead, leaving, onSaved)` (`components/converting/use-call-logging.ts`) instead of a second copy. Only the last lead asked for opens; a load that fails gives the keys back.
   - The call bar is built afresh after each save (`key={saves}`, `:428`), which drops the calls of other leads. Pass it `saved` and `leaving`, as Converting does.
2. **The assistant's A and R wait too.** `screens/copilot/copilot-panel.tsx:249` approves or rejects the first suggestion of the open lead while another loads, on Calling and on Converting. While a lead is on its way neither key does anything and the buttons are off.

**Imports** (lines of `fix/fu-imports-truth` at `521cb3156`)

3. **An items file can be sent again after its undo.** The undo takes the new items out of sale, and the next check refuses each code: "This item is no longer sold … Use a new item code" (`imports/items.ts:234`). Do as vendors do (`archivedByRollback`, `imports/vendors.ts`): an item that an import's undo took out of sale is brought back; one a person took out is still refused. No command brings an item back today, so a new one is needed, for the import's use only (the lead confirms it).
4. **A record kept because it is in use is not counted as taken back.** After an undo every added row reads "Added, then taken back" (bucket `undone`, `queries/imports/import-queries.ts:89` to `:135`), also a lead with a quote or an item in a kit, which stayed. The undo marks each row it kept, for every kind of list; the count and the row say "Kept, because it is in use". It needs a column, so a migration.
5. **A name in Hindi script is compared too.** `matchKey()` (`imports/leads.ts:177`) and the stored `name_key` and `village_key` (`schema/contacts.ts:32`, `schema/accounts.ts:152`) keep only a to z and 0 to 9, so a Devanagari name leaves nothing and gives no warning of a twin. Keep the letters, vowel signs and digits of any script, the same in the code and in the database, in one Unicode form. A test compares both sides on one list of names. The columns are generated, so the migration writes the tables again: give the time at volume. fu-imports-truth's vendors use `matchKey()` as well.
6. **The warning of a twin is as fresh as the adding.** Two people check a file with the same new name; the first adds, and the second adds the twin with no word. When adding starts, look the names up again; if new ones are found, go back to the check with them shown (the lead confirms it).
7. **An index on `serials.vendor_id`** (`schema/stock.ts:145` has none): the undo of a vendors file asks it for each vendor. Only if its plan at volume needs it.

**Small ones of the office**

8. **An answered chat leaves the list past the fiftieth.** The list is read again at most 50 deep (`screens/messaging/waiting.ts:14`), and `refreshed()` (`:41`) keeps every older row on screen, so an answered chat further down stays until the page is loaded again. Take the open chat's row off when its thread is answered here, and read the rest in pages.
9. **The item picker says one thing.** `components/catalogue/item-picker.tsx:82` and `:85` show an error and "none found" from the search before it together. An error hides the old result. `vs-sales` leaves this file as it is.
10. **A build packs no `.env`.** 206 of 214 trace files of a build list the repository's `.env`, because `packages/db/src/env.ts` names its path. Leave it out through `outputFileTracingExcludes` in `apps/web/next.config.ts`, with a check that reads the trace files of a build made with one present. A hosted build has none today, so nothing is packed now.

**Early check:** points 3 to 7 with their migrations and tests. Then `report: fu-calls-lists early check`, and stop.

### Tests, each seen to fail on the old code first
- Calling: two loads answered in the wrong order, a key pressed during a slow load, an outcome waiting for its detail, a load that fails, a call on lead A kept while B's log is saved. The same for A and R on both screens.
- Imports: an items file undone and sent again, whole and with one item a person took out of sale; the counts of every kind with records in use; names in both scripts, with accents and joined letters; two people adding the same new name.
- 60 waiting chats with the fifty-fifth answered; an item search that fails after one that found nothing.
- Journeys `calling`, `converting`, `copilot`, `imports`, `messages`. The time of the migration and `EXPLAIN (ANALYZE)` of the look-ups by name at volume.

### Files owned
`components/calling/calling-screen.tsx`, `components/converting/use-call-logging.ts` (it may move), `converting-screen.tsx` and `lead-workspace.tsx` for the keys only, `screens/copilot/copilot-panel.tsx`; `packages/domain/src/imports/`, `commands/imports/`, `queries/imports/`, `commands/catalogue/items.ts`; the imports' contracts and screens for points 3 to 6; `schema/contacts.ts`, `accounts.ts`, `stock.ts` and `import-*` for these columns; `screens/messaging/waiting.ts`, `messages-screen.tsx`; `item-picker.tsx`; `next.config.ts` for point 10; their tests, help pages and document lines.

### Do not touch
`call-bar.tsx` beyond its two props; which company a list is read for (fu-customers-across); hours, consent and do-not-disturb (fu-messaging-controls); the look of Calling, Messages and Imports (`vs-leads`, `vs-stock`); price and vendor rates; joining customers (fu-joined-customers); a prompt or an agent's settings.

### Review checklist
- No key, press or late answer writes on a lead that is not the one shown.
- An import never brings back what a person took out of sale.
- The three numbers after an undo (taken back, kept, changed) add up to the rows added, for every kind.
- The key in the code and in the database is the same for every name tried, and names in Roman letters compare as before.
- Point 10 leaves the fonts, the guides and Chromium in the build.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report

## Review
