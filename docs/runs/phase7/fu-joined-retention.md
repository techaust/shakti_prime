# The 24-month clean-up reaches joined customers

| | |
|---|---|
| Branch | `fix/fu-joined-retention` on GitHub, from `main`; the build takes `main` again once both slices it needs are there |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A: it erases personal data, by a nightly job ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026; brief drafted by seat 14 (lane 737), Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead settles the choices marked below and asks the owner the one in point 6; the build waits for `fix/fu-joined-customers` and `fix/fu-erase-own` on `main` |

## Brief
**The owner, 23-12-2026:** customers joined into another take part in the 24-month clean-up of old data.

**What this brief rests on.** Everything below was read, not run: no test, query or measurement was made for it. A figure is quoted from the report it names. Read at:
- `main` `809114a64`, for every `file:line` with no branch named;
- `fix/fu-joined-customers` `b11c0fdb5` (JC below; its definers are in `0443_fu_joined_customers_rls.sql`), not merged;
- `fix/fu-erase-own` `54ba7dad5` (EO below; its latest definers are in `0450_wip_fu_erase_own.sql`), **still being built**, so every line of it cited here is to be read again at the start of the build.

The retention functions live in `0142_m1_retention_rls.sql`, but for `app.customer_idle()` (last in `0224_customer_idle_whatsapp.sql`) and `app.anonymise_stale_leads()` (last in `0207_copilot_notes_rls.sql`). Neither JC nor EO redefines any of them. EO does redefine `app.activities_append_only()` and `app.audit_logs_append_only()`, which the clean-up passes through.

### What is true today
The nightly job (22:30 UTC, `apps/web/src/workers/lead-anonymise.ts`) goes through **leads**, not customers: `app.stale_leads()` reads the next 500 old leads of a company (`0142:276-285`), and `app.anonymise_stale_leads()` cleans the customer of each stale one with all its leads. A customer with no lead is never looked at. The period is counted from the **last change** of anything about the customer or its leads, not from the last conversation (`app.lead_idle()` `0142:134`, `app.customer_idle()` `0224:6`).

A joined customer is left out by these conditions:

| | Condition | Where | What stays for good |
|---|---|---|---|
| a | A join that stands is a reason to keep (`merge`) | `0142:115-119` | the kept customer, with everything the join brought it |
| b | The lead is then marked kept, and the window passes it by | `0207:117-125`; `0142:280` | as above, until the join is undone (`0142:400-411`) |
| c | The joined customer has no lead any more: its leads moved | `0185:131`; JC `0443:297` | its own row (name, GSTIN), its relationships and people the kept customer had too, its import row, the audit rows about it |
| d | Of the customer, the clean-up writes only the one row the lead names | `0207:241-244`, `:260`, `:286`, `:295` | the same as c, even if a and b were lifted |
| e | A person on both customers stays linked to both, and a person shared with "another customer" means not idle | `0185:103` (the join moves only the others); `0224:21-25` | the whole group |
| f | An open duplicate card counts though one side was joined away, and no screen shows such a card, so nobody can close it | `0224:17-20`, and for a lead `0142:159-162`; hidden by `bothLive()`, `packages/domain/src/queries/crm/duplicates.ts:41-50` | the whole group. The same pair can have a card in each company, and a join closes only the one it was made from |

What a join moves to the kept customer (people with their numbers and consents, sites, leads, tasks, notes, chats) would be cleaned with it once a, b, e and f are lifted. Papers, uploads, projects, products and claims stay on the joined customer on `main` and move with JC.

Three faults that are not about joins only, found on the way:
- **An erased lead or joined customer stops the clean-up of the rest.** `lead_idle()` is false for a lead already anonymised (`0142:142`), and every lead of the customer must be idle (`0142:234-236`); `customer_idle()` is false for a customer already anonymised (`0224:15`). EO anonymises some of a shared customer's leads and leaves the others, and JC blanks a joined customer that was the asker's own while the join stands (JC `0443:1674`, EO `0450:1198`).
- **A product or a warranty claim does not keep a customer** (`0142:91-119` names none). An installed base file adds a product with no order (`0290:19`). Such a customer is kept today only while it has no lead in the company (`customer`, `0142:108-113`); a join gives it one.
- **The clean-up takes less than an erasure does:** see point 6.

