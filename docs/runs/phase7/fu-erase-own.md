# An erasure takes what was the asker's own, on a customer others share too

| | |
|---|---|
| Branch | `fix/fu-erase-own` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it erases personal data, by a definer |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 1, Opus 5.6 at high, 23-12-2026; the screen and the journeys by seat 8, Opus 5.6 at high, 24-12-2026 |
| State | built, with its journeys (seat 8, 24-12-2026) |
| Next step | the lead's review, then the prep (the Linux baselines) |

## Brief
A person asks for their data to be erased. When theirs is the only person on the customer, everything goes. When others are on it, `app.erase_privacy_subject()` erases the person's own record and number and leaves the customer. What was only theirs then stays: a note with their name and number, a bill in their name, an upload never filed, and with a full record their identity papers. The next person's copy of their data lists them, the last four digits of an Aadhaar number among them. Seat 7 tried it on 23-12-2026 (`fu-joined-customers.md`, lane 718, finding N2, with N3). It is so on `main` too, for two people typed into one customer, with no join.

**Needs:** `fix/fu-joined-customers` (it redefines the same function and records what each join brought). Start from it.

1. **What is the asker's own.** List every table and column that can hold something of one person on a shared customer: papers and their files, uploads never filed, notes, tasks, chats and voice notes, calls and recordings, visits, sites, leads, consents, drafts and what an assistant wrote. For each, say how the data shows whose it is: a link to the person, the person's own phone number or chat, the lead they asked by, the join that brought it from a customer of their own, or nothing. Commit the list first; the suite holds it, so that a new table has to take a place in it.
2. **What is shown to be theirs goes** in the same request, as it goes today when they are alone on the customer: by the same functions, with the files' bytes, and with the same rows of the audit trail. That covers what a join brought from their own customer.
3. **What stays, stays for a reason that is told.** A tax record keeps what the law asks (as today). A project or an order under way keeps the papers it stands on; they are erased when it closes, and the request says so. Look for how the register keeps such a remainder now; if it does not, a request stays open with what is left and the day it can be done.
4. **What cannot be told apart is never guessed.** A free note, a photo or a paper with no link may be the asker's or another person's. The person who handles the request sees each of them, one line each and by the rules of who may open what, and chooses *Erase* or *Keep*; the request cannot be closed as done before each has an answer, and the answer to the asker names what was kept, by kind.
5. **The other person's copy** (`app.privacy_export_records()`) holds nothing that is shown to be somebody else's: papers, notes and numbers with a link to another person are left out.
6. **N3:** a customer an earlier request already blanked is not counted among those that stay.

**Stop triggers:** a table where whose data it is could be recorded at the source and is not (say which, and what one column more would cost: the lead decides); any doubt about what the law lets a tax record keep.

**Early check:** the list of point 1, the definers and commands of points 2, 3, 5 and 6 with their tests, and point 4's command, before its screen.

**Files owned:** `app.erase_privacy_subject()`, `app.privacy_export_records()` and the definers they call; `packages/domain/src/commands/privacy`, `queries/privacy`; the privacy case's page and dialogs; their tests. **Do not touch:** the joins themselves; retention's nightly jobs, but to say where they differ; the grievance contacts.

**Review checklist:** by data, with a search of every text, list and JSON column and of the file store for the asker's name, numbers, GSTIN and last four digits: two people on one customer, typed so, joined so, in a chain; a family on one phone; the same name twice; an order under way; a tax record; two requests at once, and a request during a join. The other person loses nothing of theirs. Every definer refuses who may not call it and fails closed. The register, the answer's words and the copy agree with what was done.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-erase-own <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-erase-own blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 1: questions for the lead
Each with what the code does until it is answered.
1. **A project's papers.** BLUEPRINT §7.9 keeps identity copies, bills and subsidy papers for the project's life and 8 years; point 3 says they go when it closes. *Now:* kept as before, with their reason; only an order under way is waited for. *Proposal:* keep it so, and let the blueprint hold.
2. **Not recorded at the source** (stop trigger): a lead does not say who asked, nor a note, task or upload whom it is about. *Now:* what nothing else shows is asked of the handler. *Proposal:* one nullable `contact_id` on `opportunities`, set wherever a lead is made, in a slice of its own.
3. **An erasure asked for by lead** takes every person of the customer. *Now:* unchanged, as documented. *Proposal:* refuse it when there are several, and ask for the person.
4. **An order has no planned closing day.** *Now:* the request names the order, stays in hand, and the handler runs Erase again. *Proposal:* a nightly look that puts it back in front of the handler, later.
5. **Outside this slice:** the text of agent drafts, a lead's facts in `agent_actions` and the words of outbound WhatsApp messages stay after any erasure. *Now:* unchanged. *Proposal:* a slice of its own.

