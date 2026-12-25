# An erasure takes what was the asker's own, on a customer others share too

| | |
|---|---|
| Branch | `fix/fu-erase-own` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it erases personal data, by a definer |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 1, Opus 5.6 at high, 23-12-2026; the screen, the journeys and the fix rounds by seat 8, Opus 5.6 at high, 24-12-2026 and 25-12-2026 |
| State | ready for `main`: the check's findings mended, `main` taken in at `23547e136`, migrations 0477 and 0478 (seat 8, 25-12-2026) |
| Next step | the Linux baselines (four new pictures, one changed); seat 20's look at N1, N2 and N4; the pull request |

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

### 24-12-2026, seat 8 (cloud worktree): the fix round (lane 860)

Every finding of review 2, with what was done and the test that holds it. "Seen to fail" is on the code before the change, or with the fault put back into the function in the database or into the screen. SQL is in `0462_fu_erase_own_rls.sql`; suites are `shared-erasure.test.ts` where none is named.

**High**
- **H1, a number two people have proves nothing.** `app.privacy_whose_number()` tells *several* from *nobody*: a chat or a call on such a number is *unclear* whatever enquiry it hangs on, and is asked about. The asker's copy hands over none of it, on their own customer too. On another customer such a chat or call stays and is told as what may be another's; a kept chat goes on under the other person's number, and a call kept by choice is still nobody's when the next person asks. Five cases, all seen to fail; the case that could not fail (line 1195 of the review) now makes the call it asks about.
- **H2, the last question carries what it showed.** It sends a version of everything the case told and each choice, as the visits to come of a lost order do (`project_visits_changed`); the command compares under its locks and refuses with a sentence (`privacy_erasure_changed`), and the page behind is read again. Three cases of the command and one of the screen, seen to fail with the comparison, or the reading again, taken out.
- **H3, an open order keeps its buyer.** A name chosen to go waits for every open order of its customer, whoever's the order is, with the GSTIN and the papers filed for that customer; the row says which order is open. Once it is closed the customer is called by one of the people who stay, and only the audit rows that hold the old name or GSTIN are blanked; if the law comes to keep the order, the name stays with its reason. A paper of the asker's on a customer that keeps its name waits for the asker's own order alone. Five cases, all seen to fail.

**Medium**
- **M1** The customer's name, site addresses and papers that may be another's have words of their own, on the page and in the letter (`erasure-answer.test.tsx`).
- **M2** The case and the last question say the customer and the phone's last four digits, as the finder does (a case of the query, two of the page, one of the question, the journey).
- **M3** Over the list and in the question: what goes without being asked, by kind, and how often the person was typed in. *Show them* lists each such record, the first 200, on the same page (a case of the query, three of the screen, the journey).
- **M4** *On the customer Ramesh Meena*; the other people are named once over the list; an enquiry says who works it and its state, and leads to the enquiries on its customer's page. There is no page of one enquiry to link to.
- **M5** A failed save no longer reads the page again, unless the record is gone from the case (`erasure-saving.test.tsx`).
- **M6** The question says to write down first where to send the answer.
- **M7** The open orders are named on the case and in the question, with a link where the viewer may open them, and that the phone number goes at once.
- **M8** A case for each of the 17 faults, each seen to fail with its fault in the function: 
  - *What the other person or the law needs is left* (12 cases): the asker's place where an order, a project or a claim of somebody else's stands; their place on somebody else's enquiry; an enquiry with somebody else's chat, or call, on it; the rows that name somebody whose longer name holds the asker's; the rows that hold a number somebody of another customer has too; what is left of a case keeping the place a project, or a claim, came to stand at; the place the next open order stands at; the rows of a file that brought the customer's other people.
  - *What is the asker's goes, or is told* (7 cases): the rows written about what waited, when it goes; a row that holds the erased GSTIN; the notices to staff about their tasks and what the Co-pilot wrote with no call; an order known only by its enquiry; a file sent on WhatsApp, asked about once, with its chat; a claim of theirs, which the law keeps; a customer that only holds a product another one had, not marked as one with nothing left.

**Low**
- The page is read again when a record came while the question was open (with H2).
- The focus goes to the section's heading after *Erase records* and *Erase what is left*, and to the first new record after *Show more*.
- A choice classifies the customer's records once, not twice; *Keep the other N* keeps the rest of a kind at one press, once one of them has a choice. There is no such button for *Erase*: what nobody read is never erased at one press. The audit rows of a shared customer and of what waited are read by their indexes (`app.privacy_customer_audit()`): `EXPLAIN (ANALYZE)` over 404,081 rows of the trail, 1.4 ms (4.3 ms through the function). A first text of it joined back to the whole table (158 ms); the plan showed it, and it was mended.
- Someone on the staff: the case and the question say that every record is kept, and the notice that nothing was erased.
- A case whose records are erased can no longer be refused: by the machine, by the table's guard, and without the button.
- *What they asked* says to leave out the name and number, since these words stay.
- The dialogs are fetched once the page is there, so the first press with no signal opens the question; one that could not be fetched says so and leaves the page.
- *Their name and GSTIN on 1 customer, which stays for its other people*, no longer *1 customer record*.
- The letter cut to length ends *We also keep other records*, without a reason that may not be so.
- The rules of the screen that nothing held have a case each, seen to fail: the list read again when a colleague chose, the box that must be ticked, a list that could not be read (`pages.test.tsx`, new), the notice that something waits, the first record *they* may choose and one beyond the twentieth, the words when nothing was asked. Seventeen faults were put into the screens, one at a time, and each failed a case.
- **Not done:** a case for a person we hold nothing on. It needs a subject of a new kind in the table, the contract and the finder, so it is a slice of its own (question 1).