### What to build
1. **One group, one question.** Add `app.retention_customers(p_account)`: the customer and `app.joined_customers()` of it (JC `0443:1003`, live joins only, through any chain). `lead_kept_reason()`, `lead_is_stale()`, `customer_idle()` and `anonymise_stale_leads()` ask about the group in place of the one customer. The leads of a group are all on the customer at the top, so the window itself does not change.
   - The latest change of any of them counts for all, since each must be idle.
   - A lead found on a customer that is itself joined away (no command leaves one there) is not stale: fail closed.
   - A person linked only within the group is not shared; one linked outside it still keeps the group, as today.
   - An open duplicate card counts only while neither side is archived, the rule of the screens that show it (lead to confirm; recommended). It mends the same fault for a customer never joined whose card names one joined away.
   - `customer` is judged over the group: a company that knows any of them, with no lead of any of them there.
2. **`merge` stops being a reason.** The migration clears every mark `merge`, so the next run looks at those leads. The value leaves `LEAD_RETENTION_KEPT_REASONS` and its check in the same change (lead to confirm; recommended: nothing writes it any more, and point 4 changes that check anyway).
   - **Joining clears the marks, as undoing does** (lead to confirm; recommended). A reason can end by a join: `customer`, when the joined one brings a lead in that company. `customer_merges_retention_kept_lapse` fires on an undo alone today (`after update of undone_at`); let it fire on the insert too, with the same rule (`won` and `qualified` stay). The next run marks again what is still kept.
3. **What is already erased does not hold the rest.** A lead or a joined customer already anonymised is passed over in the idle checks. The clean-up never writes its `anonymised_at` again, nor counts or audits it twice.
4. **What an order keeps, it keeps.** An order, a quote, a dealer's credit or any other reason of one of them keeps the whole group (lead to confirm; recommended). That is today's rule for one customer (`0142:93-103`), and the join has already put the order on the customer at the top. *The other way*, blanking each joined customer with no record of its own as an erasure does (`app.tax_record_customers()`, JC `0443:1061`), takes more but splits what the owner's rule calls one. An erasure on request still reaches them.
   - **A product with a serial number or a warranty claim keeps the group too** (lead to confirm; recommended), as an erasure keeps their name. New reason `product`. It changes the rule for customers never joined as well. Without it a join would lose the name behind a product under warranty that is safe today.
5. **The day of the join counts as a change** (lead to confirm; recommended). It does today without anyone deciding it: the join writes `updated_at` on every lead, site, link and relationship it moves (`0185:80-131`) and a line in the timeline (`packages/domain/src/commands/crm/merges.ts:224`). So a join, like any edit by the staff, starts the 24 months again, and no customer goes sooner than expected. *The other way* cannot be built for joins already made: the dates they overwrote are gone.
   - Say it in the workshop pack's FIN-2, since the public notice counts from when "we last heard from you" (`apps/web/messages/en.json:14157`).
6. **All go together, by the erasure's functions.** `anonymise_stale_leads()` does its own work today. What it leaves of any customer, joined or not, and an erasure takes:

   | Left today | Recommendation (lead to confirm each) |
   |---|---|
   | Papers filed for the customer with no project, their files, the last four digits of an identity number, uploads never filed, papers sent by chat and never filed, visit offers not chosen | Take them, by calling `app.erase_privacy_projects()` with the group, its leads and its chats, nothing kept and no orders. Its guard asks for `privacy.write` (EO `0450:532`), which `system:workers` must never hold: let it take `crm.retention.run:entity` as well. No request role may run it (EO `0450:668`), so nobody gains anything. Mark the files as the erasure does (`deleted_at`, `bytes_pending`, the name gone); the hourly sweep removes the bytes (`apps/web/src/app/api/v1/workers/files/sweep/route.ts:88`), so no worker changes. Blank the audit rows it names |
   | The electricity consumer number and the bill (`lead_qualifications`), what was typed into a sizing (`sizings.inputs_json`) | Take them, with the erasure's two statements |
   | Notices about the lead or customer (`notifications`: ids only) | Leave them. `app.erase_privacy_people()` finds them with no index on the subject (`packages/db/src/schema/notifications.ts:64-70`): bearable for one request, not for each customer of a nightly batch |
   | The files a person sent on WhatsApp | **The owner's**, open since W1 ([STATUS](../../10-status.md)'s line on WhatsApp media): with the customer, or after the three years? Recommended: with the customer, as an erasure does; otherwise the paper goes and the photo of it in the chat stays. Until he answers, leave them as they are and say so in the report |

   Recordings and transcripts already go at once (`app.call_recordings_due()`, `0208`).