### 23-12-2026, seat 1: after the lead's whole run on `305732697` (2 failures)
**The audit trail's guard** (`lead-anonymise.test.ts`, its expectation unchanged). The cause was this slice's: `app.audit_logs_append_only()` accepted the full blanking of any row named by its own id in `app.lead_anonymise_scope`, a refusal's included. `main` allows that only by the customer or lead of the row.
- *Why a row must be named by itself at all:* on a customer others share, naming the customer in the scope deletes the assistants' traces and voice commands about it, and opens the notes and audit rows of its other people.
- *What is open now, beyond `main`:* a row named by its own id may be blanked by exactly `app.audit_blank()`, and a note named by its own id, or a Co-pilot note named by its call, removed, **only while the scope names a person** (`app.erasing_a_person()`). No request role can write the scope; `app.erase_privacy_subject()` alone names a row that way.
- *What stays refused:* a row named by its own id with no person beside it, any other change, any row not named, any removal from the audit trail. `privacy-items.test.ts` holds each.

**What a join does to an item** (`KEYLESS_IDS`): it stays, since no join changes a record's id and the erasure reads again what each record is. `shared-erasure.test.ts` has three cases, "a join while a request is open": a choice stays with its record and what is new is asked; a choice about a record an undoing took away does nothing; and a customer joined away keeps a name of its own people. That last one was a fault, found by reading and now fixed: a customer chosen to lose its name and then joined away could be called by someone of another customer the asker was on. The erasure stops when there is no one to call it by.

**The base** is now `fix/fu-joined-customers` at `f5d7ff248`, with `fu-group-writes` and `fu-shell-search`; this slice's migrations are 0448 and 0449. In `shared-writes.ts`, `erase_privacy_left` stands under `customer`, as the erasure does. `privacy_request_items`, `app.choose_privacy_item()` and its command write one company's row with that company in the request, which the lists do not ask for.

### 23-12-2026, seat 1: the checks
On `3df098126`, by the lead on fresh databases; only this document has changed since.
- Single files: `lead-anonymise`, `privacy-items`, `privacy-coverage`, `shared-writes`, `phase4-sweep` and `grants` of db, and `joined-erasure`, `shared-erasure`, `customer-merge-coverage`, `shared-writes` and `privacy` of domain: 813 passed in the two runs (159 and 654), none failed.
- The whole `pnpm test:security`, on another fresh database, 30 min 25 s: db 3,843 passed, domain 3,075 passed, web 823 passed and 3 skipped, none failed. The shared-writes lists ask for no entry for the new table, `app.choose_privacy_item()` or its command.
- The first whole run, on `305732697`: db 3,692 passed and 1 failed, domain 2,973 passed and 1 failed, web 816 passed and 3 skipped. The two failures and their causes are above.

By seat 1, on `db7c83ae4`, the code of `3df098126`: `pnpm typecheck`, lint of the files touched, `pnpm format:check`, `pnpm copy-lint`, `pnpm db:generate` with no change, `db:docs` and `machines:docs`; unit tests: contracts 382, db 240, domain 4,303, web 2,548 passed with 1 skipped. `check-doc-links.py` names one orphan, the run file of the slice vs-kit, which came with `main`.

**Not run:** `pnpm build`, `pnpm --filter web js-budget` and the journeys; this slice has no screen yet. The cases added after the first whole run (the guard's, the refused try's and the three of a join) were not seen to fail on the code before them; the guard's fault was seen in `lead-anonymise.test.ts`.

**Still to come:** `fix/fu-joined-customers` stood at `f5d7ff248` with no "prepped" report, so it has to be taken in again once it has one. `main` has moved on, to `e5d2ea37d`, with a migration numbered 0446 of its own; the joins' and this slice's migrations move after it then.

### 23-12-2026, seat 1 (cloud worktree): the early check, what is built and proven
**Migrations:** 0452 and 0453, the next two places after the base's. The journal check wants each number to be its place, so "after 0450" was not possible.