**Found beside the findings**
- A press on *Keep* or *Erase* that failed after an earlier one was saved went back to what the page was read with, not to what was saved: the last question could have counted it wrong. It now goes back to the last choice saved (a case, seen to fail).
- The case's page stood at 189.5 of 189 kB with all this. No limit is raised: what a case says of itself is now drawn on the server (`case-facts.tsx`), as what an erasure tells already was (`erasure-told.tsx`), and the list of choices loads for an erasure in hand alone. It now loads 185.8 kB.
- The pictures showed three faults of words: *(On the customer …* with a capital inside brackets, an open order's rule said three times in one question, and a customer's name twice in its own row. Mended, and the pictures taken and opened again.
- The two faults the lead sent (its note below) are mended, with a third beside them: `command-inputs.ts` gave `privacy.request.item.choose` a `recordId`, and the command takes `recordIds`. `listPrivacyItems` stands in `several-company-reads.ts` under a reason of its own: a definer answers which records are asked about, for a grant over whole companies; a role with only a team's customers would see a teammate's record named as one they may not open, and would miss the names of the other people. No other list or fixture gives either command an input without `seen` or `recordIds`.
- `main` brought `tasks.routed_reason`; the list of point 1 (`PRIVACY_SHARED`) stopped the suite until it had its place there, as a code. None of `main`'s migrations to 0460 redefines a function of this slice, and none of this slice's functions asks for a team.

**Decisions the findings did not settle**
- The asker's copy leaves out the chats and calls of a number the family shares on their own customer too, while erasing a customer that is theirs alone still takes all its chats without asking.
- Choosing several at once is *Keep* only, up to 500 a press.
- An erased case, of the staff too, is answered, never refused.

**For the lead**
1. A case for a person we hold nothing on: a slice of its own?
2. `fix/fu-leave-cancel` adds three keys to `app.privacy_export_records()`: whoever merges second joins the two.
3. A copy that leaves out chats or calls because a number is shared says so neither to the asker nor on the case. One sentence beside *Download the copy* would do it; not built, since no finding asks for it.

**For the prep:** one picture is new (`privacy-before-erasing`) beside the two of the round before (`privacy-choices`, `privacy-waits-for-order`), which changed, as did `privacy-erase-dialog`; each in the three projects.

**Checks**
- On the merge of `main` at `bbf2ef661` (migrations 0461 and 0462): `pnpm typecheck` of every workspace, lint of every folder touched, `format:check`, `copy-lint`, `db:generate` with no change, `db:docs`, `machines:docs`, build and page budget; web's `components/privacy`, `screens` and the case's page 713 passed.
- Before that merge, on the slot's database with the functions put in by hand: `shared-erasure`, `joined-erasure`, `privacy`, `privacy-coverage` 141 passed; db `privacy-items`, `privacy-shared`, `privacy-coverage`, `grants`, `enum-sync` green but for the column above, mended since; domain's state machines 2,150 passed.
- `pnpm test:security` on `b0bdea438`, on a database of its own (54333: all six addresses pointed there; it holds 237 cases and 1,392 users of the suites, and the journeys' database got no row after 10:35 UTC, seven minutes before the suite began): db 3,923 passed; domain 3,503 passed and 20 failed, 19 in `agent-refusals` and 1 in `several-company-reads`, both of them the faults above; it stopped there, before web.
- After they were mended, on the same database: the whole `tests/security` folder of domain (9 files) 262 passed, and the web part 904 passed, 3 skipped. Only test files changed between, so the other files of domain were not run again.
- Unit tests of every workspace, none from the cache: web 3,168 passed and 1 skipped, domain 4,440, contracts 382, db 242, ui 253, tokens 209, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20.
- Journeys on a database made new, desktop light, desktop dark and phone: `privacy.spec.ts` 52 passed, none at a second try, and 52 again after the change of words; `leads` and `chief-briefing` in desktop light 33 passed.
- Pictures opened, each at computer width in light and dark or at phone width: before erasing with an open order and its list open, the choices refused and all made, the last question (with choices, with an order, with neither), erased, what waits, the order still open, what was left erased, the answer, the General Manager's view.

### 24-12-2026, the lead: two faults found on this branch by its neighbour

From `fix/fu-joined-retention`, which stands on this branch: `agent-refusals.test.ts` fails nineteen times, since `privacy.request.erase` needs `seen` and `packages/domain/tests/security/command-inputs.ts` does not give it; and `listPrivacyItems` (`actions/privacy.ts`) is missing from `several-company-reads.ts`. Both belong to this fix round, before its report.

### 24-12-2026, the lead: the first review, into this round

Read whole, with every row of 216 tables before and after. Some may be mended by the second review's round already; each is held against the code as it is now, and the report has a row for each. The rulings:

1. **H1:** *Erase what is left* looks at everything of the person again, not at the first run's list; what came meanwhile is asked about like the rest; the case says "all is erased" only after a look that found nothing. While an order is waited for, the customer's page says that this person is to be erased and that nothing new about them is written beyond what the order needs.
2. **H2:** a record on a number two people have, on whichever lead or customer, is asked about by kind. A number is never a proof of one person when two have it.
3. **H3:** a paper kept with a joined customer is told in what was kept, in the case and in the answer to the person.
4. **M1:** a choice stands for the record as it was read; one that changed since is asked again. **M2 and M3:** a GSTIN always raises the question about the customer; a first name of four letters or more, borne by one side only, raises it too; neither ever proves anything.
5. **L1:** whole words, in audit and import rows too: here, since what it takes is gone for good. **L7:** the counts go with the confirmation (`seen`, as `fix/fu-read-then-done` has it).
6. **L2 to L6** as the reviewer says.

`feat/vs-shell` is on `main` since 17:48: take `main` in before the last suites. Then `report: fu-erase-own fixes`; both reviewers look once more, each at their own.

### 24-12-2026, the lead: one clash with `main` that no conflict shows

`app.privacy_export_records()` here starts from the text before #486 and drops the three keys leave taken back adds to a person's copy (`approvedToDate`, `cancelledAt`, `cancelReason`; `main`'s `0467_fu_leave_cancel_rls.sql`). Join the two bodies when `main` is taken in; `privacy-coverage.test.ts` fails until it is so (found by `fix/fu-joined-retention`).

### 24-12-2026, seat 8 (cloud worktree): the fix round, the first review (lane 860)

Every finding of the first review, set against the code as it then was, with what was done and the test that holds it. SQL is in `0475_fu_erase_own_rls.sql`; suites are `shared-erasure.test.ts` where none is named. "Seen to fail" is on the functions before this round, or, where the case could not be run there, with the fault put back into the function in the database or into the screen.

| | What was done | Held by |
|---|---|---|
| **H1** | One function does both passes: *Erase what is left* runs `app.erase_privacy_subject()` again, and `app.erase_privacy_left()` is gone. It reads everything of the person anew; what was written since goes, or is asked about, by the same rules, before what waited is settled; nothing decided is asked twice. The case is done only when that look found nothing left to ask and no order is waited for. The page asks with the same list, in words of its own, and the last question names what goes. While an order is waited for, each customer of theirs says that somebody asked to be erased and that nothing new is written about them but what the order needs. | "what is written while an order is waited for" (4 cases), "the customer's page while an order is waited for" (2), `privacy-items` (who is told, and who is refused), three cases of the case's page, one of the customer's, the journey. Seen to fail. |
| **H2** | Held already by this round's H1 of the second review: a chat or a call on a number two known people have is *unclear* whatever enquiry it is on. | "a family on one phone" and "on a customer that is not theirs", seen to fail then |
| **H3** | The papers kept with a joined customer the law keeps are counted under `tax_records`, so the case and the letter name them. | "a paper of the asker's that the law keeps", joined (seen to fail) and not joined (it held before) |
| **M1** | A choice is kept with a digest of what the record said, and counts only while it says the same; the digest is emptied at the erasure. The record's words are compared, not `updated_at`: a new day on a task does not ask again. | "a choice about a record that changed since" (2; the first seen to fail, the second guards the other side and cannot) |
| **M2** | The customer's name and GSTIN are asked about whenever there is a GSTIN, or one part of the asker's name in the name. Not where a join shows that the customer was somebody else's. | "a customer's name and GSTIN" (2; the first seen to fail, the second is a guard) |
| **M3** | One part of a name, of four letters or more and borne by one side only, raises the question, never proves. | "one part of a name" (3; the first seen to fail, two are guards: three letters, a part both bear) |
| **L1** | Names are looked for as whole words, together or apart, with or without "ji", in records, audit rows and import rows. | "a short name", seen to fail |
| **L2** | Beside *Keep*, on a record that mentions the person, when others are on the customer: the others can get it when they ask for a copy. | `erasure-choices.test.tsx`, seen to fail both ways |
| **L3** | The read-me of a copy says so when something was left out, a yes or no from the database, never what. | "a copy that leaves something out", seen to fail |
| **L4** | Tasks, chats, calls and notes on enquiries are counted under what was erased; a claim nobody can tell apart that names the asker is told as what may be another's. | "what the answer counts" (seen to fail), `erasure-choices.test.tsx` |
| **L5** | Only a person, a customer, a lead or a site that still held something is counted. | "what the answer counts", seen to fail |
| **L6** | Two cases, since two rules leave a row out: a note and a task on an enquiry an erased person had, and those that name somebody else on the person's own enquiry. | both, each seen to fail with its own rule taken out of the timeline and the tasks |
| **L7** | Held already by H2 of the second review (`seen`, `privacy_erasure_changed`). | the three cases named there |

**What an ordinary shared customer is now asked about: 2 questions before, 5 now.** The office will feel this. Two people of one family name on a farm with a GSTIN; one enquiry and one place saved with the asker; two notes and a task on that enquiry and two on none, one of each naming a first name. Before, only the two notes on no enquiry were asked about, and the note and the task that name the other person went unasked. Now 5: those two, the customer's name and GSTIN, and the note and the task. A customer with no GSTIN whose records name nobody is asked about as before; the family name both bear raises nothing.

**Where the reviews and the rulings differ.** The first review would compare `updated_at` for M1; the words are compared, as the ruling says ("as it was read"). It would count the choices for L7; the whole of what the question showed is compared, as the second review and the lead's answer have it.

**The customer's page belongs to other slices.** The line is `ErasureWaitsLine` (`apps/web/src/components/privacy/erasure-waits-line.tsx`), drawn on the server by the page (`customers/[accountId]/page.tsx`) as the `notice` of `AccountScreen`, which puts it right under its failure message and before the facts, when `erasureWaits` of `Account360Dto` is true. Whoever rebuilds the page carries over that one line. Its words are `privacy.customerWaits`.

**`main`** was taken in at `f5185a817` and again at `63a819c69`, since its migrations then ended at 0473: this slice's are 0474 and 0475. `app.privacy_export_records()` starts from `main`'s text of `0467_fu_leave_cancel_rls.sql`, with its three keys. Every other function this slice redefines was compared with `main`'s last text: none had changed.

**Decisions the findings did not settle**
- What was written since the erasure is looked for on every customer the first pass reached. A customer that was theirs alone and has somebody new on it since is asked about as a shared one.
- While something waits, the request holds the ids of what the first pass reached and kept (`erasure_json.reach`); no query answers it, and it goes when the last order is settled.
- The line on the customer's page names no one and no order: whoever opens the customer, in any company of its own, is told yes or no.
- A note on an enquiry somebody kept by choice, written since, is not asked about again: a small gap, by the same choice.

**Speed.** `EXPLAIN (ANALYZE)`: the customer page's yes or no, `app.customer_erasure_waits()`, over 3,783 requests 1.04 ms (it reads the requests in order; there are few). `app.privacy_shared_records()` for one customer with 2,000 extra notes 2,369 ms, 1,068 ms before this round: about 1.2 ms a note, where a customer has tens.

**The checks**, on `b890c9431` unless said:

| Check | Result |
|---|---|
| Whole security suite once, on new 54333 | db 3,980 passed (124 files); domain 3,752 passed (216 files); web 971 passed, 3 skipped, **2 failed** (81 files), both told below |
| The web suite again after the first was mended | 972 passed, 3 skipped, **1 failed**: the palette's |
| Where the rows landed | all six addresses were 54333's, or the script stops; 54333 holds 4,315 principals after it, 54331 its 97 as before |
| Unit tests of every workspace, forced | passed: domain 4,469, web 3,542 (1 skipped), contracts 382, ui 253, db 249, tokens 218, tally-connector 151 (1 skipped), voice-agent 72, voice 51, copy-lint 20 |
| Journeys on new 54331 | `privacy.spec.ts` in desktop light, desktop dark and phone 53 passed; `customers`, `leads`, `chief-briefing` in desktop light 45 passed |
| Typecheck, lint of the touched folders, `format:check`, copy-lint, build, page budgets, `db:generate` | clean, no change to generate |

- The first journey run failed one case in each project: "Mentions this person" stood twice on a line, as its mark and at the start of the new sentence of L2. The sentence now says only what keeping means. No SQL changed after the suite had begun.
- **The first failure of the suite was this slice's to mend:** `visit-cancelled.test.ts`, new on `main`, erases a customer without saying what was seen, which the command now requires (`privacy_erasure_changed`). It reads the case first now, as the page does, and passes. No conflict showed it.
- **The second is `main`'s own** and known: `actions.test.ts`, "search the palette for a stock reader", asks that no customer at all is found, while the search also finds names spelt alike and a used database is full of random ones (measured on 54333: 117 of 1,000 random six-letter searches find one; it failed in both runs, then passed 12 of 12 alone). Not touched here.
- **Two pages stand close to their limit:** `/admin/privacy/[id]` 188.4 of 189 KB, `/customers/[accountId]` 192.1 of 193 KB. No limit was raised.
- **Pictures opened**, taken by the journeys on this machine: every state of the case's page, its dialogs, the lead refused and the customer's line, each at computer width in light and dark and at phone width. They read right.

**For the prep.** New baselines: `privacy-before-erasing`, `privacy-choices`, `privacy-waits-for-order`; changed: `privacy-erase-dialog`; three projects each. The Linux baselines were not made here.

**Not run:** the whole-repository lint (each touched folder was linted), the end-to-end journeys of other areas, the Linux baselines, the gitleaks scan (it needs Docker).

**Small things seen, not changed**
- "1 of 1 records still needs a choice." reads oddly for a single record.
- After the order is closed the page still says "kept until order … is closed" until *Erase what is left* is pressed.

**Questions for the lead**
1. Should whoever opens the customer see that somebody asked to be erased, as now, or only those who may write there?
2. A person we hold nothing on cannot be a case: a slice of its own?

### 25-12-2026, the lead: the check, the last mends and the way to `main`

**N1, N2, N3 and N4, and the low ones, now;** N1 and N2 with the reviewer's own cases as tests, N1 on two connections. N4 for good: a version, a fingerprint or a mark is never masked as an identity number: it is named in `unmaskedFields`, and one test holds every such field of the product to it (`markOf()` too). N3: when the order an erasure waited for has closed, in either way, whoever holds `privacy.write` in the company is told once, the list marks the case "Can be finished now", and the due day counts from there no longer as overdue without a word.

**Then this branch is made ready, by the same lane:** `origin/main` (with #489 to #491) by a merge commit; its migrations after `main`'s last with their journal times, `pnpm db:generate` finding nothing and `pnpm db:docs`; every function it redefines compared with `main`'s latest text, line by line in the report; typecheck, lint, unit tests, build. The whole suites run on GitHub. `report: fu-erase-own ready`; seat 20 looks at N1, N2 and N4 alone, and then it merges. `fix/fu-lead-asker`, `fix/fu-joined-retention` and `fix/fu-erase-assistants` stand on it and take it from there.

### 25-12-2026, seat 8 (cloud worktree): the last mends, and ready for `main` (lane 1054)

SQL is in `0478_fu_erase_own_rls.sql`; tests are in `shared-erasure.test.ts` where none is named. "Seen to fail" is on the functions or the screen as they were before this round.

| | What was done | Held by |
|---|---|---|
| **N1** | The open orders of the customers in question are locked before the law's list is read (1431 to 1434), as well as where they were (1487). | "an order dispatched at the same moment" (2, on two connections: one order; two orders, one cancelled before). Both seen to fail: the name was empty |
| **N2** | The note's audit row is also found by its own moment: `crm.note.add`, written in one transaction with the note. | "a note chosen to be erased that holds a telephone number", at both looks. Seen to fail: `audit_logs.input_json` still held it |
| **N4** | `seen.version` of `privacy.request.erase` is in `unmaskedFields`, and its schema takes a digest or nothing. **For good:** one test walks the input of every command, those of #491 included, and gives each text field a version, digest or mark (32, 40 or 64 hex, 43 or 44 of base64, as `markOf()` writes): a field that takes one, or is named version, fingerprint, digest, checksum, hash, etag, signature or mark, must be in `unmaskedFields`. A second test shows that it finds one under any name. | `unmasked-fields.test.ts`, 101 passed. Without the line three of its cases fail, the walk and the masker's own among them. No other field was missing |
| **N3** | (1) **The notice** `erasure_ready`, written by the notice scan every five minutes, to everyone active who holds `privacy.write` in the company, once: "An erasure can be finished now", and it opens the case. (2) **The mark:** "Waits for an order" or "Can be finished now" in the list and on the case, and the case's band says so. (3) **The due day:** while an order is waited for a case is not overdue; when one has closed it is due 30 days from then (`requestDueDays`, the named default), never earlier than it was, and the change is in the audit trail. An order taken back from its dispatch puts all three back; a second order that closes tells again. | "when an order an erasure waited for has closed" (5, all seen to fail, for want of the function), `privacy-items.test.ts` (who may run it, and that no one else moves the day; new with the function, so not seen to fail), `privacy-register-screen.test.tsx` (2), `erasure-choices.test.tsx`, `notices.test.ts` (those of the screens seen to fail but one, which guards the other cases), a new journey |
| **The rule no test noticed** | The version holds the order each record waits for: the other person's order alone comes while the question is open. | "an order that comes while the question is open": seen to fail with `l.order_id` taken out of the version in the database, then put back |
| Low: written over | What an erasure leaves of a customer's name and GSTIN and of a site is remembered as a digest (`erasure_json.reach.left`, answered by no query, gone when the last order is settled). One that says something else at the next look is asked about again, by `app.privacy_changed_since()`. | "what was written over while an order is waited for" (2), seen to fail on the functions as they were |
| Low: typed in again | The names of the others are shown at every second look, asked or not. | `erasure-choices.test.tsx`, seen to fail |
| Low: a chat's day | The later of the day its message was sent and the day it reached us. | "a chat taken in late", seen to fail |
| Low: the words | The customer's page says "once an open order is closed". | the journey |

**Found while making it ready, and mended**
- **A clash with #491 that no conflict shows.** Outside production the runner now fails a command that was sent `seen` and never says it checked it (`ctx.heldToPage()`). `erasePrivacyRequest` says so now. `fu-lead-asker` and `fu-joined-retention` get it with this branch.
- **A column `main` added** (#489, `delivery_challans.cancelled_pdf_file_id`) had no place in the list of point 1, and the suite said so. It is kept with its challan, as the first paper is.
- **The three widened checks are added `NOT VALID`** in `0477_fu_erase_own.sql`, as the migrations' rule asks (a widening needs no scan). `privacy_requests.ready_at` has a check of its own, so `main`'s are unchanged.
- **The order page was over its limit: 212.1 of 212 kB, now 210.4.** Nothing of this slice is on it. The kB it gained are not code: the same modules were cut into other chunks, which pack worse, because the case's page changed what the pages share (measured by building with one part at a time put back; `privacy-case-screen.tsx` alone moves it). On `main` it stood 0.3 kB under, so any slice could tip it. So something of its own came off it: the form that records a DCR certificate loads when its button is pressed.
- **That form lost the keyboard's place on closing** (on `main` too: the focus went to the page, not to the button). It goes back to the button now. `record-certificate-button.test.tsx` (3): the focus after Escape and after *Not now*; a slow load shows on the button and opens nothing for someone who has gone elsewhere; a failed load says so and the next press opens it.
- **The case's own page is lighter than on `main`:** its list of choices loads by React's `lazy` in place of `next/dynamic`.

**A clash the prep of `feat/vs-returns` and `feat/vs-stock` meets** (`feat/vs-home-work` changes the file too): `7ad670d47` there makes the same cut. The file (`record-certificate-button.tsx`), the export and what stays in `serial-dcr.tsx` have the same names here, with `main`'s body. Take theirs whole, but for two things: `serial-screen.tsx` here still hands the button a `current` number, and `record-certificate-button.test.tsx` holds this one's words for a failed load (`common.openFailed`), where theirs has `AskedForm`.

**Page weights** (kB, gzip; `main` as built here at `23547e136`):

| Page | `main` | Here | Limit |
|---|---|---|---|
| `/orders/[entityId]/[orderId]` | 211.7 | 210.4 | 212 |
| `/admin/privacy/[id]` | 187.7 | 187.4 | 189 |
| `/admin/privacy` | 189.4 | 189.9 | 192 |
| `/admin/privacy/incidents`, and one incident | 189.8 | 190.9 | 192 |
| Within 1 kB of the limit, all of them on `main` too: `/calling` | 198.6 | 198.6 | 199 |
| `/settings/payment-terms` | 187.6 | 187.6 | 188 |
| `/customers/[accountId]` | 192.4 | 192.4 | 193 |
| `/settings/lead-sources` | 189.4 | 189.4 | 190 |
| `/admin/integrations/tally` | 189.2 | 189.2 | 190 |
| `/admin/teams` | 209.1 | 209.1 | 210 |
| `/converting` | 201.0 | 201.0 | 202 |
| `/inbox` | 191.9 | 192.0 | 193 |

The other 126 pages stand further off; all 139 pass, and no limit was raised.

**The migrations.** `main` was taken in at `23547e136` (#489 to #491) and has not moved since; its last is 0476. This slice's are `0477_fu_erase_own` and `0478_fu_erase_own_rls`, their journal times after it. `pnpm db:generate` finds nothing; `pnpm db:docs` is committed. Both files were run over `main`'s shape in one transaction on 54333, then rolled back: the 745 functions and their rights equal those the suites ran on, and the 2,185 constraints too, but for the words `NOT VALID`.

**Changed since `090a9e74d`**, for `fu-lead-asker` and `fu-joined-retention`, with today's lines:

| Function | Lines | Changed at |
|---|---|---|
| `app.privacy_shared_records` | 223 to 449 | 314 (the chat's day), 328-329 and 340-343 and 380-381 (sites, written over), 434-438 (the customer, written over), 445 |
| `app.privacy_changed_since` | 519 to 523 | new |
| `app.privacy_can_finish` | 530 to 536 | new |
| `app.privacy_erasure_items` | 592 to 710 | 625 (`privacy_can_finish`), 650, 677-678 (the chat's day, written over) |
| `app.erase_privacy_subject` | 1214 to 2057 | 1368-1370 (a comment), 1431-1434 (N1), 1663-1664 (a comment), 1686-1688 (N2), 2029 (`ready_at` emptied), 2036-2045 (`reach` with `request` and `left`) |
| `app.privacy_requests_guard` | 2062 to 2149 | 2093-2094, 2125-2126, 2130-2136 (`ready_at`, `due_on`) |
| `app.notice_erasures_ready` | 2156 to 2193 | new |

**Against `main`'s latest text, line by line.** Eight functions of this slice exist on `main`; the migration that last wrote each is still the one this slice started from, so nothing `main` added is dropped. The 28 others are new.

| Function (`main`'s last) | Lines + and − | What differs |
|---|---|---|
| `activities_append_only` (0142) | +4 −2 | one more exception: a row named by its own id while a person is erased; the header on two lines |
| `copilot_notes_append_only` (0207) | +5 −2 | the same, by the call |
| `audit_logs_append_only` (0142) | +4 −2 | the same |
| `erase_privacy_finance` (0386) | +2 −1 | reminders of the orders handed to it, not only of a whole customer |
| `erase_privacy_projects` (0451) | +25 −9 | five more lists of ids (papers, papers kept, uploads, projects, what waits), each joined by `or` to `main`'s conditions; its old form with six arguments is dropped |
| `privacy_requests_guard` (0367) | +27 −4 | waiting keeps the case open, an erased case is not refused, `erasure_json` may be written again, `ready_at` and `due_on` |
| `privacy_export_records` (0467) | +113 −13 | what is shown to be somebody else's is left out; the three keys of leave taken back stand |
| `erase_privacy_subject` (0451) | +498 −87 | the 87: `main`'s lists by whole customer now also take what is shown to be theirs or was chosen, less what waits; names are found as whole words; what is waited for is written down. Each of `main`'s deletes, blankings and counts has its line here |

**Decisions the findings did not settle**
- The mark in the list comes with the scan, so up to five minutes after the order closed; the case itself knows at once.
- The notice goes to whoever holds the right, not to the one who took the case, as the lead's word has it. It names no person.
- The due day moves for the case as a whole, though a second order may still be open.
- The fields that take a version-like word and are not marks are named in the test with why: the five `textVersion`s of the caller scripts, and the Tally version a connector reports.
- **A small gap, seen, not mended:** a record kept at the first look, then written over and erased at the second, is still told as kept too.

**Speed.** The scan's search of the cases that wait, over 376 requests of a company, 31 waiting: 0.3 ms (`EXPLAIN (ANALYZE)`, a sequential read of a small table); with the look at each one's orders 24 ms, every five minutes.

**The checks**, on 54333, on `f65d052e6`, or on `d5f2de3db`, from which it differs by one helper of `shared-erasure.test.ts`:

| Check | Result |
|---|---|
| Domain, on Postgres: `shared-erasure`, `joined-erasure`, `privacy`, `notifications`, `visit-cancelled`, `queries/privacy`, `privacy-coverage` | 234 passed (106 of them `shared-erasure`), and `shared-erasure` once more on the last commit |
| Database: `privacy-items`, `privacy-shared`, `privacy-coverage`, `privacy`, `notifications`, `field-notices`, `enum-sync`, `grants`, `role-entity-matrix` | 598 passed |
| Unit tests of every workspace, forced | passed: domain 4,552, web 3,716 (1 skipped), contracts 392, ui 275, db 249, tokens 218, tally-connector 151 (1 skipped), voice-agent 72, voice 51, copy-lint 20 |
| Typecheck, the whole lint, `format:check`, copy-lint, build, page weights | clean |
| Journeys: `privacy.spec.ts` in desktop light, desktop dark and phone | 56 passed |
| Journeys: `dispatch-gates.spec.ts` in desktop light, for the certificate form | 27 passed |

**The two journeys that failed first, and why.** "Sees in the list which case can be finished" and the General Manager's "reads the register and a case" failed in all three projects, twice. The suites had left 677 open cases of company 1 in this database; the list shows the 50 due first, and both journeys' cases are due in 30 days, so neither was on the first page. The General Manager does see the cases, with the mark and the day: the page of the failed run lists 50 of them, some reading "Waits for an order". With the suites' cases closed by hand in the database, and nothing else changed, all 56 pass. My first try at closing them missed them, hence the second failure. `fu-lead-asker`'s same failure has the same signs on a database the suites used; I did not look into it there. A fresh database, as GitHub has, holds five.

**For the prep: pictures.** New: `privacy-before-erasing`, `privacy-choices`, `privacy-waits-for-order`, `privacy-can-finish`; changed: `privacy-erase-dialog`; each in the three projects. **The journeys on GitHub fail until their Linux baselines are made.** None was made here.

**Pictures opened**, taken here: `privacy-can-finish` in light, dark and phone, `privacy-waits-for-order` in light and phone, `serial-dcr` in light. They read right. The mark in the list was not opened as a picture: the journey reads it, and checks it for accessibility.

**Not run:** the whole security suite (GitHub's), journeys of other areas but `dispatch-gates`, the gitleaks scan (it needs Docker).

### 25-12-2026, the lead: the last look is in

It may merge. The kept note's row is mended with seat 20's lines, but the match by words stays for every other command, so nothing it covered is lost; the case "both say the same" is in `shared-erasure.test.ts` and runs on GitHub first. The refusal list sent `seen.version` as `v1`, which the schema refuses now: it sends a digest.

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

### Review 2 (seat 15, lane 836)
24-12-2026, Opus 5.6 at high, on `30b1a08a0`. The built app on a database of its own, driven as the Executive at 1280 and 390 px wide, with people and records made up for it. **Three high findings stand before the merge.** All are confirmed unless a line says otherwise; *slice* is what this branch adds, *main* what was so before it. SQL lines are of `packages/db/migrations/0456_fu_erase_own_rls.sql`; screens are in `apps/web/src/components/privacy/`.

#### High
| # | Where | What happens, to whom, and how to see it | Smallest fix |
|---|---|---|---|
| H1 | `app.privacy_shared_records()`, `thread` (205-210) and the call's line (296-300); *slice* (the rule), the loss itself also *main* | **A family on one phone: the other person's messages and recording go unasked, and the asker's copy hands them over.** A number two people have gives no answer, which is right, but the code then falls back to the chat's lead. A lead is no sign of who wrote: `app.whatsapp_match_thread()` puts every chat on the customer's newest open lead. Tried: Lakshmi Bai typed in with a lead, Gopal Lal on the same number, one chat with "Gopal here, please send my bill for the shop". The case asked about the customer's name only; with *Keep* pressed it erased "2 WhatsApp messages", the recording and its notes, and took the number off the chat. A case to see their records gives Lakshmi Gopal's words (`messages` of her copy; his own is empty). The suite's "a family on one phone" passes because its chat has no lead | A number that somebody else still known has too makes a chat or a call `unclear`, with no later proof looked at. Tell "several" from "nobody" in `privacy_whose()`. Add the lead to the two tests |
| H2 | `ErasePrivacyRequestInput` (`confirm` only), `erasure-section.tsx`, `privacy-dialogs.tsx` `EraseDialog`; *slice* | **The last question can say *keep* over a record that is then erased.** Two tabs, or two Executives on one case. Tab 1 has the question open: "You chose to keep: the customer's name, 1 enquiry, 2 notes, 1 paper, and 1 file." Tab 2 changes one of the notes to *Erase*. Tab 1 ticks the box and presses: the note is gone, for good, with no word of it | Send with `confirm` what the question counted (or the choices), and refuse when it is not what is saved, with a sentence that asks them to look again; refresh the list |
| H3 | `v_wait_accounts` (1030) leaves out `v_renamed`, and so `v_wait_documents` (1043) too; *slice* | **An open order changes its buyer.** Prabhu Dayal and Kamla Devi are on a customer called Prabhu Dayal, with his confirmed order. *Erase* on the customer's name, and the page of that order at once says "Kamla Devi"; the GSTIN would go with it, and so did his identity paper, which waits for a person alone. A proforma made now prints her name (`app.proforma_for_print()` reads the customer's name and GSTIN as they are). The question had said "What an open order still needs stays until that order is closed", and for a person alone on the customer the name does wait (tried). By the code the same happens under the other person's own open order | A chosen customer name waits, as `v_own` does, for every open order of that customer, whoever's it is, and its papers with it. Until then the row says that an order is open |

#### Medium
| # | Where | What happens | Smallest fix |
|---|---|---|---|
| M1 | `kept.customer`, `kept.sites`, `kept.documents` with `may_be_others` (`use-answer-draft.ts`, `erasure-section.tsx`); *slice* | **The letter says things that are not so.** On a customer with no order and no project, it reads "The customer's name, GSTIN and billing state, which the kept orders, projects, warranty claims, loans or products name: we could not tell whether they are yours…" and "Papers filed for the customer's projects: we could not tell…". A kept site reads "The sites named on the kept orders…" by the same rule. The page says the same | For `may_be_others` use words of their own: the customer's name, site addresses, papers |
| M2 | case page and `EraseDialog`; *main*, and this slice's dialog is where it would be seen | **A wrong person cannot be seen before the press.** Two people called Suresh Kumar: the finder tells them apart by the last digits, and from there the case and the question both say only "Suresh Kumar". It happened in this review: the wrong one of two Bhanwar Singhs was erased, and nothing had looked odd | The case and the last question say the customer and "phone ending 0021", as the finder does |
| M3 | `erasure-choices.tsx`; *slice* | **What goes without being asked is never shown.** For Ramesh Meena, 9 records were asked about; his enquiry with its consumer number and bill, a note, a task, a site, a chat and a recording went as well. Before the press the page says only "every record we can tell is theirs"; counts come after. A wrong join or a wrong proof cannot be noticed in time. A person typed in twice, or a father and son of one name on one phone, is first told afterwards, as "2 people's names and emails" (*main*) | A line of counts by kind, from `privacy_shared_records()` where `whose = 'asker'`, over the list and in the question, with "typed in twice" when it is so |
| M4 | `Row` in `erasure-choices.tsx`; `privacy/items.ts`; *slice* | **The line over each record reads as its author.** It is the customer's name, which on these customers is often the asker's: "24-12-2026 Ramesh Meena / Sunita Devi wants the invoice in her own name". The other people of the customer are named nowhere, though *Erase* on the name says the customer "is then named after its other people". An enquiry says only "Farmer Pumps", with a link to the customer: nothing to choose by | Say "On the customer Ramesh Meena"; name the other people once, over the list; give an enquiry its owner and a link to it |
| M5 | `choose()`, `onFailed` in `erasure-choices.tsx`; *slice* | **No signal: one press on *Keep* or *Erase* and the page is gone.** The browser's own "no internet" page takes its place, since a failed save calls `router.refresh()`, which leaves for the address when it cannot be read. The sentence meant for that record is never seen. Choices saved before are safe after a reload | Do not refresh after a failed save: put the choice back from `item.choice`, as it does already, and show the sentence |
| M6 | the last question; *main*, sharper with what waits | **After the press nobody can send the answer.** Phone, email and address are gone, the page says "Details erased", and only then may the answer be written. With an open order that can be months later. No sentence says so | In the question: "Write down where to send the answer first. Their phone, email and address are gone after this." |
| M7 | `erasure-section.tsx`; *slice* | **An open order is not named before the press**, though it decides whether to go on: their phone number goes at once, so whoever delivers has no number. "What an open order still needs stays" does not hold for it. Then the case has one button, *Erase what is left*, and can be neither answered nor refused | Name the open orders on the case before the erasure, and say that the phone number goes now |
| M8 | the suites; *slice* | **Rules nothing holds.** See "The tests' own strength": 17 faults in the SQL passed these suites | A case for each, first those that protect the other person |

#### Low
- **A record added while the question is open** (*slice*): the press is refused with "Choose Erase or Keep for each record on this case", and the page behind still says "You have chosen for every record." until it is reloaded. Refresh on `privacy_erasure_choices_missing`.
- **Focus** (*slice*, and *main* for the first): after *Erase records*, after *Erase what is left* and after the last *Show more*, the focus is on the page's body, so a keyboard user starts again at the menu. Give it to the section's heading, or to the first new record.
- **What grows** (*slice*): each choice classifies every record of the customer again, twice. With 2,000 notes the list took 0.9 s and each press 1.4 to 1.6 s, one after another. There is no way to choose for a whole kind, so a dealer's customer is hundreds of presses. `erase_privacy_left()` (1605) and the rows for a shared customer (1139, *main* too) read the whole audit trail, since they leave out `input_json ? 'accountId'` and the aggregate's type, which the indexes need: 0.27 s and 0.67 s with 1,000,000 rows, rising with it, under a limit of 30 s a statement.
- **Someone on the staff** (*main*): the question says "Their name, email, phone numbers, notes… are erased in every company", and the notice "Their records are erased."; then "Nothing could be erased". The letter is right.
- **An erased case can still be refused** (*main*): "We could not confirm who you are." was accepted after the erasure.
- **The case itself keeps their words** (*main*): "What they asked" held the name and number typed there, the one place left in the database for that person. Neither the page nor the letter says so. The box could say to leave out the name and number.
- **Nobody found** (*main*): a case cannot be logged for a person we hold nothing on, so the request and its answer leave no trace.
- **No signal at the first press of *Erase their records*** (*main*): the page becomes "Something went wrong on our side", since the dialog was still to load. No signal at *Erase records* is right: the question stays, and the next press works.
- **"1 customer record" erased** (*slice*) stands above "The customer this person was on… stays", when only its name went.
- **The letter cut to length** (*slice*) ends "other records that the law asks us to keep", which is not so of job costs or of what may be another person's. By reading.

#### The tests' own strength
Faults put into the slice's functions in the database, unrelated ones together to save runs, each put back afterwards; those not caught all passed together with every suite green, but the last, run alone, so none hid another: `shared-erasure`, `joined-erasure`, `privacy`, `privacy-coverage` and `privacy-items` (114 cases, green without a fault).
- **Caught:** a choice about another company's record; the chat handed to the person who stays; what waits for a site; the asker's import rows on a shared customer; the day a join brought someone; the step that saved a record with its person; a customer an earlier case blanked.
- **Not caught, of what protects the other person or the law:** a site other work stands at (`held`); a site on somebody else's lead; a lead with somebody else's chat or call on it; a longer name taken out first, so "Ram Kumar" reads as "Ram"; a number somebody of another customer has too; what is left of a case keeping a site a project or a warranty claim stands on; a site that waits for the next order; the import rows of the customer's other people, blanked with the asker's.
- **Not caught, of what should go or be told:** the audit rows blanked by *Erase what is left*; the audit rows that hold the erased GSTIN; the notices to staff about a shared customer's tasks; the Co-pilot's notes with no call; an order known only by its lead; an upload that came by WhatsApp asked about twice; a claim of theirs told as kept; a customer with products marked anonymised.
- **A test that cannot fail:** "holds no chat or call on a number the family shares" (`shared-erasure.test.ts`, 1195). Its call never makes a row of `calls`, so the copy of a person alone on their number has no call either.
- **The screen** (12 faults, the unit tests of `components/privacy`, `screens` and `app`, 46 cases; none failed). By reading, the journeys hold four: *Mark answered* and *Refuse* while something waits, the words of *Erase what is left*, the choices named in the question. Nothing holds: the list read again when a colleague chose, the box that must be ticked, a list that could not be read shown as empty, the notice that something waits, the first record *they* may choose, a first record beyond the twentieth, and the wording when nothing was asked.

#### Sound
- What the page says is erased was erased, in every text, list and JSON column of the database: for one alone on the customer, one typed in twice, one joined and one with an order later cancelled, but for "What they asked" above and what the lead left to a slice of its own (our own WhatsApp words).
- The other person's own chat, call, enquiry, note and site stayed, but in H1; both companies' pages of the customer show her alone.
- The whole case by keyboard: each record reached, chosen by space and arrows, kept through the saves, the question opened and left with the focus back on its button. On a phone nothing runs past the edge, and *Keep* and *Erase* are easy to press.
- *Erase their records* too soon goes to the first record without a choice and says so there. An erasure by lead is refused with a sentence that says what to do. A stale tab that chooses after the erasure changes nothing. *Erase what is left* before the order closes says why not.
- The definers check the permission and the company, set the search path and are closed to `public`; the new table has its policy, its place in the lists and no way to write around the definers.

#### Not checked
Dark; the two new pictures against their Linux baselines; an erasure with real file bytes; the letter of a customer with a finished subsidy project; a screen reader; the ZIP of a copy itself (its records were read as the worker gets them). The whole suites were not run again: no code changed after the builder's last run of them but the name on a case. A second person on a case was the same Executive in another tab.

### The check after the fixes (seat 20, lane 949)
24-12-2026, Opus 5.6 at high, on `090a9e74d`, on this branch's own database (54331), by scripts through the real commands. SQL lines are of `0475_fu_erase_own_rls.sql`.

**May it go to the prep? No. Two High block it (N1, N2), and N4 goes with them, since it fails the suite now and then. Each is mended by about one line, and each mend was tried.** All else of both reviews that can be seen without a browser is mended. After the three mends, with a test for each, it may go; no third full review is needed, only those three looked at.

#### New, High
| # | Where | What happens, to whom, how seen | Smallest fix |
|---|---|---|---|
| N1 | 1400, before the lock at 1451; used at 1458 | **An order dispatched at the same moment loses its buyer's name and GSTIN for good.** The function reads which customers the law keeps, then waits for the orders' lock, then reads the orders anew. An order whose dispatch commits during that wait is no longer open, so its customer waits for nothing, and is not in the older list of kept ones either. Two connections: one sets the order dispatched and commits after 1.5 s, the other erases from 0.5 s on. After it the customer's name is empty and its GSTIN null, while the case tells "orders, quotes and sites kept for tax" and no customer. The same at the second look, with two orders, one closed and the other being dispatched. Rare, but nothing brings the name back, and the invoice has none. A proforma or a first payment committing in that wait goes the same way (read, not run). *Came with this fix round*: before it, the list was read after the lock. On `main` (`0451`, read) the function locks no order and waits for none, so there any order not yet dispatched loses the name without a race; this slice is what promises better | Take the open orders' lock (1451, for `app.privacy_open_orders()` of the same customers) just before line 1400 as well. Tried: both runs keep the name and GSTIN, and the first tells "customer: tax_records" |
| N2 | 1650 | **An erased note stays readable in the audit trail when it holds a telephone number.** The note's audit row is found by equal words, but the audit trail writes long numbers masked, so the words never match. Row before and after, at the second look: the note is deleted, and its row still reads `{"body":"Ammcea Quillfdndefgc on +********5725 is ill"}`; the note beside it with no number became `{"body":"removed"}`. At the first look the asker's full name saves the row; a note with a number and no full name ("Call 98… after the rain, his wife is ill") stays there too, as does one with anybody's number. At the second look the name helps no more, since it is gone by then. It touches the notes on a customer others share that hang on no enquiry and were chosen to be erased: the most ordinary note there is. The case and the letter say "The record of who did what, without personal details", and a second case for the same person is refused, so nothing mends it later. *This slice's*: on `main` no note of a shared customer is erased, and on a customer erased whole every row goes by the customer's id, there and here | Find the row by its own moment too: add `or (x.command = 'crm.note.add' and x.created_at = n.created_at)`; both are written in one transaction. Tried: of ten notes in both looks no word is left |

#### New, Medium
| # | Where | What happens | Smallest fix |
|---|---|---|---|
| N4 | `packages/domain/src/commands/privacy/requests.ts`, `erasePrivacyRequest`; `seen.version` | **About one case in a thousand can never be erased, and is told something untrue.** The version is a digest of 32 letters and digits. The command runner masks whatever looks like an Aadhaar number in a command's input, and some digests hold twelve such digits in a row: one that ends in them arrives with eight of them as X, no longer equals the database's, and the press is refused with "Something on this case changed while the question was open". Nothing had; reading the case again gives the same version and the same refusal, until something on the customer happens to change. Seen three ways: by chance in one of my suite runs ("keeps the name for good when the law comes to keep the order", 1 failed of 154), by chance in a loop of the same case, and by the masking alone (290 of 300,000 digests). The suite presses often enough to fail by it now and then, in CI too. *This slice's* | `unmaskedFields: ['seen.version']` on the command, and its line where SECURITY §5 lists such fields. Tried on the masking: the version arrives whole and a number elsewhere in the input is still masked. The lead: `fix/fu-read-then-done` has a `seen` as well; the same look there |
| N3 | no code; `admin-privacy.md` says "Then open the case again" | **Nobody learns that the order has closed.** The second look is started by a person alone: whoever holds `privacy.write` (the Executive) and presses *Erase what is left*. No notice, no job and no mark on the list says that a case can now be finished; only the due day's *overdue* shows, and that says the same for an order still open. Until somebody remembers, the name, GSTIN, site, papers and what was written since stay, and the customer's page goes on saying "once their open order is closed". Order that never closes: the case stays open and overdue, for ever | A notice to the one who handles the case when the last or any waited order closes; or, smaller, a line in the list of cases: "Its order is closed: erase what is left". A slice of its own is enough |

#### New, Low
- **What was written over, not written new, is not looked at again** (648, by the day a record was made). On a shared customer, while the order is waited for: the customer renamed to the asker's name, or the other person's site address given the asker's name. Both stay, unasked and untold, with their audit rows (tried). A renamed customer is the likelier; ask about `customer` again when its name or GSTIN holds a part of it, or compare `updated_at`.
- **A person typed in again on the customer while it waits** is "somebody else" to the second look: the customer is called by that name and stays "for its other people" (tried by SQL; I found no command that puts a second person on a customer: a new enquiry makes a customer of its own). The names of the others are on the page only when something is asked. Show them always at the second look.
- **A WhatsApp chat counts by the day its message was sent, not received** (377): one sent before the erasure and taken in after it is neither asked about nor told, if its number is nobody's (tried by SQL; hardly reachable, since such a chat gets no customer by itself). Use the later of the two days.
- **"Their open order"** on the customer's page is untrue when the name waits for the other person's order, and when it has closed. "an open order" is true in both.

#### The first review, each by the way it was found
| | Now |
|---|---|
| H1 | **Mended**, but for N2's audit rows. Written while an order was waited for: notes, a file, a paper, a site, an enquiry, a passed-on note, a call, a chat. Alone on the customer all of it went, unasked and counted; shared, each was asked about once, *erase* took it and *keep* told it. A note, task or answer on the erased enquiry, a new enquiry on a customer erased whole and a new name for the erased person are refused |
| H2 | **Mended**: nine forms: on a number two people have, on the asker's, another's and no enquiry, the chat and the call are asked about each time, and kept, nothing was lost; on a number theirs alone they go |
| H3 | **Mended**: joined as alone, "documents: tax records" is told |
| M1 | **Mended**: a changed site and chat lost their choice; the erasure was refused |
| M2, M3 | **Mended**: a GSTIN alone, a part of the name, and a first name each way raise the question |
| L1 | **Mended**: "Ali" blanked no row of "Vaishali" or "quality" |
| L2, L3, L4, L6 | **Mended**: the sentence, `leftOut`, the counts and the claim, two tests (all read; the counts and `leftOut` run too) |
| L5 | **Mended**: a second case counts nothing, and while the first waits it waits with it and cannot be answered |
| L7 | **Mended**: `seen`, but for N4 |

**Review 2 (seat 15), by data:** H1 mended (as H2 above). H2 mended: a changed choice, a new person, a new order, a new note and no `seen` at all were each refused with nothing erased. H3 mended: the name waited for the other person's order, went when it was cancelled (the customer then bears the one who stays, no GSTIN), and stayed, told for tax, when it was dispatched. M1, M3, M4 and M7 mended in what the page is given; M8's cases are in the suite; an erased case can be neither refused nor answered early. M2, M5, M6 and the Lows on focus and layout: read only.

#### Waiting for an order, the rest
- Two orders, one closed after the other: the look settles what the first held, and what is still needed moves to the second; nothing is asked twice. Both open: refused, "still under way". A new order made meanwhile is waited for as well, the other person's at the asker's site too (the site alone waits).
- Cancelled: all goes. Dispatched: name, site, quote, order and papers stay, told for tax. Dispatched and taken back before the look: it waits again.
- Two connections: the order's cancelling uncommitted when the look begins, or when the first erasure does (it is waited for, right end); two looks at once (the second is told it is done); a note not yet committed (the look is refused as changed, nothing lost); a join, an undoing, a choice and a refusal beside an erasure (as in the first review, right each time). No deadlock. N1 is the one that ends wrong.
- Stopped before its commit: not one row of any table had changed, and the next look finished.
- Another company's note is asked about there; one who works in one company alone sees its kind only and cannot finish.

#### The whole database, before and after
226 tables of every schema, each row as text, the partitioned ones whole; two and three people on joined customers, with two orders and with none, *erase* and *keep*. With no telephone number in a loose note (N2), of the erased person there stay: what the case tells; the raw WhatsApp delivery in `webhook_inbox`, until its purge; and our own message to them, "Namaste <name>", in `whatsapp_messages`. The last two stand on `main` too; the message is told nowhere and deserves a line under what is kept. The search columns, notices, events, traces and stored names were clean. The other way: every changed row was compared; of the other two people nothing changed but `erasure_reached_at`, the person off their customer, and the records chosen to go.

#### The words against the data
The case, its waits, what was erased and kept, and the letter were drawn from the real components in five states (before; waiting for two; one closed; waiting for one; done) beside counts of the rows. They agree, but for "without personal details" (N2), a name lost untold (N1) and the Low above. The help page is true; the letter cannot be sent while anything waits.

#### Against `main`
- The eight functions that exist there were compared with its last text: only this slice's lines differ, and the three keys of leave taken back are in the copy. The new ones all have `search_path = ''`; every helper is closed to `app_user`; the definers check their right in the body and refuse nulls, no context, another company and every role but the Executive's (19 roles; `customer_erasure_waits()` answers yes or no to those who read customers). The new table is forced and written by no role.
- **`main` has moved since:** #489 brought its own 0474 to 0476, so this slice's two must be renumbered to come after them, and its snapshots and journal made again. It redefines none of these functions. Conflicts: the journal, two snapshots, `05-database.md`, the dictionary and the ERD.

#### Rules broken on purpose
On the base: 154 in `shared-erasure`, `joined-erasure` and `privacy`, 12 in `privacy-items` and `privacy-shared`, all pass. One rule at a time in the database, then put back; at the end all 742 functions equal those of before.

| Broken | Noticed |
|---|---|
| What was written since may be the erased person's too (`privacy_whose_then`) | yes, 1 |
| A name chosen to go waits for the order | yes, 3 |
| A choice counts only while the record says the same | yes, 1 |
| Nothing is done while every order is open | yes, 3 |
| A part of a name is a whole word (`privacy_name_pattern`) | yes, 1 |
| What was decided is not asked twice | yes, 9 |
| **The version holds the order each record waits for, and its words** (`privacy_erasure_items`, last lines) | **no**: a case where only the other person's order comes while the question is open is missing (the rule works, tried) |

An eighth, the customer page's `erased_at is not null`, changed nothing that can be seen: without `reach` the answer is no anyway. Its run is the one that failed by N4.

#### Not checked
What only a browser shows: focus, layout, the page read again after a refusal, the dialogs' order, the help page as drawn. Visits offered, surveys, loans, payments and import rows in the comparison of every row (the suite has them; I made none). `main`'s function was read, not run. The speed was not measured again. Whole suites, lint and typecheck: the builder's, not run again; only the slice's own five files were.

### The last look at N1, N2 and N4 (25-12-2026, seat 20, lane 1055, Opus 5.6 at high)

**May it merge: yes.** N1 and N4 are mended. N2 is mended as far as the erased note goes: no word of one is left. Its other half does not hold in two narrow cases: the trail row of a note that was **kept** loses its words when the note was written in the same transaction as an erased one, which no command does, or has exactly the same words. Low, below, with a fix of three lines that I ran. No open High or Medium in what I looked at.

Looked at: `327f5eba4`, on the new database of 54331. `00c3ae4ce` (blank pictures) came in meanwhile and touches none of it.

#### N1: mended

Two connections, the second begun 0.4 to 0.5 s after the first, which held its transaction open for 1.2 s. The dispatch and the proforma are the one statement each writes. The payment is `app.recon_link()`'s locks in its order, typed by hand. The cancelling is the command itself.

| | It first, the erasure waits | The erasure first, it waits |
|---|---|---|
| Dispatch | name and GSTIN stay, `customer: tax_records` told | they stay and wait for the order; the next look keeps and tells them |
| Proforma | the same | the same |
| First payment | second look: the same. First look: refused with `privacy_erasure_changed`, nothing written; asked again, they stay and are told | the same |
| `sales.order.cancel` | the name goes, as it should | it waits; goes at the next look |

Dispatch, proforma and payment: at the first look and at the second, of two orders with one closed before. After a proforma or a payment, cancelling the order changes nothing: the name stays.

**The order of the locks** in `app.erase_privacy_subject` (`0478_fu_erase_own_rls.sql`): the case, customers (1335), enquiries (1345), people (1346), the shared customers' enquiries (1416), **open orders (1434, the new one)**, chats (1461), all their orders (1487). Several rows of a kind go by id.

- **Dispatch** takes the order, then the dispatch. **Cancelling** takes the order, then its holds, then the quote, which the erasure touches only after the order. No deadlock: 16 pairs begun within 42 ms of each other all ended well.
- **A second erasure, a join, an undoing** take the case or the customers first, as this one does, so they wait there. The 14 pairs of the first review ran again, with two people of one customer that has an open order, and a join beside an erasure with one, in both orders: no deadlock.
- **One deadlock, Low, not from the new lock.** Matching a payment holds the order, then needs the customer for its foreign key; the erasure holds the customer and wants the order. Run, with the payment held up between its two steps: Postgres ends one of them, the erasure (`concurrent_change`) or the payment. Nothing is half done, and the erasure asked again kept and told the name. The lock at 1487 crossed it already, and a join crosses it on `main` (read). Opening a project from an order takes the same two in the same order (read). In life the window is one short function. Whether the matching tries again by itself I did not check.

#### N2: mended for the erased note

Ten notes at each look: the asker's number with and without the country code, somebody else's, two numbers in one, the other person's number, an e-mail address, the name, name and number, and one with none. All erased: **no word of any in the audit trail**. The rows of four notes kept on that customer, two of them with a number, and of one on another customer were compared whole: 5 of 5 unchanged, at both looks.

**Low, this slice's: the row of a kept note loses its words** (lines 1686 to 1688). The note itself stays; its audit row then says "removed" for the words and the company, for good.
- *Written in the same instant* on the same customer (five notes added in one transaction): the rows of both kept notes there were changed, at both looks; the one on another customer was not. Each command has a transaction of its own and only `crm.note.add` writes notes, so today it takes two people in the same microsecond.
- *The same words* ("No answer" twice, one erased, one kept): both rows changed. This can happen in ordinary use. It comes from the match by words, which stood before this round; I had not seen it.
- *The smallest fix, run at both looks:* the row must be the note's own in moment **and** words, with what the trail hides standing for anything. All ten notes still left nothing, and every kept row stayed whole in both cases. In place of 1687 and 1688, followed by three closing brackets and the semicolon:

```sql
and x.command = 'crm.note.add' and x.created_at = n.created_at
and n.body like pg_catalog.regexp_replace(pg_catalog.regexp_replace(
      x.input_json ->> 'body', '([\\%_])', '\\\1', 'g'), '[*]+', '%', 'g')
```

#### N4: mended

- The bad digest of the check goes through the masker whole with the command's own list, and is altered without it. An Aadhaar-shaped number typed in four other places of the same input is masked in each. The schema refuses anything but a digest or nothing as the version.
- End to end: I looked for real cases whose version holds such a number, and found two. Each was refused with `privacy_erasure_changed` by the command without the line, and erased by the command as it stands.
- `unmasked-fields.test.ts` knows the field, by name and by its walk over every command.

#### The function after the renumbering

- Against my last text, `app.erase_privacy_subject` differs in six places: the lock (N1), the moment (N2), `ready_at` emptied (N3), `reach` with `request` and `left` (the Low on what is written over), and two comments. Nothing else.
- Against `main` (none of its commits is missing here): its last text of the function is still 0451, −87 and +498, the counts the builder gives. The eight functions this slice redefines start from `main`'s latest, and `privacy_export_records` keeps the lines on leave taken back (0467).

#### Each mend taken out

`shared-erasure.test.ts` passes whole (106), `unmasked-fields.test.ts` too (101).

| Taken out | Seen to fail |
|---|---|
| The lock at 1433 and 1434 | 2: both of "an order dispatched at the same moment" |
| The match by moment | 1: "leaves no word of it in the audit trail, before an order closes or after" |
| `unmaskedFields` | 3 of `unmasked-fields.test.ts`: the examples, the walk, and the field left whole |

The first two in this database only, the third in memory as the file was loaded, so no code changed. Put back: all 745 functions are as they were before.

#### Not checked
A dispatch by its own commands, with stock (its locks were read); the matching of a Tally receipt by its own command; anything in a browser; the whole suites. N3, the Lows, the certificate form and the page weights were not this look's.