7. **All or nothing, under lock.** For each group:
   - hold its customers in id order, then the leads and people, skipping the group when any is held elsewhere, as today (`0207:139-160`; the count of people becomes a count of different people, since one may be on two of them);
   - read the group again once they are held, and pass it by tonight when it changed: a join or an undo ended in between;
   - ask every question again, then clean them in the one block that a failure takes back whole.
8. **The undo is refused, with no new code.** JC's `app.unmerge_customers()` refuses when either customer has `anonymised_at` (JC `0443:651-655`), with "This merge can't be undone, because records of one of these customers have been erased.", and its card offers no undo then (`undoable`). So every customer of the group gets `anonymised_at`. Leave `erasure_reached_at` alone: it is an erasure's mark. Only the test is new. On `main` without JC the undo does not look at `anonymised_at`, which is why this slice waits.
9. **What the record says.** The definer also answers the joined customers it cleaned. Each gets one audit row (`customer`, its id, the run's company, `anonymisedAt` alone), beside today's row per lead. `joinedCustomers` joins the batch's answer, `LeadAnonymiseWorkerResponse` and the log line `crm.anonymise_run`. `retention_runs.rows_affected` stays the number of leads. The dry run counts leads as now, a joined group's among them. (Lead to confirm; the outline's "register" is read as `retention_runs`.)
10. **A person's request counts as contact** (lead to confirm; recommended, one condition in `customer_idle()`). A request in `privacy_requests` about a lead or person of the group that is still in hand, or was logged within the period, keeps the group for now. Today the job does not look there, so it could remove what a person has just asked to see. Both columns are indexed (`packages/db/src/schema/privacy.ts:147-152`).

**Not in this slice:** customers with no lead at all (never looked at, joined or not); how long the name on an old order is kept, which waits for the CA (`fu-late-finds-2`, question 3) and does not hold this slice, since an order keeps the group whole; the 24 months itself, a named default for the CA to confirm.

### The reads and their cost
- **The window** (`opportunities_retention_idx`) does not change. M1 reported 0.6 ms for it over 80,000 leads and 125 to 170 ms for the checks of 500 (`docs/runs/phase1/m1-migration-uat.md`).
- **New for each lead looked at:** the group, a walk over `customer_merges_kept_idx`, one probe for each customer in it. It is asked in three functions, so pass the ids on where that is simple. The other checks turn from one id to a short list on the same indexes. The added time is **not known**; measure it.
- **New for each customer cleaned:** the papers' functions, by the account, thread and document indexes; the audit rows by the same expression indexes with a list. **Not known**; measure it.
- **The limits:** a batch is one statement, which the database stops at 30 s (`packages/db/src/migrate.ts:117`), and the route has 60 s, of which the last batch may use 20 (`lead-anonymise.ts:21-26`). A stopped statement is not caught by the per-customer block (`when others` leaves out a cancelled query), and nothing in `runLeadAnonymise()` goes on after a failed batch, so one that is too slow would end the night there, for the later companies too, and the next night begin at the same place.
- **The first run:** on the slot's database, in a transaction that is rolled back, time one batch of 500 due leads, each on a group of three with a paper, a note and an import row, and the checks of 500 leads never joined, before and after. If the batch takes over 10 s, lower `LEAD_RETENTION_BATCH` until it does not (lead to confirm the figure). The hand-over to the next call already carries a long night. Give `EXPLAIN (ANALYZE)` for the group's walk and for the papers.
- **The migration's clearing of marks** reads all leads once, as no index holds the reason. No hosted database exists; say its time in the report.

### Early check (Tier A)
There is no screen, so the early check is points 1 to 8 and 10 with their tests. Commit the tests first and run them: record which fail, and how. Then the migration, then `report: fu-joined-retention early check`, and stop. Point 9, the measurements and the documents follow.

Tests to commit first, in `packages/domain/tests/commands/joined-retention.test.ts` unless named. Build and join with EO's `erasure-support.ts` (`customer()`, `join()`, `undo()`, `placesOf()`, `valuesOf()`), and move the dates back **after** the join, as `lead-anonymise-complete.test.ts` does. Judge by your own ids: other files' old leads share the window.

| | Test | Today |
|---|---|---|
| 1 | Two joined customers, idle: both go in one call, and `placesOf()` finds no name, number, village or GSTIN of either in any text, list or JSON column | expected to fail because `0142:115-119` |
| 2 | A chain of three, and two joined into one | the same |
| 3 | The same person on both | expected to fail because `0142:115-119`, then `0224:21-25` |
| 4 | An open card of the pair in a second company, hidden from every screen | expected to fail because `0142:115-119`, then `0224:17-20` |
| 5 | A lead already marked `merge` is looked at again after the migration; a mark `customer` is cleared by the join that ends it | expected to fail because `0142:280` and the trigger's `after update of undone_at` |
| 6 | A customer with one lead already erased and one idle; a group with one customer already blanked by an erasure | expected to fail because `0142:142` with `:234-236`, and `0224:15` |
| 7 | An old lead of a customer with a product or a warranty claim and no order is kept, joined or not | expected to fail for one never joined because `0142:91-119` names neither |
| 8 | A paper with its last four digits, an upload never filed, the consumer number and the sizing's inputs go; the files wait for the sweep | expected to fail because `0207` writes none of these tables |
| 9 | A request of the person in hand keeps the group | expected to fail for one never joined because `0224:6` does not read `privacy_requests` |
| 10 | After the clean-up the undo is refused (`merge_undo_erased`) at each step of a chain, and nothing comes back | expected to fail because nothing is cleaned yet |
| 11 | A newer note, call, chat message or task on what came from the joined one, and on the kept one: nobody goes, and nobody's rows change | expected to pass today, because the join keeps them; it must still pass |
| 12 | An order or a quote of either: both stay, with names | the same |
| 13 | Two sessions: a join and an undo that end while the job runs; the group is cleaned whole or passed by, never half (the pattern of `packages/db/tests/security/lead-anonymise.test.ts:1075`) | new; its result today is not known |

Tests that hold the old rule and change with the owner's decision, no others: in `packages/db/tests/security/lead-anonymise.test.ts`, `merged: 'merge'` (`:441`, with the counts that follow it at `:546` and `:654`) and the lapse on an undo (`:839-846`), which keeps its point with another reason. Say each in the report.

**Files owned:** `app.lead_kept_reason()`, `app.lead_idle()`, `app.customer_idle()`, `app.lead_is_stale()`, `app.anonymise_stale_leads()`, `app.retention_kept_lapse_merge()` with its trigger, and the new `app.retention_customers()`, in this slice's migration; the guard of `app.erase_privacy_projects()` and nothing else in it, restated from `main`'s latest text; `packages/domain/src/commands/crm/anonymise-stale-leads.ts`, `packages/domain/src/queries/crm/stale-leads.ts`; `packages/contracts/src/commands/crm/retention.ts`; the clean-up's answer in `packages/contracts/src/api/workers.ts`; `apps/web/src/workers/lead-anonymise.ts`; the reason's check in `packages/db/src/schema/opportunities.ts` (added `NOT VALID`); the three `lead-anonymise` suites, `lead-anonymise-complete.test.ts` and the new one; the reason of `retention_kept_lapse_merge` in `packages/db/src/testing/shared-writes.ts`; the lines this makes untrue in DATABASE (`:315`, `:316`, `:429`, `:1010`), SECURITY (`:386`), API (`:162`), `phase1.md` (`:485`) and the workshop pack's FIN-2 (`:283`), with `pnpm db:docs`.

**Do not touch:** `app.merge_customers()`, `app.unmerge_customers()`, `app.joined_customers()` and the join's screens (JC); `app.erase_privacy_subject()`, `app.erase_privacy_left()`, `app.privacy_shared_records()`, the other erasure definers, the case's page and `erasure-support.ts` but to import it (EO); the append-only guards; `app.stale_leads()`' order, cursor and limit; the WhatsApp media job and its switches; the period; the privacy notice's words. No permission is added, and `system:workers` gains none. DECISIONS (the row of 13-10-2026 that keeps a joined customer, replaced by the owner's of 23-12-2026) is the lead's.

**Skills:** none is needed: no table and no command is added.

**Review checklist:**
- By data, with a search of every text, list and JSON column and of `files` for each name, number, village, GSTIN and last four digits: a pair; a chain of three; two joined into one; the same person on both; two companies; a join made, undone and made again.
- A joined customer with a newer contact than the kept one, and the other way round: nobody goes. Nobody within the 24 months is touched, by comparing their rows before and after.
- One with an order, a quote, a product, a warranty claim, a dealer's credit or a partner's record, on either side: the whole group stays, names included.
- A group part of which was erased on request: the rest still goes when due, and the erased part is not written or audited again.
- A customer never joined is treated as before but for the hidden card of point 1 and points 3, 4, 6 and 10: name every difference found.
- Join, undo, erasure and clean-up at once, two at a time: never half a group, and no deadlock.
- The undo is refused at every step of a chain, with the sentence named in point 8.
- Every definer refuses who may not call it and fails closed; `crm.retention.run` opens no erasure of a request; no request role may run the new function or `app.erase_privacy_projects()`.
- The audit rows, `retention_runs`, the batch's answer and the log agree with what was cleaned, and hold no personal value.
- The times of the first run are in the report, within the limits above, with the plans. The dry run changes nothing and its count is what the run then does.
- No test was weakened: only those named changed.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-joined-retention <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-joined-retention blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you (the queued slices).** On the branches as fetched on 23-12-2026, no other branch redefines the retention functions or changes the clean-up's files.
- **Needs, on `main` first:** `fix/fu-joined-customers` (what a join records, `app.joined_customers()`, the refused undo, papers and products that move), then `fix/fu-erase-own` (it starts from JC, redefines `app.erase_privacy_projects()` with four more arguments, and brings `erasure-support.ts`). Its numbered `wip` migrations will be rewritten before it merges, and both branches' numbers move, since `main` has taken 0442 to 0445: find their functions by name. If its final `app.erase_privacy_projects()` can no longer be called without a request, or its functions take the clean-up's work over, stop and report.
- **Behind you:** the name on an old order, once the CA gives a period.

## Report

### 23-12-2026, the lead's answers

Every mark (lead to confirm) stands as recommended: the hidden card (1), `merge` leaves the list and a join clears the marks (2), an order or a reason of one keeps the whole group and a product or a warranty claim is a reason too (4), the day of the join counts (5), papers, uploads, the consumer number and the sizing's inputs go and the notices stay (6), the audit rows and `retention_runs` as laid out (9), a request in hand is contact (10). The batch's size: whatever keeps one batch under 10 s on the slot's database, never below 50. The files sent on WhatsApp stay as they are until the owner answers, and the report says so. The build opens when `fix/fu-joined-customers` and `fix/fu-erase-own` have reported their preparation.

### 24-12-2026, the owner: the files go with the customer

What a person sent on WhatsApp is deleted with the customer at 24 months, as you build it. Decided, no longer a choice.

### 24-12-2026, the builder: the early check is built, and stopped before its last checks

Slice builder, Opus 5.6 at high, seat 4, in the worktree on the cloud VM (Postgres 54332). No skill loaded, no server started.

**Blocked, for the lead.** `git push` was refused as behind: the lead's `3dd16d1d2` (the owner's answer on the WhatsApp files) reached the branch while the build ran. The rule is to stop there, so nothing was merged or pushed after it. Only on this worktree: `b83461261` (the erasure's branch at `7b6582548`, merged without a conflict) and this report. The question: may the builder take the lead's commits on this branch in by a merge commit, push, and finish the checks under "Not run"?

**Also to settle before the next run**
- The slot's database is behind the tree. `0462_fu_erase_own_rls` was applied before the erasure's branch changed `app.privacy_customer_audit()` in it, so a fresh database is needed.
- `main` has moved to `bbf2ef661` (#479). It is not merged; it changes nothing under `packages/db`, and a trial merge named no conflict.

**Built** (points 1 to 8 and 10)
- `0463_fu_joined_retention.sql`: the reason's check with `product` and without `merge`, `NOT VALID`.
- `0464_fu_joined_retention_rls.sql`, redefined from the latest text in the merged tree: `lead_kept_reason()`, `lead_idle()`, `lead_is_stale()` and `retention_kept_lapse_merge()` from 0142, `customer_idle()` from 0224, `anonymise_stale_leads()` from 0207 (same signature and answer). New, and run by no request role: `retention_customers()`, `retention_papers()`, `retention_takes_chat_files()`. The trigger `customer_merges_retention_kept_lapse` now fires on a join too, and the `merge` marks are cleared.
- `packages/db/src/schema/opportunities.ts`, `packages/contracts/src/commands/crm/retention.ts` (the reasons), `packages/db/src/testing/shared-writes.ts` (one reason's words), `docs/data/` at the first merge.
- The erasure's migrations stand as 0461 and 0462 in this tree, moved after `main`'s 0460 by the renumbering script. `main` has fu-joined-customers (0451).

**Different from the brief, for the review**
- `app.erase_privacy_projects()` is not touched. The brief opened its guard to the clean-up's permission; `shared-writes.test.ts` then failed, because a job's definer may ask for no permission a person holds. The clean-up has its own part, `app.retention_papers()`, which repeats that function's rules for papers, uploads, papers sent by chat and visit offers. One test compares what both take of like customers. A later change to one must be made in the other.
- The WhatsApp files' choice is `app.retention_takes_chat_files()` in the database (true), not a workshop default: a parameter would change the signature older tests name.
- A group whose customers, leads, people or chats another transaction holds is passed by until the next night.
- The clean-up's separate check for a WhatsApp message within the period is gone: `customer_idle()` asks it.

**Tests**
- New: `packages/domain/tests/commands/joined-retention.test.ts`, 33. The first 29 ran before the migration: 26 failed, 3 passed (the stray lead on a joined customer, an order or quote of either, the clean-up's permission erasing no one on request). The 4 added later (a card of two leads, a join undone and made again, a failure on the joined one, the same papers as an erasure) were never run on the old rules.
- Old, only those named: in `lead-anonymise.test.ts` `merged` moves from kept to eligible, and "is cleared when the merge is undone" now uses the reason `customer`.
- Each rule taken out in turn on the slot's database, the file run, at least one test failing each time (27 rules): the group read again once held; customers, people and chats held; people counted once; the stray lead (two rules); reasons and idleness asked of the group; privacy requests by person, by lead, in hand and within the period; hidden customer cards; serial; warranty claim; a join clearing marks; what is already erased passed over and not written again (six rules); people shared within the group; papers; consumer number; sizing inputs.
- **Not shown to fail without their rule:** the hidden lead card (my altered text did not apply), the WhatsApp default either way, and the mark on every joined customer. The run was stopped before the last three.

**Checks run**
- `joined-retention.test.ts`: 33 passed (33), before the last merge.
- `lead-anonymise`, `shared-writes`: 146 passed (146), on the final migration. `lead-anonymise`, `enum-sync`, `shared-writes`, `grants`, `whatsapp` together, before `retention_papers()` replaced the guard change: 604 passed, 1 failed (the shared-writes case above, since passing).
- Prettier on the touched files, before the last test edits: clean.

**Not run:** anything after the erasure's last merge; the full `pnpm test:security`; `enum-sync`, `grants` and `whatsapp` on the final migration; the domain's lead-anonymise, joined-erasure and shared-erasure suites; the migrations on an empty database; unit tests; typecheck and lint after the migration was written; `format:check`; `db:docs` after the change; the secret scan. Point 9, the documents and the measurements come after the early check.

**One reading to watch:** on the slot's database, aged by test rows, one window of 500 leads took 3.8 s in `app.stale_leads()`. It was not compared with the old functions, no batch was timed, and no `EXPLAIN` was taken.

## Review