**Skills loaded:** `add-table`, `add-command`.

**Built**
- Point 1: `packages/contracts/src/privacy/shared.ts` (`PRIVACY_SHARED`), held to the database's catalogue by `packages/db/tests/security/privacy-shared.test.ts`.
- Points 2, 3, 5, 6 and 4's command: the table `privacy_request_items`; `app.privacy_shared_records()` with its helpers, `app.privacy_erasure_items()`, `app.choose_privacy_item()`, `app.erase_privacy_left()`; the changed `app.erase_privacy_subject()`, `app.erase_privacy_projects()`, `app.erase_privacy_finance()`, `app.privacy_export_records()` and the request's guard; the command `privacy.request.item.choose` and the query `privacy.request.items`; a second run of `privacy.request.erase` settles what waited.
- The register had no way to keep a remainder: the request stays in hand with what is left and the order it waits for.

**Proven** by data: what was erased is searched for in every text, list and JSON column of the database, and the other person's rows are compared whole
- `shared-erasure.test.ts`, 25 cases: two people typed on one customer, joined, in a chain; a family on one phone; the same name twice; an order cancelled, kept for tax, and followed by another; a tax record; two requests at once; a request during a join; a join and an undoing while a request is open; the choice; the other person's copy.
- `privacy-items.test.ts`, 7 cases: who may run each definer, no writing around them, no closing while something waits, and what a row named by its own id opens.
- Seen to fail first: with the old functions put back in the database (their answer given an empty `waiting`, so that no case failed on its shape alone), 17 of the 21 cases there were then, and 2 updated cases of `joined-erasure.test.ts` failed on what was erased or told. Four passed on them: two test only the new query and command (words that name somebody else, and who may choose), and two ask what the old erasure did as well (a shared chat erased when chosen, and two requests at once).
- Found by the tests and fixed: a copy listed an enquiry of a person erased before, on a customer joined into the reader's.
- Expectations changed by intent, none dropped: `joined-erasure.test.ts` (5, one of them the case seat 7 added today for what stays on a shared customer), `privacy.test.ts` (1), `privacy-coverage.test.ts` (1), and the register's `coverage.test.ts` (1).

**Plans:** `privacy-explain.ts`, a customer with 100 leads, 500 notes and 200 tasks beside about 15,000 other notes: 800 records asked about in 324 ms. The classification reads by index wherever one is needed; with sequential scans off, none is left.

**Assumptions**
- The order of proof: the number of a chat or a call, the customer a record was made for before a join, the step that saved it with the person, its lead. Words never prove, they only turn a proof into a question.
- A kept chat on a shared number goes on under the other person's number.
- *Erase* on a customer's name calls the customer by the person who has been on it longest, and clears its GSTIN.
- The asker's own copy does not yet hold their records on a customer others share (the brief asks only that the other person's copy holds none of them). An undecided chat on a shared number stays in the copy of the person whose record it names.

### 24-12-2026, the lead's answers to the five questions

1. **As you propose:** the blueprint holds; a project's papers are kept with their reason, and only an order under way is waited for. The brief's point 3 is corrected by it.
2. **As you propose, a slice of its own, before production:** a nullable `contact_id` on `opportunities`, set wherever a lead is made. Until then the handler is asked.
3. **As you propose, here:** an erasure asked for by lead is refused when the customer has several people, with a sentence that asks for the person.
4. **As you propose, later.**
5. **A slice of its own, before production:** the text of the assistants' drafts, a lead's facts in `agent_actions` and the words of our own WhatsApp messages.

- **The asker's own copy** holds what is shown to be theirs on a customer others share, by the list of point 1: here, if it is the same read; else say what it costs.
- **A row named by its own id with a person beside it** stands: it is narrower than naming the customer, no request role can write the scope, and the tests hold each side. Seat 20 or another looks at exactly this in the review.
- The seat session makes the fresh database for the whole run; then `report: fu-erase-own early check`.

### 24-12-2026, seat 8 (cloud worktree): the screen, the journeys, and what the earlier commits held

**Taken over.** Three commits of the seat before had no report (`4f98952c8`, `0dd9c48a5`, `c93e40271`). Read as somebody else's work and kept: the refusal by lead, the asker's own copy, the case's page and its dialogs, the journeys. Two faults in them, both mended:
- **A case that could never be done.** Every record needs a choice, and only who may open a record could choose. A file uploaded and never filed is its uploader's alone to see (`files_customer_document_read`), so no Executive could choose about one a tele-caller uploaded; a customer joined into another can have no company left of its own (`app.merge_customers()` moves it), so nobody could open its name. The test had missed it: its file was uploaded by the Executive. Now the page names the uploader to ask, or the customer it is joined into, and the handler chooses. A record of a company they do not work in still waits for somebody who does.
- `errors-catalogue.test.ts` failed: the new screen test wrote why a record is kept as `reason: '…'`, which that scan reads as an error a person meets.

**Migrations:** `main` to #475 is taken in; the slice has two, 0455 and 0456. The third, `0454_fu_erase_own_dev`, was a leftover (it wrote two functions of the second again, with three helpers) and is folded in. `main`'s 0452 to 0454 redefine none of this slice's functions, checks or keys. They bring one column with a place in the list of point 1, `visit_offers.thanks_action_id`, a link beside `action_id`; `agent_actions.overtaken_by` holds a code its check lists, and the orders without prices add no table or column.

**Built for point 4** (`apps/web/src/components/privacy`: `erasure-section.tsx`, `erasure-choices.tsx`, `use-answer-draft.ts`, `use-item-text.ts`)
- One line for each record, by kind, with what *Erase* takes; its words, a way to open the paper, play the call or open the customer; *Keep* or *Erase*, saved as pressed and changeable until the erasure. *Erase their records* goes to the first record without a choice while there is one, and says so beside it.
- The last question counts what goes and what stays, by kind. What waits for an order is named, with a link where the viewer may open it, and *Erase what is left* once it is closed.
- The answer to the asker starts with what was erased and each kind kept with why, said to them; what may be somebody else's comes first.
- An erasure by lead on a customer with several people is refused when it is logged, with the sentence that asks for the person; a case logged before others joined says the same on its page.

**What the journeys and the pictures showed** (each mended)
- **A choice could be lost.** The page said *You have chosen for every record* while the last choices were still on their way (the browser sends them one after another), so somebody who closed the page then lost them; and had a change from *Erase* to *Keep* failed late, the last question would have said *keep* over a record saved as *erase*. Now the page says *Saving your choices* until the last is saved, and *Erase their records* waits for it.
- An erased person on a customer that stays was shown as *Not shown to you*, since nobody may see a person who is on no customer; the case and the register now say *Details erased*.
- The last question said *their notes and WhatsApp messages are erased* above *You chose to keep: 1 note*; on a shared customer it now promises only what we can tell is theirs. *Erase what is left* said *for Details erased*.
- What was missing was said beside the button, below the whole list, while the page went up to the first record; on a phone the bar at the top covered that record's name. A save that failed was told down there too. Both are now said beside the record, which is brought to the middle.
- The order's number was a link told from its sentence by colour alone, which the accessibility check refused in dark.
- Two headings made plainer: *Choose what happens to these records* and *Uploaded files*.
- The journeys themselves: a heading that does not exist, a person looked for in a link that names the case, and the case to read sought at the end of a list that grows with each run.

**Tests since the early check:** `shared-erasure.test.ts` 25 to 38 cases (the erasure by lead 4, the asker's own copy 7, the choice 2); `privacy.test.ts` one case now in two forms, a join that brings the same person or another; `erasure-choices.test.tsx` 12, and `erasure-saving.test.tsx` 3 on a mounted page (saved before told, a failed save goes back, the first record is asked for beside it); `privacy.spec.ts` 7 to 11 journeys. The two new cases of the choice were seen to fail with the old rule put back. Fifteen cases that erased different people by lead are now of one person typed in twice (`joined-erasure`, `privacy`, `privacy-coverage`, and `privacy-export.test.ts` of web), as the lead's answer 3 asks; what each expects is unchanged but in the one named above.

**Checks**, on the merge of `main` #475
- `pnpm test:security` whole, once, on a fresh database, 38 min: db 3,915 passed, domain 3,341 passed, web 858 passed, 3 skipped, 1 failed. The failure was `privacy-export.test.ts`, one of the cases above that erased two people by lead; mended in the test alone, and its file run again: 10 passed.
- After the journeys' fixes, on the final code: the four erasure and privacy suites of domain 107 passed; web's unit tests 2,804 passed and 1 skipped; web and domain typecheck, lint of the folders touched, `format:check`, `copy-lint`, build and page budget (a case's page 188.7 of 189). The whole security suite was not run again: of what it covers only the name on a case (`queries/privacy/privacy.ts`) changed.
- Before them: unit tests, web 2,801 passed and 1 skipped, contracts 382, domain 4,424, db 240. `pnpm typecheck`, lint of every folder touched, `pnpm format:check`, `pnpm copy-lint`, `pnpm db:generate` with no change, `db:docs`, `machines:docs`.
- `pnpm build` and `js-budget`: 137 pages within their budget, a case's page 188.5 of 189.
- Plans (`privacy-explain.ts`): what an erasure asks about, 800 records of a busy customer, 299 ms; every other list of the register under 7 ms, the person finder 60 ms.
- Journeys, on a database made for them, `privacy.spec.ts` in desktop light, desktop dark and phone: 52 passed, none at a second try (11 journeys in each project and the 19 sign-ins).
- The journeys that read what the seed gained (eleven people on seven customers, four leads with no owner, seven notes, three files, three confirmed orders; three subsidy orders dispatched, not confirmed), in desktop light: access, calling, chief-briefing, collections, converting, customers, dispatch, documents, duplicates, files, finance, handover, leads, orders, orders-without-prices, phase6-reports, pipelines, project-handover, projects, public, reports, reservations, shell, subsidy, targets. With the 11 of privacy: 191 passed, 3 skipped, 2 failed, both from seeding this database five times over, not from the new rows (none of which either screen shows): the tele-caller's `/leads` weighed 59.1 kB of its 55 with some 30 more leads from each seeding, and the notice of the morning briefing lay under 63 of possible duplicates. With the later seedings' leads and notices deleted by hand from this slot's database, both passed.
- Those two files again by the seat, on a database made new and seeded once (`leads`, `chief-briefing`, desktop light): both cases pass, 28 passed. The 5 that failed there are picture comparisons outside the Linux image, each about 1 % of the pixels; the two opened (`leads-list`, `chief-briefing-card`) differ at the edges of letters only.
- The pictures they remade were set beside the Linux baselines, by layout since this machine draws text a little otherwise: no list or page moved but `projects-engineer` (a row that `orchestrator.spec.ts` makes, not run here) and `home-executive` (what the assistants spent, more after five seedings). On the first seeding's rows alone `/leads` weighs 49.95 kB, the same without the slice's four leads.
- Pictures opened, light, dark and phone: the choices, the refusal, all chosen, the last question, erased with what was kept, the answer, what waits for an order, the order still open, what was left erased, the General Manager's view, the refusal of an erasure by lead.

**For the prep:** two pictures are new (`privacy-choices`, `privacy-waits-for-order`) and one is changed (`privacy-erase-dialog`, one sentence more), in each of the three projects. The slice's six error sentences add 0.3 kB to every staff page's document; `/leads` was last measured in CI at 54.0 of its 55 kB.

**Assumptions**
- The answer's box starts with the kinds that were kept and the handler may change it; nothing checks what they leave in it.
- The seed's customer with a rooftop project now has a dispatched order, not a confirmed one: an order under way makes the case wait, which has a journey of its own.
- What an open order needs is told before the erasure in general words, not by its number; the page names the order once the rest is erased.

## Review

### 24-12-2026, seat 20 (lane 852), Opus 5.6 at high: the first review

**Verdict: no, not yet to the prep.** Three high findings block it (H1 to H3). In each the case's page and the answer drafted from it say something else than what the database shows. The joins, the locks, the definers' rights and the append-only guards held in every try.

**On** `e47ead943`, whose code is that of `30b1a08a0`. The branch on GitHub had moved on by the time this was written, with another review and a first fix; neither was read here, nor is that fix judged.

**How.** Read: the whole of 0455 and 0456, every redefined function beside `main`'s last body, the command, the queries, the case's components and its copy. Run: scripts on this lane's own database, with invented people. Customers, sites, notes, tasks, joins and every step of a case went through the product's commands. Papers, chats, calls, claims, orders and assistants' rows were written as the suite writes them. Every row of all 216 tables was read before and after and compared by a script over the catalogue. Migrations are cited by line in `packages/db/migrations/0456_fu_erase_own_rls.sql`.

#### Findings

| | What goes wrong, for whom | Confirmed | Smallest fix |
|---|---|---|---|
| **H1** this slice's | **What is written while an order is waited for stays, and the case says all is erased.** `app.erase_privacy_left()` (1478, 1565) settles only the rows listed at the first run. In between, notes, a second address and papers can still be added to the customer, and the order needs them. After the order was cancelled and *Erase what is left* pressed, there remained a note with the person's name and number, a second site, a paper with its last four digits and an upload. The customer was marked anonymised, `kept` named only the audit trail, and the case could be answered. Five roles can still read the note, three the last four digits. A customer of one person can be cleaned by a second case, which nobody is told to log; on a shared customer the person can no longer be named in one. | run | In the second run, look again at the customers it settles: erase what the first run would have taken, and ask again on a shared one. At the least, refuse to finish while something newer than `erased_at` stands on them. |
| **H2** this slice's | **On a number two people have, a chat or a call on a lead is never asked about.** With the number shared, `by_phone` is empty and the row falls through to its lead (206, 297). On another person's lead, a chat and a recorded call on the asker's own phone record stay whole: number, words, recording, transcript, the Co-pilot's note. Nobody is asked or told, also when the other holder of the number is on another customer. On the asker's own lead the family's one chat is erased, the other person's words with it, unasked. `shared.ts` says of a family's chat "asked about", and every call has a lead. `main` erases all of them by the phone record, so the first half is a step back from it. | run, 9 forms | When a chat or a call is on a number the asker shares, make it `unclear` before looking at the lead. Add both to "a family on one phone". |
| **H3** this slice's | **The asker's own papers, kept with a joined customer the law keeps, are not told.** A paper filed for the asker's own customer, which has a warranty claim and was then joined into another's, stays with its file, its name and the last four digits of the identity paper. The counts at 675 and 684 look only at customers erased whole and at projects, so `documents` is missing from what was kept, and from the answer. The same customer not joined tells `documents: 1`. | run, both ways | Pass the papers left out at 1084 to `app.erase_privacy_projects()` and count them under `tax_records`. |
| **M1** this slice's | **A choice stands for the record, whatever it says later.** After *Erase* was chosen for a family chat and a site, the other person wrote their new address in the chat and the site became their house. Neither was asked again, and both were erased (`app.choose_privacy_item()`, 432; the choice read at 473). | run | Count a choice as none when the record changed after it (a chat's last message, `updated_at`). |
| **M2** this slice's | **A customer's name and GSTIN are asked about only when the name holds the asker's full name** (341, 348). "Ramesh Krishi Farm", typed for Ramesh, with a second person added later: no question. The name and his GSTIN, which holds his PAN, stay on the customer and in two audit rows, and `kept` says only that the customer stays for its others. | run | Ask about the customer whenever it has a GSTIN, or one part of the asker's name stands in its name. |
| **M3** this slice's | **First names count for nothing.** Words are compared with the full name (79). "<first name> will pay" on another's lead stays unasked. The same about another person, on the asker's lead, is erased unasked. Staff write first names. | run | Let one part of a name, of four letters or more and borne by one side only, raise the question; still never a proof. |
| **L1** also on `main` | **Short names empty other people's audit rows.** Names are looked for inside words. Erasing "Ali" emptied the audit rows of another's site ("Vaishali Nagar") and note ("quality report"), for good. Without the spaces new hits come: "Ravi" in "Yatra visit". | run | For the audit and import rows, match whole words. |
| **L2** this slice's | A note kept by choice that holds the asker's full name enters the other person's copy after the erasure; before it, it was left out. | run | Say so beside *Keep* when the record mentions the person. |
| **L3** also on `main` | A person's copy leaves out what may be theirs, and the name of a customer that was theirs before a join. Its read-me still says "a copy of the records we hold about you" (`en.json` 13780). | run, the words read | One sentence in the read-me when something was left out. |
| **L4** this slice's | Erased tasks, calls, chats and notes on enquiries have no count under what was erased (`PRIVACY_ERASED_RECORDS`), though each was asked about by kind. A claim nobody can tell apart that names the asker is kept and not told. | run | Add the kinds to the counts and to `kept`. |
| **L5** also on `main` by reading | The same person's second open case is accepted, and its erasure then answers "1 person" erased, with nothing left to erase. | run | Count only a person who still had a name. |
| **L6** this slice's | Nothing holds that a copy leaves out another's notes and tasks (2033, 2053): with both filters removed, the 119 cases of the six suites I ran pass. | run | One case with a note and a task of a person erased before. |
| **L7** this slice's | The last question counts the choices as the page loaded them. A colleague's change just before the press is carried out unseen. | run on the data, the page read | Send the counts with the confirmation, and refuse when they differ. |

#### The whole database, before and after
One customer of three people, made by a chain of two joins, each person with every kind of row; then rows on nobody.
- **Of the erased person** nothing is left in contacts, numbers, sites, leads, their notes and tasks, qualification answers, inbound messages, traces and Co-pilot notes on their lead, passed enquiries, notices, or the audit rows about them. Their files are marked deleted, renamed, with the bytes due.
- **Left, and why:** the name and GSTIN of their own customer and the claim's words (a claim is on it; told); the paper of that customer (H3); first names (M3); what the handler kept (told by kind). Of the lead's answer 5, not new: our own outbound messages, and the texts of agent actions on a lead that stays. `webhook_inbox` keeps the number and words until its own rule removes them, as on `main`.
- **Of the other two** no row of theirs changed but `erasure_reached_at` on their customers, which is meant. Audit rows changed only where they named the asker or a record erased.
- **Their copies** before and after differ in one note (L2). No copy held another's number, email, GSTIN, village or paper.
- **Undoing either join** is refused (`merge_undo_erased`) and changes nothing.
- **One after another**, each keeping everything: with the third person all of it goes, and nothing of the three is left.

#### The other points
- **Who may choose.** Of the 11 staff roles only the Executive reads or makes a choice; the 6 agents, the workers and the Tally connector are refused by every definer. An Executive of one company sees the kind and day of another's records, cannot choose, and cannot erase before somebody does. A note or an upload that comes after the choices stops the erasure until it has one. A choice can be changed.
- **Two connections at once**, 14 pairs. Choice and choice, choice and erasure in both orders, the refusal of the case, a join, an undoing and a note: the second waited for the first. Then: the last choice stands; `privacy_already_erased`; `privacy_request_not_in_progress`; `merge_customer_erased`; `merge_undo_erased`; a note written first makes the erasure ask. Two people of one customer at once: both erased whole. No deadlock.
- **The definers.** Null in each argument, no context, another company, a request of one company named as another's, a record not asked about, another person's lead: each refused, or empty. All set `search_path = ''`; the helpers are executable by no request role; no role writes the table or the scope.
- **A row named by its own id with a person beside it** stands. The ids come only from the definer's own lists, `app.lead_anonymise_scope` is closed to every request role, a scope of another transaction opens nothing (read), and a stale choice about a record now shown to be another's is not used. The one way it takes a row that is not the person's is the name search of L1.
- **Beside `main`:** the three guards gain one condition each; `app.privacy_requests_guard()` gains the wait; `app.erase_privacy_finance()` reminders by order; `app.erase_privacy_projects()` four arguments. Nothing of `main`'s is lost.
- **`app.privacy_export_records()`, for whoever merges second.** The staff part is as on `main`. This slice adds seven variables; the block that fills `v_others`, `v_own`, `v_unshown`, `v_own_orders` and `v_own_names` and then narrows `v_leads`, `v_sites` and `v_threads`; and conditions in `v_orders`, `v_calls`, `timeline`, `tasks`, `warranty_claims`, `serials`, `signatures` and both filed-paper parts of `documents`. `visits` is untouched.
- **Rules broken on purpose**, eight, each put back and compared: seven were noticed (the time of a join, words that raise a question, a kept record erased, no choice needed, the audit guard, another company's record, a site the law keeps). The eighth is L6.
- **The brief:** points 1 and 6 met; 2 not for H1 and H2; 3 not for H1 and H3; 4 not for H2, M1, M2 and M3; 5 met, with L2. The lead's answers 1 to 4 are met; 5 is left out as agreed.

#### Not checked
The screens, pictures and journeys, in a browser. The whole security suite, build, page budget and plans (the builder's figures stand). The file bytes leaving a real store: only the marks. By data: loans, payments, serials, subsidy papers, visit offers and import rows, which were read in the code only.
