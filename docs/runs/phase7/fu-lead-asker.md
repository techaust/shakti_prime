# A lead knows which person asked

| | |
|---|---|
| Branch | `fix/fu-lead-asker` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every way a lead is made, and whose data it is |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026; the brief drafted on seat 6 (lane 758), Opus 5.6 at high, 23-12-2026; the early check built on seat 16 (lane 869) and the rest on seat 16 (lane 943), Opus 5.6 at high, 24-12-2026; the fix round on seat 8, Opus 5.6 at high, 24-12-2026; the data mends on seat 10 (lane 1167), Opus 5.6 at high, 25-12-2026 |
| State | step 1 of the last round (the data mends) is reported; step 2 (the join with the leads, and the pages) waits for the lead's word |
| Next step | seat 11 looks at the data mends once more; then step 2 |

## Brief
Found by `fu-erase-own` (its second question): a lead names its customer and not the person of the customer who asked. When several people are on one customer, an erasure or a copy of somebody's data cannot tell whose a lead is, and a caller cannot tell whom to ask for. It is cheapest before the first real lead.

**Read as evidence:** `main` at `e5d2ea37d`, `fix/fu-erase-own` at `cbfa7f3ce` ("the erasure branch"). Line numbers move and migrations are renumbered: find a function by its name and start from its latest text. Short paths: `commands/`, `crm/`, `imports/`, `queries/`, `sales/` are under `packages/domain/src/`; `0178` is `packages/db/migrations/0178_lead_ingest_rls.sql`. **(lead to confirm)** marks each choice the outline left open; each stands as recommended unless the lead changes it.

**Needs, on `main` first:**

| Slice | Why |
|---|---|
| `fix/fu-erase-own`, with `fix/fu-joined-customers` inside it | it redefines the erasure, the copy, the join and its undo, and brings `app.privacy_shared_records()` |
| `fix/fu-teams` | it holds the latest `app.ingest_lead_write()` and changes `createLead` and `commitLeadBatch` |
| `fix/fu-visit-cancelled`, after `fix/fu-visits-end` | only for point 6: it makes `app.whatsapp_customer_chat()`, the one place that chooses a chat for a milestone message |

Points 1 to 4 can be built before the third is in. If point 6 still waits when the rest is done, report `done` without it and say so.

### What is true today
**Three statements make every lead.** Searched in all the TypeScript, the migrations and, on a migrated database, `pg_proc`:

| The statement | Who comes through it | The person it knows at that moment |
|---|---|---|
| `commands/crm/create-lead.ts:311` | New lead and walk-in (`apps/web/src/actions/crm.ts:122`, by `crm.enquiry.take`, `take-enquiry.ts:41`); an import row that goes alone (`commands/imports/commit-job.ts:615`) | A new customer: the contact it has just made (`:258`). A known one (`existingAccountId`): nobody; it takes the contact with the role Owner (`:198`, `customerOwner`, `crm/repeat-enquiry.ts:115`). No screen sends `existingAccountId` yet; `vs-customers` will |
| `imports/commit-leads.ts:278` | An import batch | Always the contact it has just made (`:185`, `:230`) |
| `app.ingest_lead_write()`, `0178:635` | In `apps/web/src/`: a website key (`ingest/routes.ts:167`), Meta and Google forms (`workers/webhooks/lead-forms.ts:118`), a first WhatsApp message (`workers/webhooks/whatsapp.ts:439`). And a missed call (`commands/calls/inbound-calls.ts:200`) | A new customer: the contact it has just made (`0178:610` on). A known number: the number and perhaps a name. `app.ingest_customer()` (`0178:322`) then takes the Owner, else the lowest id, among those who hold the number, and never looks at the name |

- **No other way exists.** An IVR call makes no lead: the person rung makes it on the form. No assistant can make one: `crm.lead.create` also asks for `crm.account.write` (`create-lead.ts:109`), which no agent's role holds. Voice and the field app have no such command. A routed enquiry is an Inbox item; the colleague then uses the form. A join and its undo move leads, they make none.
- **A repeat enquiry makes no lead:** it joins the open one (`crm/repeat-enquiry.ts:184`, `attachEnquiry`; mode `attach` in `0178`). Its timeline row does not say who asked again (`:243`, `0178:676`).
- **Several people on one customer come only from a join today:** the four places that write `account_contacts` (`create-lead.ts:265`, `commit-leads.ts:239`, `commit-accounts.ts:162`, `0178:620`) each write the first person of a new customer. `vs-customers` adds `crm.contact.add`, and then it is an everyday thing.
- **What moves or removes a person:** `app.merge_customers()` moves the people, then the leads; `app.unmerge_customers()` moves the leads back, then the people; `app.erase_privacy_subject()` blanks the person and takes them off a customer others share. `app.merge_leads()` touches no person. The retention job blanks a person and leaves the links. Nothing deletes a contact.
- **An erasure tells a lead's person** only by the customer it had before a join, or by having been saved in the same moment (`lead_shown` in `app.privacy_shared_records()`, the erasure branch).

**Who chooses a person of a customer today, and by what rule:**

| Where | Rule today | Here |
|---|---|---|
| Call queue (`queries/calls/call-queue.ts:293`), call bar (`:352`), number shown (`:477`), dial plan (`queries/calls/dial-plan.ts:38`) | the Owner and their main number. The person's name is sent (`:430`) and no screen shows it | point 5 |
| Leads list, with its number to press (`queries/crm/list-leads.ts:235`) | the same | point 5 |
| The lead's page (`leadCustomer()` in `queries/crm/lead-parts.ts`, on `feat/vs-leads`) | the same | point 5 |
| A quote on WhatsApp (`sales/quote-whatsapp.ts:35`) | the customer's chat with the newest message from them, whoever's it is | point 6 |
| Visit, order, dispatch and handover messages (`app.whatsapp_queue_milestone()`) | the chat it is given, else the same | point 6 |
| Payment reminders (`app.payment_reminder_queue()`), papers asked for (`app.documents_request_route()`) | the chat with the newest message from the customer | stays: they are about the order or the project |
| The language a lead is handed over by (`app.handover_lead_facts()`, `commands/crm/reassign-all.ts:69`) | the Owner, else the oldest | stays (lead to confirm) |
| The visit's number to call (`queries/projects/project-visits.ts:172`), the engineer's phone (`app.project_contacts()`), the customers list and page | the Owner first | stays: they are about the customer |

### What to build
**1. One nullable column, `opportunities.contact_id`,** with a plain key to `contacts(id)`. That the person is one of the lead's own customer is checked by the trigger that already checks the site, `app.ensure_account_entity()`: a new branch beside the site's, with its own constraint name `opportunities_contact_account_check`, and `contact_id` in the trigger's column list. It reads the `account_contacts` row `for key share`, so an erasure or a join at the same moment is waited for. It checks when the person or the customer changes, not when only the site does.
- **Why no composite key to `account_contacts(account_id, contact_id)`** (lead to confirm): it was tried on the slot's database, in a transaction rolled back. With `ON UPDATE CASCADE`, moving the people in a join moves their leads too, before the join writes down which leads it moved: it would record none, and an undo would bring none back. Without the cascade the join is refused, unless the key is deferrable, which the schema files cannot say. And an erasure could not take a person off a customer while a lead names them.
- **Company and policies:** the same trigger already refuses a lead whose customer has no relationship with its company, so the person belongs to a customer of that company. A key looks past the policies, so the command looks first, under the caller's own, and answers `contact_missing` alike for a stranger's id and for one that does not exist.
- **Nobody edits it:** `app_user` updates `opportunities` by named columns, and this one is not granted. No command to correct it is built here (lead to confirm).
- No fill of old rows: nothing hosted exists. No index: every read starts from the lead or the customer.

**2. Each way sets it, or leaves it empty,** by one rule: the record made in the same step; else the one named; else the only one it can be; else empty.
- **New customer** (form, walk-in, both import paths, ingest): the contact just made.
- **Known customer on the form:** `CreateLeadInput` gains an optional `contactId`, allowed only with `existingAccountId`, checked as `contactOfCustomer()` does (`commands/crm/consent.ts:80`). Without it: the customer's only live person; with several, empty (lead to confirm: a field nobody sends until `vs-customers`, but without it every such lead would be empty).
- **Known number from an integration,** decided inside `app.ingest_lead_write()` (lead to confirm):
  - One person holds the number, on any customer: them. Live records with that number and one name, by `app.person_name_key()`, are one person; `app.same_person()` asks for a shared customer as well, so it does not answer this.
  - A website or ad form gives a name, and it is not theirs: empty. A son writes from his father's phone. A record still under one of `UNNAMED_CUSTOMER_NAMES` contradicts no name, and a WhatsApp profile name is a nickname, so there the number decides.
  - Several people hold it: the one of this customer whose name the form gave, if exactly one; else empty.
- **A consent given with the enquiry** goes to the person when known, else to whom it goes today (lead to confirm).
- **A repeat enquiry never changes the lead's person,** and does not fill an empty one. When the one asking again is known, `contactId` goes into the `enquiry_repeated` row (lead to confirm: one id). The copy already leaves out rows that name another person by that key.
- `contactId` is in the audit row of `crm.lead.ingest` too, as it is in `crm.lead.create`'s (`create-lead.ts:352`).

**3. The list of ways, held by a test.** `packages/db/src/testing/lead-makers.ts` names the three.
- One test reads the catalogue: every function whose body inserts into `opportunities`, or mentions it and builds SQL with `execute` (none does today), is in the list, and its insert names `contact_id`. No role but `app_user` may insert.
- One reads the source of `packages/*/src`, `packages/db/seeds` and `apps/*/src`, as `event-emitters.test.ts` does: every insert is in a listed file and sets `contactId`.
- One runs them: a table typed `Record<IngestChannel, …>`, so that a new channel does not compile without its case, and one case for each path of `createLead` and of the import.

**4. It follows the person.**

| What happens | The lead's person |
|---|---|
| Two customers are joined | Stays the same. `merge_customers()` moves people before leads, so it needs no change; a test proves it, also for a person who is on both |
| A join is undone | `unmerge_customers()` moves the people back before the leads. A lead made since, by a person who goes back, stays with the kept customer as today and loses its person (lead to confirm; see the first question) |
| Two leads of a customer are joined | Each keeps its own, an empty one too. No change to `merge_leads()` |
| The person is erased | Their leads are blanked and archived and keep the link, so that a later request reads them as somebody else's. A lead that stays, because the handler chose Keep, loses it |
| The person is renamed, or old leads are blanked | Nothing to do |

**5. The erasure and the copy.** In `app.privacy_shared_records()` a lead's own person comes first: it decides, before the join and the step, which stay for an empty one. The rule that a chat or call of another person makes a lead unclear then holds only for an empty one, since a chat is put on the customer's newest lead whoever wrote it (lead to confirm). An `enquiry_repeated` row that names another person makes it unclear, so the handler is asked. `opportunities` in `PRIVACY_SHARED` becomes `shownBy: ['person', 'join', 'step']` with `contact_id` in `links`; its entry in `PRIVACY_COVERAGE` accounts for the column. A request made by lead stays refused when there are several people, as `fu-erase-own` was told, even where the lead's person is now known (lead to confirm).

**Then whom to ask for:** one helper, `queries/crm/lead-person.ts`: the lead's person, else the Owner. The queue, the bar, the number shown, the dial plan and the leads list all use it, so the name, the language and the number are always one person's (lead to confirm: the call then goes to the one who asked). The consent, do-not-disturb and calling-hours checks do not change; they read the number they are given. `CallLeadDto` gains `askedBy` (id and name, or null), so that a screen can tell a person who asked from the Owner standing in.

**6. The messages about a lead's work.** The quote, and the visit with the other milestones (the project's or dispatch's order, then its lead): a chat it is given still wins, then a chat on a number of the lead's person, then today's rule. `quoteWhatsAppReadiness()` and `app.whatsapp_customer_chat()` change together, or the send dialog says one thing and the platform does another. Opt-out and consent are checked as today, on the chat chosen (lead to confirm: when that person stopped messages, the message is refused, not sent to someone else).

**No screen is redrawn here.** Who shows it: `vs-leads`, "asked by" on the lead's page and the name in the call bar; `vs-customers`, whom to choose on New lead for a customer with several people, and the leads list. Until then the bar shows the customer's name only.

### The reads and their cost
Plan shapes from the slot's empty database, sequential scans off; the builder measures at volume.
- **Bar, dial, queue, list:** `coalesce(o.contact_id, owner.contact_id)`, then `contacts_pkey` and `contact_phones_primary_unique`. No new join; for the list, one lookup a lead instead of one a customer, at most a page.
- **Who holds a number** (at an ingest): `contact_phones_e164_idx`, then `account_contacts_contact_idx`; a few rows.
- **The chat:** `whatsapp_threads_account_idx`, sorted; a customer has a few chats.
- **The erasure:** the person is on the row already read. The repeat rows are read once for all the customer's leads, by `activities_account_created_idx`, not once a lead: the table is in months. `privacy-explain.ts` gave 800 records in 324 ms on the erasure branch: measure it again, and `calling.ts` with the leads list.
- **The undo:** `opportunities_account_idx`.

### Early check
Tier A: points 1 to 4 and the erasure's half of point 5, committed with their tests, then report and stop. Commit the tests of point 3 first. Then each of these, seen to fail with the column there and the old function or command back, so that it fails on the rule and not on a missing column:
1. `lead-makers`: the three ways, each without the person; a fourth way added in a transaction that is rolled back.
2. The trigger: a person of another customer, of a customer of another company, and one who does not exist, refused alike; an `UPDATE` of the column by `app_user` refused; the site of a lead changed after its person was erased.
3. The form: a new customer; a known one with one person, with several, with one named, with a stranger named.
4. Every channel: new number; one holder; the father's phone; one person typed twice; a record with no name yet; a family with the right name, with another, with none.
5. The imports: `import-lead-parity.test.ts` compares every column, so both paths must agree.
6. A repeat enquiry by the same person, by another, by one unknown.
7. Joined, undone, a chain of joins, a person on both customers, a lead made between the join and the undo; a lead saved during an erasure and during a join.
8. The erasure: two people typed onto one customer, a lead each, asked for by each; a lead kept by choice; the other person's copy.

After it: points 5 (whom to ask for) and 6, with their query tests and plans.

### Files owned
- **Schema and SQL:** `packages/db/src/schema/opportunities.ts`; one generated and one custom migration (`app.ensure_account_entity()` and its trigger, `app.ingest_lead_write()`, `app.unmerge_customers()`, `app.privacy_shared_records()`, `app.erase_privacy_subject()`, `app.whatsapp_customer_chat()` with its two callers' calls); `packages/db/src/testing/lead-makers.ts`, and the lead in `privacy-subjects.ts`.
- **Contracts:** `commands/crm/create-lead.ts`, `CallLeadDto`, the entries of `opportunities` in `privacy/shared.ts` and `privacy/coverage.ts`.
- **Domain:** `create-lead.ts`, `ingest-lead.ts`, `crm/repeat-enquiry.ts`, `imports/commit-leads.ts`, `queries/crm/lead-person.ts` (new), the lines named above in `call-queue.ts`, `dial-plan.ts`, `list-leads.ts` and `quote-whatsapp.ts`.
- Their tests and spikes, and the lines this makes untrue in DATABASE §4.1, SECURITY §5, `phase1.md` §7.4 and `docs/data/`.

### Do not touch
Any screen or word of `en.json`; which customer or open lead an enquiry goes to, and who gets it; who may join, and how duplicates are found; the rules of calling, consent and opt-out; the payment reminder and the request for papers; the handling of a privacy request (its commands, page and list of items); the prompts and files of the assistants; the retention job.

### Review checklist
- **The list is whole:** the reviewer searches `pg_proc`, the source, the seeds and the grants anew, and adds a way of their own to see the test fail.
- **Never a guess:** for each empty case, no name and no number leads to a person by order or by role.
- **Rights:** no lead names a person of another customer or company, by any role, in any order of writes; a refusal does not tell whether an id exists; the person's name is read only by who reads the customer.
- **At the same moment:** a lead with a join, an undo, an erasure of its person; two leads on one new number.
- **The join and its undo** bring back exactly what they moved, with the people swapped in order; a join made before this change can still be undone.
- **The erasure:** nothing of the other person goes, nothing shown to be the asker's stays; every lead with an empty person is asked about or decided as `fu-erase-own` does; each redefined function differs from `main`'s latest only by the lines this brief names.
- **One person everywhere:** the name, the language, the last four digits, the number shown and the number dialled are one person's; a person on the do-not-disturb list, or who took consent back, is still not called.
- **Messages:** the send dialog and the platform choose the same chat; without a lead's person nothing changes.
- With one person on every customer, every journey and picture is as before. The plans are at volume.

### For the lead to decide
1. **A lead made after a join, by a person who then goes back.** *Recommended:* it stays and its person is emptied. The price: that person's own erasure does not reach it, as today. The other way is to send the lead back with its person, as a chat goes. It then takes its quotes and orders along, needs a rule for a site made since, and adds to who may undo: about as much as point 4 again.
2. **Correcting a wrong or empty person** by hand is one small command, `crm.lead.person.set`. *Recommended:* with `vs-customers`, which has the screen.
3. **The language of a handover** should follow the lead's person as well. *Recommended:* later; it is two lines in two more places.
4. **A consent on a family's one phone** goes to the Owner today when the person is not known, and stays so here. It may then stand against the wrong name.

### Built beside you
| Branch | What meets |
|---|---|
| `fix/fu-team-day` (being built on `fu-teams`) | `privacy-subjects.ts` and `privacy/coverage.ts`, a line each |
| `feat/vs-leads` (early check) | `call-queue.ts`: it moves the bar's read into `leadCustomer()` in `queries/crm/lead-parts.ts`, which its `lead-page.ts` uses too. Whoever merges second puts the helper there, and `askedBy` on `LeadPageDto` |
| `vs-customers` (brief, on `feat/vs-leads`) | the leads list, New lead, `crm.contact.add` |
| `fix/fu-customers-across` | `call-queue.ts`, the team's view only |
| `fix/fu-leave-cancel` | `app.privacy_export_records()` (not redefined here) and `privacy-subjects.ts` |
| `fix/fu-label-files` | `privacy-subjects.ts` |

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-lead-asker <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-lead-asker blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead's answers

Every mark (lead to confirm) stands as recommended: no composite key, no command to correct the person, `contactId` on the form's input, the rule for a known number decided in the ingest, a consent to whoever is known, the id in `enquiry_repeated`, the lead that loses its person after an undo, the lead's person first in the erasure, the call to the one who asked, and a message refused rather than sent to somebody else. Tier A, two reviews. The build opens when `fix/fu-erase-own`, `fix/fu-joined-customers` and `fix/fu-teams` are on `main`; point 6 may come last.

### 24-12-2026, seat 16 (lane 869), early check

Points 1 to 4 and the erasure's half of point 5 are built with their tests; stopped as the brief says. Not begun: whom to ask for (`queries/crm/lead-person.ts`, `askedBy`) and point 6. Ran in the cloud VM, worktree on 54331, by Opus 5.6 at high. No skill was loaded: the brief names none, and no table or command was added.

**Merged in**
- `origin/fix/fu-stock-lists` at `3f5c07889` (it has since reached `main` as #483; not taken again).
- `origin/fix/fu-erase-own` at `2c0ebc641`, then once more at `27473575e`, which brought `main`'s #481. Its migrations are 0461 and 0462 here, this slice's are 0463 (the column) and 0464 (the functions), journal times rising. Its two commands' new inputs and its new read were set in the suites' lists here (see the runs below). **Not in:** its later `7851ea60b` (one read of `app.privacy_customer_audit()` made faster), `64889f68a` (a page test) and `7b6582548` (lint, a page part, and the same `routed_reason` line), since one more merge was allowed. None touches a function redefined here.
- A clash no conflict showed: the teams line's `tasks.routed_reason` was missing from the erasure's `PRIVACY_SHARED`; added.

**Built**
- **Column:** `opportunities.contact_id`, empty allowed, a plain key, no index, no fill. `app.ensure_account_entity()` refuses a person who is not the customer's (`opportunities_contact_account_check`), a stranger and no one alike, when the lead is made and when its person or its customer changes; not when only the site does.
- **The ways:** `LEAD_MAKERS` in `packages/db/src/testing/lead-makers.ts`. `createLead` and the import batch name the contact they make; `contactId` on the form's input, only with `existingAccountId`; else the customer's only person (`whoAsked()` in `crm/repeat-enquiry.ts`). The intake decides in SQL (`app.ingest_person()`, no request role may run it). Consents, the `enquiry_repeated` row and the audit row follow.
- **Moves:** an undo moves people before leads, then empties the person of a lead that stays behind. `app.merge_customers()` and `app.merge_leads()` are unchanged.
- **Erasure:** the person named decides first; another's chat or call counts only against a lead that names nobody; a repeat enquiry by another makes it asked about. A kept lead loses its person, an erased one keeps the link only to the person erased.
- Documents: DATABASE, SECURITY §5, `phase1.md` §7.4, `docs/data/`.

**Seen to fail first.** With the column there and the old functions and commands: 64 of 105 cases in the four domain files, 3 of 4 in `lead-person.test.ts` (db), 2 of 6 in `lead-makers.test.ts` (db). Some of the 64 fail because the old input refuses `contactId`, not on the rule itself; the breaks below cover those rules.

**Each rule broken once: 30 breaks, all caught.** One was missed at first (the intake not holding its customer: a family's lead landed on a customer joined away); the case was added and catches it. The seven that touch the erasure or that case were run again after the last merge.

**New tests:** db `lead-makers` 6, `lead-person` 4; domain `lead-makers` 12, `lead-person` 35, `lead-person-moves` 14, and 7 in `shared-erasure`.

**Checks**

**The full security suite, three runs on 54340.** No command let an assistant through in any of them.

| Run | On | db | domain | web |
|---|---|---|---|---|
| 1 | `c645d9a60` | 3933 passed | **20 failed**, 3571 passed | not started (turbo stops) |
| 2 | `08914b4b6` | 3933 passed | 3591 passed | **1 failed**, 871 passed, 3 skipped |
| 3 | `b6b34acda` | 3933 passed | 3591 passed | 872 passed, 3 skipped |

Run 3 ended `INTEGRATION PARTIAL`, security and dbverify rc=0. Runs 2 and 3 ran the same files. Since run 3 one line of one test changed (`1c96d517a`, below) and its own file was run again, 48 passed; the whole suite was **not** run again after it, as the lead allowed.

- **Run 1, 19 of the 20:** two of the erasure's commands without their input in the refusal sweep. `privacy.request.erase` now needs `seen` and `privacy.request.item.choose` needs `recordIds`; `packages/domain/tests/security/command-inputs.ts` still had the old shapes, so they were refused as invalid before the guard was asked. Seat 8's branch has the same gap. With the inputs right, every assistant is refused at the guard.
- **Run 1, the other one:** the erasure's read `listPrivacyItems` was not in the line's list, `several-company-reads.ts`: a clash of the two branches. It stands now in the group "for the roles as seeded, only a grant over whole companies", since `privacy.write` is the Executive's alone.
- **Run 2:** `apps/web/tests/actions.test.ts:939`, "search the palette for a stock reader". It expects no customer for its own random tag but searched with six of its letters, and the search takes near spellings (0.4). It met "Farm …" of `erasure-support.ts` and "Ramesh …", which has the form of a name from this slice's `nameOf()`. Order and time play no part. Measured on run 3's own names with 2,500 random tags: 1,218 customers of company 1, a match 10.1 % of the time, 8.5 % without the 54 customers of this slice's tests. So `main` can fail the same way, this slice's test rows make it a little likelier, and its feature has no part in it. The test now asks with all twelve letters (no match in 2,500); every assertion is unchanged.

**Other checks**
- Typecheck of contracts, db, domain and web: passed.
- Unit tests: contracts 382, db 242, domain 4440 passed. `web`'s were not run; only a file of its security suite changed.
- `pnpm format:check`, `pnpm copy-lint`: passed. `pnpm db:generate`: nothing to migrate. `pnpm db:docs`: run and committed.
- **`pnpm lint` fails:** `packages/domain/src/commands/privacy/requests.ts:467`, and by folder also `shared-erasure.test.ts:1350`. Both are seat 8's lines, put right in its `7b6582548`, which is not in here. The whole-repository run stops at the first, so the parts after it did not run; the folders touched here have no other error.
- `check-doc-links.py`: 1 bad link, in `docs/runs/phase7/fu-label-files.md`, not this slice's.
- No build, size budget or journeys: no file of `apps/web/src` was changed by this slice.

**Plans** (5,781 people, 16,469 timeline rows): who holds a number 0.4 ms by `contact_phones_e164_idx`; the repeat rows of a customer with 100 leads 0.3 ms by the customer's timeline index, once for all; the undo's emptying 0.1 ms by `opportunities_account_idx`. `app.privacy_shared_records()` over 800 records: 245 to 270 ms, the old text on the same rows 253 to 282 ms. The page's whole read of them took 647 ms, 380 ms of it in the erasure branch's own join to `accounts` in `queries/privacy/items.ts` (4.5 million pairs compared): for seat 8.

**For the lead to decide**
1. **A right taken away on `account_contacts`.** `app_user` could move a link to another person or customer, which would leave a lead naming a stranger. It now updates only `role` and the stamps. Nothing in the code used more. The case in `crm-scope.test.ts` that expected the policy's refusal now expects the grant's, so the update policy's own contact clause has no test of its own any more.
2. **Papers of a project follow the lead's person.** An order and project on a lead that names the asker are the asker's, so the kinds and days of papers filed there are in their copy, though a paper may be another's. The same happened already to a lead shown by its step.
3. **An erased lead that names someone who stays** (chosen Erase) is emptied. The brief says only that the erased person's leads keep the link.
4. **`crm.enquiry.route`** (a colleague's customer) takes no `contactId`, so there a consent still goes to the Owner. Nothing sends one until `vs-customers`.

**Assumptions**
- In the form two records are one person by the same name (`app.match_text()`) and a shared number; in the intake by `app.person_name_key()`, as the brief says. The form's is the stricter, so it can only leave a lead empty.
- The form's answer shows the person when known, else the Owner; for an attached enquiry it shows the Owner, as before.
- The intake holds the customer before it writes. A call that arrives during a join is now refused and finds the kept customer when it is tried again; before, its lead could land on the customer joined away.
- A person already on both customers of an earlier join, undone out of order, could leave a lead emptied. No screen can make that today.
- `seedPrivacySharedCustomer()`'s lead names nobody, since its case is about records that are both people's.

### 24-12-2026, the lead: the early check is approved, go on to done

Thirty rules broken and thirty caught: good. 1. Right, no code needs more; keep one test that the policy's own clause refuses, asked as a role that still holds the column's right in the test alone, so the second wall is proved too. 2 and 3. Yes. 4. Noted for `feat/vs-customers`, which gives *route* the person. Take in `main` (it holds #485 and #486 now: `app.privacy_export_records()` has leave's three keys) and `fix/fu-erase-own` as it stands; then whom to ask for, point 6 and the documents, and `report: fu-lead-asker done`.

### 24-12-2026, seat 16 (lane 943), done

Built: whom to ask for (the rest of point 5), the quote's half of point 6, the test of the policy's own clause, the documents. Ran in the cloud VM, worktree on 54331, by Opus 5.6 at high. No skill was loaded: the brief names none, and no table or command was added.

**Not done, or failed, first**
- **Half of point 6 is not built.** The visit, order, dispatch and handover messages with no chat given still go to the customer's newest chat. The one place that chooses it, `app.whatsapp_customer_chat()`, reached `main` with #488 while this lane ran, after the commit this stands on, and I was told to take nothing more in. The change, once `main` is in, in one custom migration with its tests:
  - `app.whatsapp_customer_chat()` takes the lead as one more argument, and both its `order by` lines get, between `(t.id = p_thread) desc` and `t.last_inbound_at`, "a chat on a number of that lead's person" (the rule is `theirs` in `sales/quote-whatsapp.ts`). The old four-argument function is dropped and its revoke repeated.
  - Its two callers give it the lead: `app.whatsapp_queue_milestone()` of its quote, order, dispatch or project, `app.visit_cancel_check()` of its project. Both change together, or the cancel dialog says one thing and the message does another.
- **Two pictures are to be made in the pinned image,** and three that have none; all five are the erasure's (below). None was made or committed here.
- **`main` has moved.** This stands on `main` at `7ccf03c51` (#485 and #486 in) and `fix/fu-erase-own` at `d85e3289c`, each taken in once. `main`'s #487 (the new frame) and #488 (a visit called off), and the erasure's later commits (its run file only, when last read), are for the prep, which also moves the four migrations: `main` now has a 0472 and a 0473 of its own. #488 redefines no function that these four do. Git reports conflicts in the snapshots, `docs/data/`, the erasure's `privacy.spec.ts`, and two files of this slice, where both sides stay: in `sales/quote-whatsapp.ts`, `main`'s join to the numbers the company uses now and this slice's order; in `whatsapp-quotes.test.ts`, the cases of both.
- **First tries that failed, all put right:** the db unit tests once, because `docs/data/` had not been made again after a DATABASE line changed; `pnpm lint` once, on a pattern in a test of mine. Both pass on the final code.

**Taken in**
- The migrations moved after `main`'s last: 0472 and 0473 (the erasure's), 0474 (the column) and 0475 (the functions).
- Every function, check and foreign key redefined here was compared with `main`'s latest and the erasure branch's. Only `app.privacy_export_records()` differed; it was joined three ways without a conflict and has leave's three keys, `approvedToDate`, `cancelledAt` and `cancelReason`.

**Built**
- **`queries/crm/lead-person.ts`** (new) says whom to ask for: the person the lead names, else the Owner. The queue, the call bar, the number shown, the dial plan and the leads list go by it, so the name, the language and the number are one person's. A person with no number has none: never the Owner's number under their name. Which numbers may be called is decided where it was.
- **`CallLeadDto.askedBy`** (id and name) is null while the Owner only stands in.
- **A quote on WhatsApp** goes first to a chat on a number of the lead's person, then to the customer's newest. If that person stopped messages or gave no consent, it is refused and goes to nobody else. The send names the chat, so the dialog and the platform agree.
- **The policy's own clause** (your answer 1): `crm-scope.test.ts` gives `app_user` the column's right in a transaction that never commits, and the policy still refuses another company's contact. Seen to fail with the clause taken out.
- Documents: `phase1.md` §7.2, `phase2.md` §7.1, DATABASE (`opportunities`), `docs/data/`.

**Tests**
- New: domain `queries/lead-person` 8, 3 in `whatsapp-quotes`; db 1 in `crm-scope`. Eight of the first ones were seen to fail before the code was there.
- Eight rules broken once, all caught: the Owner's number under the person's name; a person without a number falling to the Owner; the Owner said to have asked; the list by the Owner; the quote to whoever wrote last; the quote passing over a person without consent; the policy's clause; the slow form of the join (below).

**Checks, on the final code unless said**
- **The full security suite, one clean run on 54340, on `62fdca18e`:** db 3991, domain 3782, web 908 passed (3 skipped, as in the early check). It ended `INTEGRATION PARTIAL`, security and dbverify rc=0. Only this report was written after it.
- Typecheck of contracts, db, domain and web, `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`: passed. `pnpm db:generate`: nothing to migrate. `pnpm db:docs` run and committed; `machines:docs` changed nothing.
- Unit tests: contracts 382, db 249, domain 4458, copy-lint 20, web 3407 passed (1 skipped).
- Build passed; every page within its size budget (138 pages). The build, web's unit tests and both journey runs came before `43309488e` (comments rewrapped) and `62fdca18e` (a test and `docs/data/`); no code that runs has changed since.
- Not run here: the secret scan, the dependency audit and Lighthouse, which are the integration's and CI's.
- `check-doc-links.py`: 1 bad link, in `docs/runs/phase7/fu-label-files.md`, not this slice's.

**Journeys:** 12 spec files (calling, click-to-dial, leads, walk-in, quotes, whatsapp-quotes, converting, screen-pop, team-lead-across, duplicates, privacy, lead-sources) in the three projects.

| Run | Database | Result |
|---|---|---|
| 1, pictures compared | the slot's, empty | 180 passed, 45 failed, 2 skipped, 3 did not run |
| 2, pictures ignored | another empty one on the slot's server | 228 passed, 2 skipped |

- **The 45** are 15 journeys in three projects, and on the first try each failed on pictures alone. On the retry, the erasing journey also timed out in all three: it looked for the person its first try had erased.
- **The 2 skipped,** in both runs: `lead-sources.spec.ts:31` ("connects a website, matches its questions, and makes and turns off a key") in dark and on the phone. The test says itself that it runs in one project.
- **The 3 that did not run:** `lead-sources.spec.ts:151` ("lists the leads from other systems that nobody owns on Integration health") in each project. It follows, in a serial group, the journey whose picture failed. All three passed in run 2.

**The pictures, stored beside mine**
- **`leads-list`, `calling`, `call-bar-ended`:** the same words, names, numbers and layout in all three projects. Only the drawing of the letters differs: the stored ones have coloured edges and slightly wider spacing, mine are plain grey.
- **That it is this VM and not a change is now measured.** On all 32 pictures of the app at desktop width, `leads-walk-in` with them, the brand name at the top left differs in exactly the same pixels (612 in light, 630 in dark). Averaged over squares of 16 pixels, no picture but the two below differs by more than 13 of 255; walk-in itself differs by up to 12.
- **To make in the pinned image, light, dark and phone:**

| Picture | What changed, and why |
|---|---|
| `privacy-case-copy-ready` | a new line under "A customer's person": the customer and the last four digits, "On the customer Journey privacy farm DL, phone ending 0100"; all below it moves down |
| `privacy-erase-dialog` | the person is named with their customer and phone; what is erased is listed anew (the customer's name and 1 site address); "Write down where to send the answer first" is added; the dialog is taller |
| `privacy-choices`, `privacy-before-erasing`, `privacy-waits-for-order` | new, no stored picture yet |

All five come with `fix/fu-erase-own`. This slice changes no picture: the seed's leads name people who are their customers' Owners.

**Plans** (20,268 leads, a caller with 2,000 of them)

| Read | Now | Before |
|---|---|---|
| The customers of a page of 100 leads | 2.8 ms | 1.9 to 3.0 ms |
| One lead in the call bar | 0.9 ms | 0.8 to 1.2 ms |
| A quote's chat, by `whatsapp_threads_account_idx` | 0.14 ms | not measured |

At the same volume, middle and 95th percentile: the bar 38 and 49 ms, a page of the queue 40 and 47 ms, a page of 50 leads 20 and 28 ms. The first form of the join, with `coalesce()`, made Postgres read every contact the caller may see (15.6 ms for the page). It is a `case` now, and a test holds the plan.

**For the lead to decide**
1. **The leads list does not say who it shows.** It gives a contact and a number to press, now of the person who asked, else of the Owner, and nothing tells them apart. The brief leaves every screen to `vs-leads` and `vs-customers`, so no word was added. Until they do, "the screen says so" does not hold there. In the call bar no person's name is shown at all.
2. **A quote whose lead's person has no chat** goes to the customer's newest chat, as the brief says. It can be another person's of the same customer, and the send dialog does not say whose.
3. **A sentence slightly off:** when only the lead's person has no number, the bar says that the customer has no main phone number. Left as it is, since no word was to change.
4. **`feat/vs-leads`** has its own copy of the bar's read, `leadCustomer()` in `queries/crm/lead-parts.ts`, still by the Owner. Whoever merges second puts `PERSON_TO_ASK_FOR` there and `askedBy` on its lead.

**Assumptions**
- The queue's order, the opt-out mark and the rule that one person's withdrawn consent stops calls to the customer are unchanged.
- The language a lead is handed over by, the payment reminder, the papers asked for and the visit's number stay the customer's, as the brief says.

### 24-12-2026, the lead: the review of data and rights, and the fix round

Father, son and one phone, tried to the end: this is what the review is for. All five findings are mended here.

1. **The erasure's text:** this slice stands on `fix/fu-erase-own` as it is when its fixes are reported, never on a copy taken earlier. Take that branch in last, write both functions afresh from its text plus this slice's lines, and show the difference of each body in the report. This slice merges after it.
2. **Somebody else's words on a lead.** When the name given is not the lead's person's and nobody can be named, the row says so: asked by somebody else, not known who. Such a row, its words and its papers are left out of the lead person's copy and are not the lead person's at an erasure; at the erasure of anybody on that number or that customer the office is shown them and decides, as for every unclear record. The lead's page says "Another person asked on this number", with the name given while it is kept.
3. **One lead, one person told.** `app.whatsapp_customer_chat()` takes the lead: a chat on a number of that lead's person comes first, then the order as `main` has it. Every message of an order, a dispatch, a visit and a handover goes by it, with one test for each kind.
4. **A join undone:** what a person who is no longer on the customer asked again on that lead is treated as shared: left out of the copy, asked about at the erasure.
5. **The walk-in's audit row** keeps neither name nor number, as `crm.lead.ingest` does. The rows written before are found by the erasure where the lead or the customer they made names them, else they go with the audit's own months; say which.

Seat 4's review of the people's side is still being written: its findings of medium and more come into this round when they stand here. `report: fu-lead-asker fixes`.

### 24-12-2026, the lead: the people's side, into the same round

What the caller needs to know first is whom they are calling, so all of P1 to P10 come into this round, by the reviewer's fixes where nothing else is said here:

- **P1.** Wherever a number stands, the name over it is the one whose number it is: who asked first, the customer under it when it is another. Calling, Converting, its board, the search and a visit's details. Where nobody is named: the customer, and "we don't know who asked".
- **P2.** A copy asked for by a lead names its one person first, as an erasure does; without that no copy is made.
- **P3 and P4.** What was left out or could not be told is said: in the case with what we know (who asked, by which name and number's ending, and when), and in the copy's own Read me as "some enquiries on this number were made by somebody else and are not here".
- **P5 and P6.** The name a form gave is kept on the enquiry's row, shown as given ("asked as Vikas"), erased with the enquiry's words. A lead that names nobody says so in the list.
- **P7.** The answer to a repeated enquiry and its row on the history say who asked again.
- **P8.** The sending dialog says to whom the message goes, by name and number's ending, before the press; another of the family is named as such.
- **P9.** It is built here, since everything above rests on it: `crm.lead.person.set`, "Who asked?" on the lead, a choice among the customer's people or a new one, with the reason why kept; for whoever may work the lead; what is on its way to the person before is not sent to them any more.
- **P10.** The sentence leads to where the number can be added to the lead, by the same choice.
- **P11** goes with the areas of customers and quotes.

`report: fu-lead-asker fixes` holds both reviews. Seat 4 looks at its own points again.

### 25-12-2026, seat 8, report: fu-lead-asker fixes

**For the lead, first:**
- **An ordinary shared customer is asked 6 questions at an erasure with this slice:** 2 on `main`, 5 with the erasure.
- **Calling has 0.1 kB left** (198.9 of 199 kB), so the merge with `feat/vs-leads` looks at that page first.

Rulings 1 to 5 and P1 to P10 are in the code. Built in the cloud VM on slot 54334 by Opus 5.6 at high; skill loaded: `add-command`.

**What stands under this branch.** `fix/fu-erase-own` at `2fd54e9e1`, its last commit that moves SQL (a kept note keeps its row of the trail), and `main` at `23547e136` (#489 to #491), each by a merge commit; `main` was first taken in at `50bb35da5` as asked, and once more when it had moved before the final run. The migrations now: the erasure's are 0477 and 0478, this slice's 0479 to 0482, after `main`'s 0476. The erasure merges first and its prep numbers again; **this slice's four stay last**, since 0480 writes afresh functions that 0478 makes. Nothing in the code cites a number.

#### The first review's rulings
| # | What was done | Held by |
|---|---|---|
| 1 | The erasure's branch taken in at its report; its functions written afresh from its text plus this slice's lines, by a script that stops when a line it stands on is gone. The difference of each body is below. There is one `app.privacy_shared_records()`, with the three arguments the erasure gave it | `privacy-shared.test.ts`, "is told by one function of each name": no function of the erasure or the copy may exist twice |
| 2 | An enquiry on a number whose holder's name was not the one given says `asker` (`other` or `unknown`) with the phone it came on. From then on, what stands on the lead is left out of a copy and asked about at the erasure of anybody on that number or customer. Calling says "Another person asked on this number", with the name while it is kept | `asked-by-another.test.ts`: on the functions before, 9 of its 10 cases failed; `queries/lead-person.test.ts` |
| 3 | `app.whatsapp_customer_chat()` takes the lead; a chat on a number of its person comes first, then `main`'s order; the queue, the sending and the question before a cancel all give it | `lead-person-told.test.ts`, one case for each kind of message: 8 of 9 failed with the old order |
| 4 | What a person no longer on the customer asked again is treated as shared | `asked-by-another.test.ts`, "a person who asked on another customer's lead while the two were joined" |
| 5 | The row of `crm.enquiry.take` keeps neither name nor number. An older row names no lead, so it is found by the row of `crm.lead.create` written with it (one request, one moment) and goes with that lead; one whose lead is gone goes with the audit's own months | the same file, "the audit row of an enquiry typed in" (2) |

#### The people's side
| # | What was done | Held by |
|---|---|---|
| P1 | One rule, in the reads (`askedBy` on the queue, the search, the board, its next actions and the open lead) and one small part, `who-asked.tsx`: the name over a number is its holder's; the customer stands under it when another; with nobody named, the customer and "We don't know who asked". A visit's details take the number of the lead's person first and name its holder | `queries/lead-person.test.ts`, `who-asked.test.tsx`, `schedule.test.ts` |
| P2 | A copy asked for by lead is refused while its customer has several people, when it is logged and when it is prepared | `shared-erasure.test.ts`, "is no more a copy"; `privacy-coverage.test.ts` |
| P3, P4 | An erasure's row of an enquiry, and a new part of a copy's case ("What is not in the copy"), tell whom it names and who else asked: by name, or the name given, number's ending and day; whom it named before is told as well. The copy's own note says "Some enquiries on your phone number were made by somebody else, so they are not here", without a name, and never "no other records" beside it | `asked-by-another.test.ts`, "is told in the case with what is known, and in the copy without a name"; `export-note.test.ts`; `who-asked.test.tsx` |
| P5, P6 | The name a form gave stands on the enquiry's own row ("… on this number, as Vikas"), no longer as a note beside it. It is still kept as a note, so it goes with every erasure and the retention. The leads list says "We don't know who asked" over the Owner | `set-lead-person.test.ts`, `queries/lead-person.test.ts`, `who-asked.test.tsx` |
| P7 | "Enquired again: Mukesh Farmer"; the form's answer names who asked and whose lead it joined | `queries/lead-person.test.ts`, `who-asked.test.tsx`, `asked-again-answer.test.tsx` (both forms) |
| P8 | "It goes to Bhanwar Convert, phone ending 7189. Lokesh Convert asked. Bhanwar Convert is another person of this customer." A refusal names whose agreement is missing. The send holds to the name shown: when the quote would go to another by now, it is refused and says to whom | `who-asked.test.tsx`, `whatsapp-quotes.test.ts` |
| P9 | `crm.lead.person.set` and "Who asked?" on the lead (Calling and Converting): one of the customer's people, or a new one with who they are, and how it is known. A WhatsApp message about the lead's quote, order, dispatch or project not yet handed to WhatsApp and going to another number is stopped (`person_changed`), and whoever saves is told how many. A quote sent, but not on its way yet, goes to nobody and its sender is told. The question sends whom it named (`seen`): when somebody else is named by now, it says so first | `set-lead-person.test.ts` (denied, wrong company, an agent, happy paths, each refusal, the messages, two people at once, the rights of both), `whatsapp-quotes.test.ts`, "is nobody when another person is named before it is on its way", `who-asked-dialog.test.tsx`, a step in `calling.spec.ts` |
| P10 | "We have no phone number for …" with "Add a number", which opens the same choice on the person the lead names and asks for the number they have not | `who-asked-dialog.test.tsx` |

P11 was left to the areas of customers and quotes, as ruled.

**How many questions an ordinary shared customer is** (the erasure's own count went from 2 to 5):
- An enquiry **saved in the same step as the person** was already shown to be theirs: naming the person changes nothing, it stays 5.
- An enquiry **made later**, for a customer already known, was nobody's: the lead, its place and everything written on it were asked about. On the same farm that is 8 questions, and **6 once the lead names its person** (`shared-erasure.test.ts` holds both numbers). The lead and what is written on it are then theirs; its place is still asked about, since it may be the family's. A further enquiry adds at most its place, where it added two or more.
- What is left are words, not records: a customer's name and GSTIN, notes on no enquiry, and what names somebody else. This slice cannot lower those.
- The other way round: where somebody else asked again on the lead, or it named another before, it is asked about on purpose.

#### For `feat/vs-leads`, whichever merges second
It draws these pages anew and removes `calling-parts.tsx` and `lead-workspace.tsx`. It was read at its tip of today and not taken in. The reads and the parts below need no change; each has to be placed:

| Its file | What goes there |
|---|---|
| `packages/domain/src/queries/crm/lead-parts.ts`, `leadCustomer()` | it joins the Owner: use `PERSON_TO_ASK_FOR` of `queries/crm/lead-person.ts`, and answer `askedBy` (null while the Owner stands in). Without it every number is the Owner's again |
| `contracts/src/dto/lead-page.ts`, `queries/crm/lead-page.ts` | `askedBy`, `anotherAsked`, `canSayWhoAsked`, as `CallLeadDto` has them |
| `queries/calls/call-queue.ts`, `dial-plan.ts`, `queries/crm/converting-board.ts`, `search-leads.ts` | both branches changed them: keep `askedBy` in each row, and the number from the person's join |
| `calling/calling-screen.tsx` (the heading, the fold "next is …"), `converting/converting-screen.tsx` (the same two) | `nameOver(namesOf(lead))` in place of `lead.customerName`; `<WhoAsked>` under the heading |
| `calling/call-list.tsx`, `calling/lead-search.tsx`, `converting/converting-list.tsx` (its two lists), `leads/lead-board-screen.tsx` (the card) | the `name` they are given: `nameOver()`, with `useNameUnder()` as the second line; or `<LeadNamesInList>` |
| `leads/lead-page-screen.tsx` (its title) | the lead's page may keep the customer as its title; then "asked by" stands beside the number, by `<WhoAsked>` |
| `calling/call-area.tsx` (`noPhone`) | the name, and `<SayWhoAsked words="addNumber">` as the band's action |
| `leads/lead-actions.tsx`, `lead-questions.tsx` | "Who asked?" among the actions: `<WhoAskedDialog>`, shown by `canSayWhoAsked` |
| `calling/happened.tsx`, `leads/calls-so-far.tsx` | `askedByName`, `nameGiven`, `reasonGiven` and `asker` of an entry, in the words of `customers.timeline` |
| `calling/last-call-line.tsx`, `use-call-logging.ts`, `use-dialling.ts`, `outcomes.tsx`, `exit-checks.tsx`, `answer-words.ts`, `stop-calls.tsx` | they carry `customerName` into sentences about a call: the person called is `nameOver()`; `stop-calls.tsx` is about the customer and keeps it |
| `leads/leads-screen.tsx`, `new-lead-form.tsx`, `walk-in-form.tsx` | `contactAsked` in the list; `attachedFor` in the two answers |
| `tools/copy-lint/copy-lint.config.json` | both add button words to one line: keep both (`whoAsked`, `addNumber`) |

No constraint of the database is redefined by both.

#### Decisions the rulings left open, each on the careful side
1. **Payment reminders and papers asked for still go to the customer's newest chat**, as the brief says; a reminder already waiting for another number is stopped with the rest when the person changes. Should these two go to the lead's person as well?
2. Whoever works a lead may add a person, or a missing number, to its customer though a colleague looks after that customer. A number of a customer a colleague looks after is refused, and so is a name the customer already has ("choose them from the list").
3. "Who asked?" adds a number only for a person who has none; changing one stays on the customer's page. A new person cannot be made the Owner.
4. A lead that named somebody else before counts as asked by both from its first day: left out of a copy of either as far as it cannot be told, and asked about at the erasure of either.
5. A stopped message is not sent again by itself to the new person, and whoever sent the quote gets no notice of their own; the chat shows why it did not go.
6. What came on a lead since a stranger's enquiry is left out of the copy even on a customer that is the person's alone, orders among them. The case tells the handler which.
7. When several people hold the number and no name decides, the row says `unknown`, and nobody is guessed.
8. Once a number's owner is erased, an enquiry that came on that number can no longer be found by it, only by its customer.
9. A visit whose lead the viewer may not read shows whose number it is, and not that nobody asked. A named person without a number is not given another's: the customer's own number stands there, under its holder's name.
10. A quote whose lead got another person less than ten seconds before it was sent is stopped too. It is the careful side of a race, and the sender is told.
11. A choice in "Who asked?" that crosses another's says who is named now, not who changed it: a join, its undoing and an erasure change it as well, and leave no name.
12. The access case and its copy name whom an enquiry was asked by only as far as the handler may read that person.

#### The four mends of the erasure (N1 to N4), looked for in this slice
- **A list read before a lock (N1):** two, both mended. `app.set_lead_person()` read the customer's people and numbers under a lock that two callers can share, so two on two leads of one customer could both add the same new person; it now holds the customer first. And a quote already sent, whose message the worker had not made yet, was in no list of messages to stop, so it still went to the person before; the queue now looks for a change of person since the send. This slice's lines in the erasure read their lists after the customers are held, which every writer of `contact_id` holds first.
- **An audit row found by equal words (N2):** none of this slice's rows holds words. `crm.lead.person.set` keeps ids alone, `crm.enquiry.take` neither name nor number, and its older rows are found by their request and moment. The one line that looks by equal words is the erasure's own; its mend (by the moment too) came with its text, and this slice's `v_by_words` stands in the same statement.
- **Written over while an order is waited for (the erasure's last mend):** it remembers how the places on a customer others share were left. A place somebody else asked for, kept by choice on a customer that is the person's own, was not among them; one line adds it, with a test ("is asked about on a customer of their own too, at a place somebody else asked for"). Its first run found one more: what had been kept before stayed kept though it was asked about again and chosen to go, so such a place never went. The later choice now wins (below). `sales.quote.send` now takes a name in `seen`, so its audit input leaves that out.
- **A version or a mark that the masking touches (N4):** this slice has none. What its inputs hold was tried on the masking itself, 200,000 each: an id whose last twelve places are all digits and a phone with `+91` are never masked. `seen` holds a name and four digits, or a name and an id.

#### Speed
On 20,000 leads and a history of 5,000 entries, before the last merges:

| Read | Plan | Time |
|---|---|---|
| A page of a lead's history, with the note beside each entry | `activities` by lead and time, 26 rows; the note 7 times by the same index | 0.7 ms |
| The leads list, 51 rows | `opportunities_keyset_idx` | 0.14 ms |
| The queue | `opportunities_entity_owner_idx` | about 0.1 ms |

On the new database after the suites, with 932 leads:

| Read | Plan | Time |
|---|---|---|
| The search, with who asked beside each lead | `lead_search_ids()`, which this slice does not touch, takes 38.5 of it; then each hit's customer, place and asker by their keys, the asker 0.03 ms | 39.6 ms |
| The people of "Who asked?" | the lead, its customer's people, their names and main numbers, each by an index | 0.95 ms |

The failed `explain.log` was my measuring script, which asked for a function by a wrong name; no code of the slice failed. The queue's new look for a change of person is one read of `activities` by its lead.

#### Checks
| Check | On | Result |
|---|---|---|
| Typecheck of contracts, db, domain and web, whole lint, copy-lint, `format:check`, `db:generate` (nothing to do), the production build, page sizes | `6aa6a9876` | clean; every page within its limit |
| Unit tests of all workspaces, not from the cache | `6aa6a9876` | contracts 392, db 249, domain 4,552, web 3,736 (1 skipped), ui 275, tokens 218, voice 51, voice-agent 72, Tally connector 151 (1 skipped), copy-lint 20 passed; none failed. The field app was not looked at |
| The whole suite, once, on a fresh database | `738da13a5` | 3 failed, below; mended |
| Typecheck of web, lint of `components`, web's unit tests, `format:check`, the production build, page sizes | `b5cee70b5` | clean; 3,737 passed, 1 skipped; every page within its limit |
| Typecheck of domain and db, lint of domain's tests and `components`, copy-lint, `format:check` | `fe2b51596` | clean |
| Journeys `calling` and `whatsapp-quotes` again, on the build of `b5cee70b5`, 54334 as the full journeys left it | `fe2b51596` | light 30, dark 30, phone 30 passed; none failed |
| `lead-person-told`, `dispatch-return-lists`, `inbox-rights` again | the text of `5270c900a` | all passed |
| `shared-erasure`, `privacy`, `privacy-coverage`, `joined-erasure`, `asked-by-another`, `agent-refusals`, on the last text of `app.erase_privacy_subject()` | `05dfa6a8f` | 307 passed, none failed. The function was put into the used database 54332 by hand, from the migration's own text: that database holds the text of before, and a changed migration is refused there |

#### The whole suite, once, on a fresh database (54332, `738da13a5`)
db 3,999 passed (126 files); domain 3,911 passed, 3 failed (224 files); web 1,004 passed, 3 skipped (84 files). **The three failures were all this slice's; none is `main`'s own:**

| Failed | Cause | Mended |
|---|---|---|
| `shared-erasure.test.ts`, "is asked about on a customer of their own too, at a place somebody else asked for" (new here) | Two causes. The test read `id` where `crm.site.upsert` answers `siteId`, and it put the place on the father's own lead. Behind that stood **a fault of this slice's code**: a place kept by choice, written over while an order was waited for, asked about again and chosen to be erased, was still kept, because this slice's line on kept places read the earlier choice too | in the test, and in `app.erase_privacy_subject()`: what was kept before stays kept unless it was asked about again and chosen to go |
| `dispatch-return-lists.test.ts`, "dispatches in_transit", 131 for 120 | `lead-person-told.test.ts`, new here, left 11 dispatches on the road from a store that does not exist: the count has them, the list cannot show them | the test takes them away when it ends |
| `inbox-rights.test.ts`, "the draft is not on the page" | it looks for an old draft among a company's 100 newest open items. 123 stood there, 43 of them from `asked-by-another.test.ts`, new here, which ran two minutes before; without them 80, so on `main` it passes in this order | the test reads on to the next page |

#### The journeys, on a fresh database (54334, `738da13a5`)
Calling, converting, privacy, whatsapp-quotes, leads, customers, click-to-dial, call-transcript, schedule, duplicates, the incoming call and the walk-in, seeded once: **light 92 passed, dark 92, phone 92; none failed.**

The three that had failed on the used database all pass there, so each failure was the used database's, by a run on a fresh one:
- `duplicates.spec.ts`, "show none": the suites had left 275 open pairs in that company.
- `schedule.spec.ts`, "books a visit from the queue over a named clash": its project stood 33rd in the queue, behind the suites' projects.
- `privacy.spec.ts`, "as the General Manager": 558 open cases stood before it.

#### The pictures, looked at (light, dark and phone; axe clean)
Calling in its four states, the search, the dialog that sends a quote ("It goes to Ramkishan Bunkar, phone ending 0061"), "Who asked?" with its errors and "Add a number", the leads list, Converting, the customer, both cases, logging a case and a visit's details. Two faults were this slice's, both mended:
- **On the phone a lead found by the search ran past the card's edge**, now that "We don't know who asked" stands in it. The words go on as many lines as they need.
- **"Who asked?" sent with the name or the reason empty said only "Some details are missing or incorrect".** It now says "Enter their name." or "Say who told you.", sends nothing and goes to that field (`who-asked-dialog.test.tsx`, "says what is still to be typed").

One is `main`'s, for the lead: a tele-caller who sees a customer only through a lead gets "Something went wrong on our side" in the customer's Documents. `loadCustomerDocuments` asks `app.documents_missing()`, which refuses whoever has `documents.read` for their own customers only and does not look after this one. This slice changes neither.

#### What the earlier runs showed, mended
- the asker counted 5 questions where it is 6: the place is asked about still (above);
- `app.set_lead_person()` reads the projects' messages, so it stands in the sweep of the projects' functions; `listPrivacyLeftOut` is read on both pools as every read; the search's old query, which its new one is held to, shows who asked too;
- a copy by a lead that names nobody is refused, as ruled, where a test of `fu-joined-customers` still expected the customer's part of it;
- two tests of the erasure's own, which `fix/fu-erase-own` still lacks: the note for the lead below names them.

#### The two pages that were over their size
No limit was raised, and every page is within it now: the order page 210.4 of 212 kB (it was the erasure's, which took it off), Calling 198.9 of 199.
- **Calling was this slice's** (199.5 at first: the names, "Who asked?" and "Add a number"). A call's recording and what became of its transcript now come as one part, with the first row of a history that has them (`recorded-call.tsx`).
- It has 0.1 kB left, so the merge with `feat/vs-leads` will have to look at that page first.

#### Not checked, and what it needs
- **The migrations as they are now have not been applied to an empty database.** 0478 and 0480 changed after the whole suite ran, each in the body of `app.erase_privacy_subject()` only. The next empty one, seat 4's or the prep's, shows it; no part of the suite but the files above ran on that body.
- **For the prep, in the pinned image:** the pictures of Calling, the Converting board and its quote, the leads list, the send dialog, the Co-pilot panel, the call bar, the visit's details, the access case with "What is not in the copy", and the erasure's own.
- **The merge with `feat/vs-leads`**, a step of its own.
- Not tried by anybody: a real call or message, and a screen reader on the new question.
- One heavy run of mine was ended by a time limit I had put around it while it held the lock, so the lock stood for 90 minutes. No later run has such a limit.

#### The difference of each body
`-` the erasure's text (0478), `+` this slice's (0480).

<details><summary><code>app.privacy_shared_records()</code></summary>

```diff
@@ -44,2 +44,2 @@
-  -- An enquiry: of the customer it was made for, then of the person saved in the same step. One a
-  -- chat or a call of someone else is on since is no longer shown to be anyone's alone.
+  -- An enquiry: of the person it names, and where it names none, of the customer it was made for,
+  -- then of the person saved in the same step.
@@ -47 +47 @@
-    select o.id, o.entity_id, o.account_id, o.created_at,
+    select o.id, o.entity_id, o.account_id, o.created_at, o.contact_id,
@@ -48,0 +49 @@
+             case when o.contact_id is not null then app.privacy_whose(array[o.contact_id], p_people) end,
@@ -55,3 +56,28 @@
-  lead as materialized (
-    select l.id, l.entity_id, l.account_id, l.created_at,
-           case when exists (
+  -- Who asked on an enquiry, where its entry says so, or that it could not be told (`asker`): it was
+  -- the person who has the number and nobody they named. Read once for all the customer's. Somebody
+  -- who works the enquiry may say later who asked (`person_set`): that answers an entry that could
+  -- not tell, and an enquiry that named another before may hold their words from its start.
+  asked as materialized (
+    select a.opportunity_id, a.created_at, a.payload_json ? 'asker' and n.contact is null as unnamed,
+           app.privacy_whose(array[coalesce((a.payload_json ->> 'contactId')::uuid, n.contact)], p_people) as w
+      from public.activities a
+      left join lateral (
+        select (x.payload_json ->> 'contactId')::uuid as contact from public.activities x
+         where a.payload_json ? 'asker' and x.opportunity_id = a.opportunity_id
+           and x.type = 'person_set' and x.created_at > a.created_at
+         order by x.created_at, x.id limit 1) n on true
+     where a.account_id = any (p_accounts) and a.type in ('lead_created', 'enquiry_repeated')
+       and a.payload_json ?| array['contactId', 'asker']
+    union all
+    select o.id, o.created_at, false,
+           app.privacy_whose(array[(a.payload_json ->> 'personBefore')::uuid], p_people)
+      from public.activities a join public.opportunities o on o.id = a.opportunity_id
+     where a.account_id = any (p_accounts) and a.type = 'person_set'
+       and a.payload_json ->> 'personBefore' <> a.payload_json ->> 'contactId'),
+  -- One that names none and that a chat or a call of someone else is on since is no longer shown to
+  -- be anyone's alone: a chat goes on the customer's newest enquiry, whoever wrote it, so it says
+  -- nothing against a name (before). One that another person asked again on, or somebody nobody can
+  -- name, whether or not they are on the customer now, is asked about from then on (since).
+  lead_told as materialized (
+    select l.*,
+           case when l.contact_id is null and exists (
@@ -63 +89,5 @@
-                then null else l.w end as w
+                then null else l.w end as before,
+           (select pg_catalog.min(x.created_at) from asked x
+             where x.opportunity_id = l.id
+               and (x.unnamed
+                    or x.w = case l.w when 'asker' then 'other' when 'other' then 'asker' end)) as since
@@ -64,0 +95,4 @@
+  lead as materialized (
+    select l.id, l.entity_id, l.account_id, l.created_at, l.before, l.since,
+           case when l.since is null then l.before end as w
+      from lead_told l),
@@ -75 +109,2 @@
-             (select l.w from lead l where l.id = o.opportunity_id),
+             (select case when o.created_at >= l.since then 'asked' else l.before end
+                from lead l where l.id = o.opportunity_id),
@@ -114 +149,2 @@
-    select 'lead' as kind, l.id, l.entity_id, l.account_id, l.created_at as at, l.w, null::text as words
+    select 'lead' as kind, l.id, l.entity_id, l.account_id, l.created_at as at,
+           case when l.since is not null then 'asked' else l.w end as w, null::text as words
@@ -120 +156,3 @@
-           case when s.changed then null
+           case when exists (select 1 from public.opportunities x join lead l on l.id = x.id
+                              where x.site_id = s.id and s.created_at >= l.since) then 'asked'
+                when s.changed then null
@@ -126 +164,2 @@
-           coalesce(app.privacy_whose_then(
+           case when a.created_at >= (select l.since from lead l where l.id = a.opportunity_id)
+                then 'asked' else coalesce(app.privacy_whose_then(
@@ -128 +167 @@
-                    (select l.w from lead l where l.id = a.opportunity_id)), a.body
+                    (select l.before from lead l where l.id = a.opportunity_id)) end, a.body
@@ -132 +171,2 @@
-           coalesce(app.privacy_whose_then(
+           case when k.created_at >= (select l.since from lead l where l.id = k.opportunity_id)
+                then 'asked' else coalesce(app.privacy_whose_then(
@@ -134 +174 @@
-                    (select l.w from lead l where l.id = k.opportunity_id)), k.title
+                    (select l.before from lead l where l.id = k.opportunity_id)) end, k.title
@@ -170,2 +210,2 @@
-           coalesce(l.w, app.privacy_whose_then(
-             app.customer_of_record(i.subject_id, 'inboxItems', i.id), i.created_at, p_people, v_since)), i.note
+           case when i.created_at >= l.since then 'asked' else coalesce(l.before, app.privacy_whose_then(
+             app.customer_of_record(i.subject_id, 'inboxItems', i.id), i.created_at, p_people, v_since)) end, i.note
@@ -205,0 +246,4 @@
+  union all
+  -- From when what stands on an enquiry is asked about, for the copy.
+  select 'asked_since', l.id, l.entity_id, l.account_id, l.since, 'asked', false
+    from lead l where l.since is not null
```
</details>

<details><summary><code>app.privacy_export_records()</code></summary>

```diff
@@ -27,0 +28,2 @@
+  -- From when somebody else has asked on an enquiry: what stands on it since is not in the copy.
+  v_since jsonb := '{}';
@@ -160 +162,2 @@
-                                or (s.kind in ('chat', 'call') and s.whose = 'unclear')), '{}'::uuid[]),
+                                or (s.kind in ('chat', 'call') and s.whose = 'unclear')
+                                or s.whose = 'asked'), '{}'::uuid[]),
@@ -162,3 +165,5 @@
-                      filter (where s.shared and s.whose = 'asker' and s.kind = 'order'), '{}'::uuid[])
-      into v_others, v_own, v_unshown, v_own_orders
-      from (select x.kind, x.record_id, x.whose, not (x.account_id = any (v_accounts)) as shared
+                      filter (where s.shared and s.whose = 'asker' and s.kind = 'order'), '{}'::uuid[]),
+           coalesce(pg_catalog.jsonb_object_agg(s.record_id, s.at)
+                      filter (where s.kind = 'asked_since'), '{}'::jsonb)
+      into v_others, v_own, v_unshown, v_own_orders, v_since
+      from (select x.kind, x.record_id, x.at, x.whose, not (x.account_id = any (v_accounts)) as shared
@@ -172,2 +177,5 @@
-                      filter (where s.kind in ('chat', 'call') and s.whose = 'unclear'), '{}'::uuid[])
-      into v_others, v_unshown
+                      filter (where s.whose = 'asked' or (s.kind in ('chat', 'call') and s.whose = 'unclear')),
+                    '{}'::uuid[]),
+           coalesce(pg_catalog.jsonb_object_agg(s.record_id, s.at)
+                      filter (where s.kind = 'asked_since'), '{}'::jsonb)
+      into v_others, v_unshown, v_since
@@ -179 +187,9 @@
-  v_leads := array(select l from pg_catalog.unnest(v_leads) l where not (l = any (v_others))
+  -- An enquiry that names the person is theirs, whoever asked on it since; one that somebody nobody
+  -- can name made is not.
+  v_leads := array(select o.id from public.opportunities o
+                    where o.id = any (v_leads) and not (o.id = any (v_others))
+                      and not app.privacy_asked_then(v_since, o.id, o.created_at)
+                   union
+                   select o.id from public.opportunities o
+                    where o.contact_id = any (v_contacts) and o.entity_id = p_entity
+                      and v_since ? o.id::text
@@ -183 +199 @@
-  v_sites := array(select x from pg_catalog.unnest(v_sites) x where not (x = any (v_others))
+  v_sites := array(select x from pg_catalog.unnest(v_sites) x where not (x = any (v_others || v_unshown))
@@ -214,0 +231 @@
+                      and not app.privacy_asked_then(v_since, k.opportunity_id, k.started_at)
@@ -230,0 +248 @@
+    or exists (select 1 from app.privacy_asked_elsewhere(v_accounts || v_people, v_contacts))
@@ -245,0 +264,5 @@
+    -- Enquiries another person made, or somebody nobody can name, are not in the copy; its note says so.
+    'askedByOthers', exists (select 1 from public.opportunities o
+                              where o.entity_id = p_entity and v_since ? o.id::text)
+      or exists (select 1 from app.privacy_asked_elsewhere(v_accounts || v_people, v_contacts) e
+                  where e.kind = 'lead' and e.entity_id = p_entity),
@@ -284 +307,2 @@
-                        where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
+                        where q.entity_id = p_entity and q.opportunity_id = any (v_leads)
+                          and not app.privacy_asked_then(v_since, q.opportunity_id, q.updated_at)),
@@ -289 +313,2 @@
-                 where z.entity_id = p_entity and z.opportunity_id = any (v_leads)),
+                 where z.entity_id = p_entity and z.opportunity_id = any (v_leads)
+                   and not app.privacy_asked_then(v_since, z.opportunity_id, z.created_at)),
@@ -299,0 +325,5 @@
+                    -- Since somebody else asked on an enquiry, only an entry naming the person.
+                    and (not app.privacy_asked_then(v_since, t.opportunity_id, t.created_at)
+                         or t.id = any (v_own)
+                         or t.payload_json ->> 'contactId'
+                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))
@@ -314,0 +345 @@
+                 and not app.privacy_asked_then(v_since, t.opportunity_id, t.created_at)
@@ -323 +354,2 @@
-                where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
+                where q.entity_id = p_entity and q.opportunity_id = any (v_leads)
+                  and not app.privacy_asked_then(v_since, q.opportunity_id, q.created_at)),
```
</details>

<details><summary><code>app.erase_privacy_subject()</code></summary>

```diff
@@ -40,0 +41,2 @@
+  -- The customers whose audit rows and imports go by their words, not whole.
+  v_by_words uuid[];
@@ -125 +127,2 @@
-  -- A lead names no one: on a customer with several people it would take them all.
+  -- A request by lead is about its customer: with several people on it, it would take them all,
+  -- whoever the lead names.
@@ -153 +156,8 @@
-    || app.privacy_ids(v_before, 'kept');
+    -- What was kept before stays kept, unless it was asked about again and chosen to go.
+    || array(select k from pg_catalog.unnest(app.privacy_ids(v_before, 'kept')) k
+              where not exists (select 1 from pg_catalog.jsonb_array_elements(v_told_all) x
+                                 where (x.value ->> 'record_id')::uuid = k and x.value ->> 'choice' = 'erase'));
+  -- On a customer of their own, what somebody else asked and was chosen to stay does.
+  v_full_leads := array(select l from pg_catalog.unnest(v_full_leads) l where not (l = any (v_kept_by_choice)));
+  v_by_words := v_person_only || array(select o.account_id from public.opportunities o
+                                        where o.id = any (v_kept_by_choice) and o.account_id = any (v_full));
@@ -172,0 +183,2 @@
+    -- What somebody else asked, on a customer of theirs or on another's.
+    union select t.kind, t.record_id from told t
@@ -203 +215,4 @@
-  perform 1 from public.opportunities o where o.id = any (v_shared.leads) order by o.id for update;
+  perform 1 from public.opportunities o
+   where o.id = any (v_shared.leads)
+      or (o.account_id = any (v_full || v_person_only) and o.contact_id = any (v_contacts))
+   order by o.id for update;
@@ -305,0 +321 @@
+                      and not (s.id = any (v_kept_by_choice))
@@ -464 +480 @@
-  if pg_catalog.cardinality(v_person_only) > 0 then
+  if pg_catalog.cardinality(v_by_words) > 0 then
@@ -466 +482 @@
-      select x.id from app.privacy_customer_audit(v_person_only, null) x
+      select x.id from app.privacy_customer_audit(v_by_words, null) x
@@ -480,0 +497,8 @@
+  -- A row crm.enquiry.take wrote before it stopped keeping the name and number names no lead: it
+  -- is told by the row of crm.lead.create, written with it in one step of one request.
+  v_audit_rows := v_audit_rows || array(
+    select x.id from public.audit_logs y
+      join public.audit_logs x on x.request_id = y.request_id and x.created_at = y.created_at
+       and x.command = 'crm.enquiry.take'
+     where y.aggregate_type = 'opportunity' and y.command = 'crm.lead.create'
+       and y.aggregate_id = any (array(select l::text from pg_catalog.unnest(v_leads) l)));
@@ -502 +526,2 @@
-   where x.type = 'note' and (x.account_id = any (v_full) or x.id = any (v_shared.notes));
+   where x.type = 'note' and (x.account_id = any (v_full) or x.id = any (v_shared.notes))
+     and not (x.id = any (v_kept_by_choice));
@@ -521,0 +547 @@
+     and not (x.id = any (v_kept_by_choice))
@@ -529,0 +556 @@
+     and not (x.id = any (v_kept_by_choice))
@@ -629,0 +657,2 @@
+  -- An erased enquiry of theirs keeps the link to them, so a later request reads it as somebody
+  -- else's; one of a person who stays, chosen to be erased, names nobody.
@@ -632 +661,2 @@
-         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor
+         archived_at = coalesce(x.archived_at, v_now), updated_by = v_actor,
+         contact_id = case when x.contact_id = any (v_contacts) then x.contact_id end
@@ -635,0 +666,5 @@
+  -- And one of theirs that stays, chosen to be kept, no longer says it was theirs.
+  update public.opportunities x
+     set contact_id = null, updated_by = v_actor
+   where x.account_id = any (v_full || v_person_only) and x.contact_id = any (v_contacts)
+     and not (x.id = any (v_leads)) and x.anonymised_at is null;
@@ -645 +680 @@
-        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_person_only))
+        or (((ir.created_type in ('account', 'account_link') and ir.created_id = any (v_by_words))
@@ -648 +683 @@
-                                         where o.account_id = any (v_person_only))))
+                                         where o.account_id = any (v_by_words))))
@@ -835 +870,2 @@
-                           where s.account_id = any (v_person_only)
+                           where (s.account_id = any (v_person_only)
+                                  or (s.account_id = any (v_full) and s.id = any (v_kept_by_choice)))
```
</details>

<details><summary><code>app.privacy_erasure_items()</code></summary>

```diff
@@ -44 +44,2 @@
-      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, s.whose
+      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker,
+             case s.whose when 'asked' then 'unclear' else s.whose end
@@ -46 +47 @@
-       where s.whose in ('unclear', 'asker')
+       where s.whose in ('unclear', 'asker', 'asked')
@@ -48,2 +49,4 @@
-      -- On a customer that is theirs alone, everything.
-      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker, 'asker'
+      -- On a customer that is theirs alone, everything, but what somebody else asked there.
+      select s.kind, s.record_id, s.entity_id, s.at, s.names_asker,
+             case when s.whose = 'asked' and s.kind = any (app.privacy_asked_kinds()) then 'unclear'
+                  else 'asker' end
@@ -57,0 +61,4 @@
+      -- On any other, what they or somebody on a number of theirs asked there.
+      select e.kind, e.record_id, e.entity_id, e.at, e.names_asker, 'unclear'
+        from app.privacy_asked_elsewhere(v.full_accounts || v.person_accounts, v.people) e
+      union all
@@ -99 +106,5 @@
-    select l.kind, l.record_id, l.entity_id, l.at, l.names_asker, i.choice,
+    select l.kind, l.record_id, l.entity_id, l.at,
+           -- An enquiry's words name nobody: it says whose it is itself.
+           l.names_asker or (l.kind = 'lead' and exists (
+             select 1 from public.opportunities o where o.id = l.record_id and o.contact_id = any (v.people))),
+           i.choice,
```
</details>

### 25-12-2026, the lead: what a merge with the leads will ask

`feat/vs-leads` is ready (`33582219d`) and goes to `main` first; this branch then takes `main` in. Seat 9 tried it: 19 files clash, among them `call-queue.ts`, `dial-plan.ts`, `customers.ts`, `next-best-action.ts`, `calling-screen.tsx`, `calling-parts.tsx`, `lead-workspace.tsx` and `leads-screen.tsx`, and both have a migration 0477 (this one moves). One thing no conflict shows: `leadCustomer()` in `queries/crm/lead-parts.ts` has to take `PERSON_TO_ASK_FOR`; write a test that fails without it. Finish the fixes first and report them; the merge is a step of its own.

### 25-12-2026, seat 8, for the lead: `fix/fu-erase-own` needs two test mends before its CI run

**The first of the two is in there since (`e4cc46759`). The second is not, at `1a3af2ccd`;** it comes with this branch.

Found here on its text (`327f5eba4`); that branch is seat 20's now, so nothing was pushed to it. No product code is concerned. Both mends stand on this branch and are two lines:

- `packages/domain/tests/security/command-inputs.ts`, line 402: `seen: { version: 'v1', choices: [] }` becomes `seen: { version: 'ab'.repeat(16), choices: [] }`. The mark's new schema refuses `'v1'`, so 19 cases of `agent-refusals.test.ts` fail.
- `packages/domain/tests/commands/shared-erasure.test.ts`, "what is the asker's goes, or is told", the insert into `document_intakes`: add `review_reason` with the value `'identity_paper'` before `created_by`. Without it `phase4-sweep.test.ts` fails when it runs later on the same database.

### 25-12-2026, 15:55, the lead: both checks are read; one more round, in two steps

Two thorough checks, thank you, seats 11 and 4. **R1 and P12 block the merge.** The round goes to seat 10, in two steps, because `feat/vs-leads` draws every one of the pages anew.

**Step 1, now, on this branch: whose words go to whom.**
1. **R1:** a `person_set` answers an enquiry nobody could name only when it names somebody the lead did not have before it, and says which enquiry it answers. Naming the person already there, and "Add a number", answer nothing. Where nothing says which was meant, the words stay "of somebody else" and are asked about: withheld is the safe side. The four readers (`privacy_shared_records()`, `privacy_asked_elsewhere()`, the case's `ASKED`, `anotherAsked()`) ask one function.
2. **R2:** a lead that names somebody who stays is never offered whole at another's erasure; only what stands on it since the other asked, with the answers written since.
3. **R3:** the `lead_created` entry of a known customer carries `contactId`. **R4:** the lead that is kept but has nobody left to call is archived, and the question before the erasure says so.
4. **P15, P17, P20, the rest of P4** (the case and the answer do not say "we could not tell" of a record that names the person), and **P14's half in the data**: that a quote's message was stopped, when and why, is a fact the quote can be read with; the page comes in step 2.
5. The three missing tests of seat 11, and R1's as the check describes it: the copy read after "Who asked?" with the person already there, with another one of theirs, and with "Add a number", in both orders with the erasure.
6. `report: fu-lead-asker data mends`. Seat 11 looks at exactly this once more.

**Step 2, once `feat/vs-leads` is in `join/two` (the lead says when): the join and the pages.**
1. Take in `origin/join/two` by one merge commit; the four migrations move behind its last. **`app.visit_booked_check()` there calls `app.whatsapp_customer_chat()` with four arguments, and this branch drops that one:** give it the project's lead, with a test that asks the question. `slot-dialog.tsx` is gone there; the visit's page says who asked. "On the staff" is `app.on_staff()`.
2. **P12, P13:** the number, the plan of the call and the rules belong to the lead **and** its person, and go when either changes. **P16, P19, P22** and P14's page, with *Send it to …* where the message was stopped.
3. **P21:** a test for each page that shows who asked; each seen red once with the customer's name put back.
4. `report: fu-lead-asker joined`.

P18 (a person taken off a customer) is a topic of its own, after the customers' pages.

### 25-12-2026, seat 10 (lane 1167): the data mends

Step 1 of the lead's word of 15:55, its six points; nothing of step 2. By Opus 5.6 at high in the cloud VM, on 54331; no skill was loaded, since no table and no command was added. `0480`, `0482` and `0483` below are this branch's own migrations; lines are those of the last code commit, `2d628b02b`.

**For seat 11, first:**
- **One function says who asked on an enquiry: `app.lead_asked(leads)`** (`0480`:815). Nothing else in the database or the code reads those facts of an entry, and a test holds it (below).
- **An enquiry nobody could name is answered in two cases only**, decided in `app.set_lead_person()` (`0482`:92 to 118) and written on the `person_set` as `answers`: a form under the very name of the person now named, unless another of the customer's people has that name too; and the entry that made a lead which named nobody, since a lead names who made it. All else stays somebody else's.
- **A `person_set` of the old form answers nothing.**
- **A new kind of record is asked about at an erasure, `answers`:** the consumer number, the bill and the sizings written on somebody else's enquiry since the person asked there. It stands in the place of that enquiry, which is never offered.

#### The points
| Point | What was done | Where | Its test (`packages/domain/tests/commands/whose-words.test.ts` where no file is named) |
|---|---|---|---|
| R1 | As above. The press with the person already there, "Add a number", another of theirs, or somebody new under another name leaves the form's name, words, number and bill in nobody's copy, asked about at every erasure, and said on the lead's page still | `0480`:815, `0482`:92; the entry: `set-lead-person.ts` (`answers`) | "gives its words to nobody when it names …" (4), "keeps them the stranger's when the press, with …, comes … an erasure" (6: three presses, both orders), "gives a number to a person on their own lead", "gives a lead nobody was known for … up to the stranger's form" (seat 11's c), "gives them to the one it was", "answers every form under that name", "answers nothing when two … have that name", "is answered by no entry that does not say so" (the old form) |
| R2 | A lead that names somebody who stays is not offered at another's erasure, on a shared customer or on another's. Offered are the notes, tasks, notes to a colleague and the site since, and `answers`. The lead, its person, its campaign and what was answered before stay | `app.privacy_lead_of_other()` `0480`:853, `app.privacy_facts_since()` :864, `app.privacy_erasure_items()` :1285, the erasure :1656 on | "an enquiry of somebody who stays, on which another asked" (7 of its 8); `asked-by-another.test.ts`, `shared-erasure.test.ts`, `set-lead-person.test.ts`: their older cases say it so now |
| R3 | The `lead_created` entry of a customer known before carries `contactId`, by the form and by an integration; where nobody could be told it says `asker: unknown`, as a repeated enquiry does. A lead only *said* to be somebody's while two were joined is told by the `person_set` | `0480`:331, `create-lead.ts` `leadCreatedActivity()` | "a lead made while two customers were joined" (4), "the entry of a lead typed in …" |
| R4 | A lead kept on a customer erased whole is archived with it, its words kept as chosen. The record's own row says so before the choice, and the last question counts them | the erasure `0480`:2155, `archives` :1285; `erasure-choices.tsx`:134, `privacy-dialogs.tsx` | "an enquiry kept on a customer whose last person is erased" (2); `erasure-choices.test.tsx`, `erase-points.test.tsx` |
| P4, the rest | A kept lead that named the person is told with the reason `others_asked` ("someone else asked on them too, so we keep what that person told us"), not "we could not tell". The case's introduction no longer says that we can't tell. A name a form gave is headed "Name given with an enquiry" | `0480`:2291, `PRIVACY_KEPT_REASONS`, `en.json` | "goes with the one it names …"; `erasure-choices.test.tsx`, "never says that it could not be told …" |
| P15 | Nobody named and nobody standing in: "We don't know who asked. Choose who, to see their number.", with "Who asked?" | `calling-parts.tsx`:91 | `who-asked.test.tsx`, "never says that a person has no number …" |
| P17 | A number that is none: the lead form's sentence, at its field. A number of a colleague's customer: "This number belongs to a customer a colleague looks after. Leave the number out and save the name." One name twice passes when both have a number and the numbers differ | `actions/lead-person.ts`:51, `lead_person_number_held`, `0482`:58 | `actions/lead-person.test.ts` (6), `set-lead-person.test.ts`, "one name twice on a customer" |
| P20 | Both halves. A note written in one step with the person's own entry is in their copy, whoever the lead names. The Read me then says "You also asked on an enquiry that is in another person's name …"; the other sentence says "by somebody else, or we could not tell who made them" | `0480`:2636 (`v_mine`), `askedOnOthers` :2669, `export-event.ts` | "gives the one who asked on it his own words"; `export-note.test.ts` |
| P14, the data | `quotes.message_stopped_at` and `message_stopped_for` (`person_changed`), columns of the quote, so whoever reads the quote reads them and nobody else; no request role may write them. Set where a message on its way is stopped and where one is stopped as it would go. `QuoteDto.messageStopped` carries it; no page shows it yet | `0482`:139, `0480`:3194, `quote-dto.ts`:240 | `whatsapp-quotes.test.ts`, "is nobody when another person is named …" (both ways, a second role, another company) |
| Seat 11's three | A sizing since; an order since; `app.privacy_copy_left_out()` called past its read | | "gives up a sizing made since", "leaves an order made since out …", "tells what a copy leaves out only to whoever answers such cases" |

**Found on the way and mended with R2,** because the lead's own audit rows are no longer blanked whole there:
- What `crm.lead.ingest` and `crm.lead.qualification.set` wrote into the audit trail since the person asked holds the consumer number. It is blanked with `answers` (`0480`:1956), and so is the row of a site that goes.
- A note the staff typed on a lead of a customer the person is not on left its words in the audit trail. It is found now by its moment and words, as on a shared customer (`0480`:1945).

#### Who gets which words
*Son*: he filled in the form from his father's phone. *Before* is `9af770640`.

| After the form and then … | In the father's copy | In the copy of the one named | In the son's copy | At the father's or the named one's erasure | At the son's own erasure |
|---|---|---|---|---|---|
| nothing pressed | before and now: nothing of the son's | | nothing; the Read me says so | asked: the lead, his name, his words | before: the lead whole and the words; **now:** the words and the answers, never the father's lead |
| the person already there | before: **all of the son's**; now: nothing | the same person | as above | before: **nothing asked**; now: as with nothing pressed | before: not found; now: as above |
| "Add a number" for the person already there | the same | before: all of it; now: nothing | as above | the same | as above |
| another of theirs (Sita) | nothing | before: held back as far as another was named before, else **all of it** (seat 11's c); now: nothing | as above | before: as far as another was named before; now: asked, the name and the words | as above |
| the son by the name he gave | nothing | he is the one named | before: nothing, since the lead named his father before; now: his own words, and nothing else of that time | asked, at either's | asked |
| the son, by a `person_set` of the old form | nothing | the same | nothing | asked, at either's | asked |

| The erasure and the press | What is gone | What remains |
|---|---|---|
| The press first, then the father erased, the son's words kept | The father's name and number; his own note where the lead was his | The lead, naming Sita; the son's words, in no copy of hers, asked about at her erasure |
| The father erased first, then the press | the same | the same |
| Asha stays, Bhanu asked on her lead, Bhanu erased with everything chosen to go | Bhanu's name, number, words, his bill and number on the lead, and those in the audit trail | Her lead open and hers, her own consumer number from before, her note, her copy whole. **Before: her lead was blanked and archived** |
| The other order: Asha erased, the enquiry and Bhanu's words kept | Her name, number and note | The lead, naming nobody, open while Bhanu is on the customer; Bhanu's copy holds his words |
| Bhanu's own lead made while joined, then undone; erased at his or at hers | The lead, his words, consumer number and village | The other of the two, whole. **Before: at hers nothing was asked, and her copy held it** |
| A father alone, erased, the son's enquiry kept | The father | The lead with the son's words, archived. Before: open, with nobody to call |

#### The readers of the one function
`app.lead_asked()` answers, for each thing an enquiry's history says, who (`asked`, `answered`, `other`, `unknown`, `named`, `before`), the number, when, and from when their words may stand on it. It is no definer: it reads as its caller reads, so what is out of sight answers nothing; `search_path = ''`, closed to `public` and `readonly_reporter`, read on both pools, empty for another company ("tells who asked as far as the caller reads the history").

| Reader | Where |
|---|---|
| `app.privacy_shared_records()`, and through it the case, the erasure and the copy | `0480`:1045 |
| `app.privacy_asked_elsewhere()` | `0480`:928 |
| The case's `ASKED` | `queries/privacy/items.ts`:64 |
| `anotherAsked()`, the lead's page | `queries/calls/call-queue.ts`:360 |
| `app.set_lead_person()`, to decide what is answered | `0482`:98 |
| `app.privacy_export_records()`, for a person's own words and the note's sentence | `0480`:2637, :2665 |
| `app.privacy_item_said()`, so that a choice about `answers` is asked again when somebody else has asked since | `0480`:1268 |

**No fifth reader keeps a rule of its own:** `privacy-shared.test.ts`, "goes by one function for who asked on an enquiry, wherever that is read", looks through every function of `app` and the source of `domain` and `web` for a read of `asker`, `askedOn`, `personBefore` or `answers`. It finds `lead_asked` and `whatsapp_queue_milestone`, which looks only for a change of person since a quote was sent. The history on a page (`timeline-row.tsx`) prints an entry as it was written and decides nothing.

#### The migrations
- **0480 and 0482 were changed where they stand, and 0483 added.** The rule forbids editing an applied migration, and the builder's file one that is on `main`. This branch's are on neither `main` nor `join/two`, and nothing hosted exists. A fifth holding the bodies would have written four of the longest functions whole a second time. 0483 is drizzle's own (the kind `answers`, the two columns of `quotes` with their check, both checks `NOT VALID`).
- **For step 2: five files move now, not four.** 0483 has to come after the erasure's own check of the kinds; the functions name its columns when they run, not when they are made.
- `db:generate` finds nothing; `db:docs` and `machines:docs` are written.
- The bodies, by the lines, each against its latest text on this branch (0478 for the two that this branch had not written before):

| Function | Lines | |
|---|---|---|
| `lead_asked`, `lead_facts_held`, `privacy_lead_of_other`, `privacy_facts_since`, `privacy_answered_since` | new | the first, second and fourth for `app_user` and `app_reader`, no definers; the other two for no request role |
| `ingest_lead_write` | +10 −3 | `contactId` for a known customer; `factsBefore` |
| `privacy_asked_elsewhere` | +34 −21 | by the one function; `asked_since`, `answers`, the site, the notes to a colleague |
| `privacy_shared_records` | +12 −21 | by the one function; `answers` |
| `privacy_asked_kinds`, `privacy_item_said` (0478) | +1 −1, +8 −0 | `answers` |
| `privacy_erasure_items` | +11 −5 | R2, `archives`; one column more, so dropped and granted anew as it was |
| `erase_privacy_subject` | +76 −8 | `answers`, the trail, R4, `others_asked` |
| `privacy_export_records` | +30 −7 | P20 |
| `whatsapp_queue_milestone` | +4 −0 | P14 |
| `set_lead_person` | +46 −9 | R1, P14, P17; one column more |
| `privacy_copy_left_out` | +1 −1 | `asked_since` |

- **No name, number or word of a person is in an entry's payload, an audit row or an event of this change:** `answers` holds ids, `factsBefore` the names of two fields. A list of ids now passes the payload's check (`activity.ts`, with a test); words beside them do not.
- **Speed:** `app.lead_asked()` on 60,945 entries, 300 on each of 200 leads: 1.2 ms for one lead, 8.7 ms for 200, by `activities (opportunity_id, created_at, id)` in each month.

#### Each mend taken out
Planted one at a time in the function on 54331, the cases run, the function put back and compared with what it was.

| Taken out | Cases that fail | One of them |
|---|---|---|
| R1: a person_set answers whatever was asked before it (the old rule) | 8 | "gives its words to nobody when it names another one of theirs" |
| R1: the same, also when it names the person already there | 10 | "gives its words to nobody when it names the person already there" |
| R1: the name given is not looked at | 6 | "gives its words to nobody when it names another one of theirs" |
| R1: two people of that name | 1 | "answers nothing when two of the customer’s people have that name" |
| R1: the maker of a lead nobody was known for is not answered | 2 | "gives a lead nobody was known for to the one named, up to the stranger’s form" |
| R2: a lead of somebody who stays is offered whole | 5 | "is never offered whole: only what stands on it since, with what was answered since" |
| R2: what stood before is not known | 1 | "is never offered whole: only what stands on it since, with what was answered since" |
| R2: sizings since stay | 1 | "gives up a sizing made since, and nothing made before" |
| R2: the trail of an answer stays | 1 | "takes what the staff wrote down since from the audit trail with it" |
| R3: the entry of a known customer names nobody | 3 | "is in the copy of the one who made it as far as he wrote it, and in no other" |
| R3: only said to be his | 1 | "is not hers either when it was only said to be his" |
| R3: its village is not asked about | 1 | "is asked about at his, with its village, and goes" |
| the trail of a note on a customer they are not on stays | 1 | "takes what the staff wrote down since from the audit trail with it" |
| R4: the kept lead stays in work | 1 | "is archived, since nobody is left to call, and the question says so" |
| R4: the question does not say so | 1 | "is archived, since nobody is left to call, and the question says so" |
| P4: a lead that names him is told as maybe another’s | 1 | "goes with the one it names, but for what is chosen to stay, and the other keeps his" |
| P20: his own words are left out | 2 | "goes with the one it names, but for what is chosen to stay, and the other keeps his" |
| P20: he is told that others asked | 1 | "gives the one who asked on it his own words, and tells him so" |
| seat 11: the copy keeps the sizings since | 1 | "gives up a sizing made since, and nothing made before" |
| seat 11: an order since is told by the lead’s person | 1 | "leaves an order made since out of the copy of the one it names" |
| seat 11: privacy_copy_left_out without its check | 1 | "tells what a copy leaves out only to whoever answers such cases in the company" |
| P14: a message stopped on its way | 1 | "is nobody when another person is named before it is on its way, and then the sender is told" |
| P14: one stopped as it would go | 1 | "is nobody when another person is named before it is on its way, and then the sender is told" |
| P17: one name twice | 1 | "is two people when their numbers differ, else one to be chosen from the list" |
| P15: the sentence names the customer again | 1 | "never says that a person has no number where nobody is named and nobody stands in" |
| P17: a number that is none goes on as it was | 3 | "says of "12345" what a number looks like" |
| P4: the introduction says that we can't tell | 1 | "never says that it could not be told whose a record is that names the person" |
| R4: the row does not say it is archived | 1 | "says that an enquiry kept with nobody left to call is archived, and of no other" |
| R4: the last question does not count them | 1 | "says how many enquiries that stay are archived, since nobody is left to call" |
| P20: the Read me does not say it | 1 | "says to the one who asked on another’s enquiry that it is that, and not that others did" |

All 30 are caught (the first five were run on `1a533b19`, before the cases of both orders were made six); the last six were planted in the source of `web` and put back.

#### Checks
| Check | On | Result |
|---|---|---|
| Typecheck of contracts, db, domain and web; `format:check`; copy-lint; `db:generate` (nothing to do) | `1a533b19f`, domain again on `2d628b02b` | clean |
| ESLint by its own exit code, folder by folder: contracts `src`; db `src`, `tests`; domain `src/commands`, `src/queries`, `src/crm`, `src/privacy`, `src/activities`, `tests/commands`, `tests/security`; web `components/privacy`, `components/calling`, `actions`, `workers/privacy`, `screens` | the same; `tests/commands` on `2d628b02b` | each 0 |
| Unit tests | `1a533b19f` | contracts 392, db 249, domain 4,553, web 3,750 (1 skipped); none failed |
| The production build and the page weights | `1a533b19f` | clean; every page within its limit: Calling 198.9 of 199 kB as before, the privacy case 187.4 of 189, the quote 205.8 of 208 |
| db: enum-sync, privacy, grants, shared-writes, phase4-sweep, lead-makers, the role matrix | 54331, `f7c9c41ce` | 778 passed |
| domain: whose-words, asked-by-another, set-lead-person, lead-person, shared- and joined-erasure, privacy, import, quotes, agent refusals, errors, the reads of several companies | 54331, by `1a533b19f` | all passed; `whose-words` once more on `2d628b02b`, 34 |
| **The whole security suite and `db:verify`,** once, from the first test, on an empty database of its own (54340), so the five migrations ran on it as they stand | `2d628b02b`'s code (12:51:49 to 13:23:08 UTC) | `INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 4,000 passed (126 files), domain 3,949 (225), web 1,004 and 3 skipped (84); none failed |

An earlier run of the suite was cut off when the VM restarted at 12:49 UTC; nothing of it is counted. No file but this one has changed since `2d628b02b`.

#### Decisions taken
1. **A lead's maker is who it names.** So "Who asked?" on a lead that named nobody answers the entry that made it, and never a later enquiry under another name or none.
2. **A later enquiry from a family's phone with no name is answered by no press.** Nothing says which was meant. Nothing is lost by it: whoever is named after another is held back from the start anyway.
3. **"Vikas Kumar" is not "Vikas".** Only the same name answers. The words then stay asked about and in no copy, and Calling goes on saying that another person asked. Step 2 can offer "Is this who asked as Vikas?", if the lead wants it.
4. **What a field held before is known by its name, not by who wrote it.** A consumer number that stood there and was written over since the other asked counts as the lead's person's and stays. On an entry written before this change, which does not say what stood before, all the answers are asked about, with their values shown.
5. **The person's own words in a copy are the note of their own entry.** The consumer number and the bill of the same form are not given, and the Read me says that the rest is not there.
6. At a person's own erasure their words on another's lead are still asked about, not taken unasked.
7. The village given with a lead made while two were joined is asked about at its maker's erasure, unless other work stands at that place.

#### What step 2 must know
- `QuoteDto.messageStopped` is there for P14's page. **A stopped quote cannot be sent again by any command today:** the quote stands as `sent`, and where the message had been queued its milestone row stands too, so *Send it to …* needs a small command of its own, which also empties the two columns.
- `CallLeadDto` is unchanged. `PrivacyItemDto` has `answers` and `archives`; `QuoteDto` has `messageStopped`.
- `vs-leads` draws the number's part anew: P15's sentence is the condition `!lead.contactName` (`calling-parts.tsx`:91) and `calling.lead.nobodyNamed`.
- On `join/two`, any function that reads who asked from the history has to ask `app.lead_asked()`; the test above fails until it does.
- The pictures of the erasure case and of Calling without a number change in their words.

#### Open
- **A son whose words were kept at his father's erasure, on another customer than his own:** the number's row goes with the father, so at the son's own erasure the enquiry is no longer found by it. That is decision 8 of the fix round, unchanged; it needs the number itself kept on the entry, sealed or as a digest, which is the lead's to decide.
- An erasure's row of a note on another's lead names the customer and the day, and not who else asked, now that the lead has no row there; the row of `answers` does, when there is one.
- **Not run:** the journeys and pictures, and Lighthouse. No screen was opened in a browser: the words were read in the tests of the components.

### 25-12-2026, 18:41, the lead: the leads are in `join/two` (`ccf86e5b8`)

Step 2 may begin as soon as step 1 is reported and looked at: the join, and P12 to P22 on the new pages.

## Review

### Data and rights, seat 11, lane 979

24-12-2026, Opus 5.6 at high, on `b1055122a`, `main` at `63a819c69` and `fix/fu-erase-own` at `c022296fd`. Written as it is found; the verdict comes last. *Slice* is what this branch adds, *before* what was so without it.

#### Findings
| # | Severity | Where | What is wrong, and what it does | Fix |
|---|---|---|---|---|
| 1 | **High**, for the prep (confirmed by the texts) | `0475_fu_lead_asker_rls.sql`, `app.privacy_shared_records()` and `app.erase_privacy_subject()` | **Both are written on an old text of the erasure.** The report says that the erasure's later commits touch "its run file only". They do not any more: against the text taken in here, its migration now changes `erase_privacy_subject()` by +191 −50 lines and `privacy_shared_records()` by +60 −48, changes nine more functions and adds seven. Merged with the files as they stand, this slice's later migration (a) puts the old erasure back, without looking again once an order has closed, the claims and the counts, and (b) makes a second `privacy_shared_records(uuid[], uuid[])` beside the erasure's new one with three arguments, the last with a default: Postgres then refuses each call with two arguments as "not unique", so every copy fails | Make the two again from the erasure's latest text, by hand, with only this slice's lines (listed below), then run this slice's and the erasure's suites on the result |
| 2 | **High** (run) | `app.ingest_lead_write()`, the `enquiry_repeated` row; `app.privacy_shared_records()`, `asked_again`; and the form's `attachEnquiry()` in the same way by the code | **A son's words and bill are given to his father, and stay when the son is erased.** The son fills in the website form under his own name from his father's phone, and it joins his father's open lead. The platform sees that the name is not the father's and rightly names nobody, but it then writes that down nowhere: the row looks as if nothing was known. The lead names the father, so all on it is his. Run, with the son on the same customer on a number of his own: the father's copy held "Please send me the subsidy papers for my own roof", the son's electricity consumer number and his monthly bill; the son's copy held nothing; his erasure asked about nothing | Say it on the row when a name was given and is not the lead's person's (a flag, no name), and let `asked_again` make such a lead unclear, as another person's id does. A case with the note and the answers, for the copy and for both erasures |
| 3 | **Medium**, point 6 is no longer waiting (run on this branch; `main`'s text read) | `app.whatsapp_customer_chat()` on `main` (0473), called by `app.whatsapp_queue_milestone()` and `app.visit_cancel_check()` | **One lead's messages go to two people.** Run with two people of one customer: the quote went to the lead's person, and the confirmation of its order, with its number and "Rs 67,200.00", to the other, who had written last. `main`'s function keeps that rule, for the order, dispatch, visit and handover messages | As the report says: the lead as one more argument, "a chat on a number of that lead's person" between the two order lines of both branches (`p_lock` or not), the old four-argument function dropped, its revoke repeated from `public, app_user, app_reader, readonly_reporter`, and both callers changed in one migration |
| 4 | **Medium** (run) | `app.privacy_export_records()` with `lead`/`asked_again` | **After a join is undone, one customer's copy holds the other's words.** A and B joined, B's person writes on A's lead, the join undone. The row says by id who asked, yet A's copy held "Bhanu words" and B's two consent entries; B's erasure asked about nothing, so they stay. An unclear record is left out of a copy only on a customer others share, and A's is A's alone again | In the copy, leave out what stands on a lead another person asked again on from that moment, or treat `asked_again` by someone not on the customer as shared |
| 5 | **Medium**, *before* (run) | `commands/crm/take-enquiry.ts`, its audit row | **A walk-in's name outlives the erasure.** `crm.enquiry.take` writes an audit row of its own with the typed name and the last four digits, and no aggregate or customer id, so no erasure finds it. After the son's erasure his full name was still in `audit_logs.input_json`, with *Keep* and with *Erase* | An `auditInput` without the person's name and number, as `crm.lead.ingest` has |

#### Against `main` at `63a819c69`, by the texts
- `main`'s 0472 and 0473 redefine none of the functions, checks, triggers, grants or policies that this branch's four migrations do. The numbers alone clash, and the erasure's branch has already moved its two to 0474 and 0475, so this slice's two go after those.
- `app.ensure_account_entity()` (0016, its search path set again in 0024), `app.ingest_lead_write()` (0457) and `app.unmerge_customers()` (0451) differ from `main`'s latest by the brief's lines only.
- `packages/domain/src/sales/quote-whatsapp.ts` conflicts: `main`'s join to the numbers the company uses now and this slice's order both stay.

#### Who is named, each way (run by the commands, the tables read as their owner)
| The case | The form and a walk-in | Website, Meta, Google | WhatsApp, IVR, missed call |
|---|---|---|---|
| Known number, own name | a new customer, its own person | him | him |
| Another name on that number | a new customer, its own person | nobody | the one who has the number, as the brief decides |
| Father and son on one number, the son writes | a new customer, its own person | the son | nobody |
| The same, a third name | a new customer, its own person | nobody | nobody |
| B joined into A, B's person writes | a new customer, its own person | B's person, on A | B's person, on A |
| The same, undone | a new customer, its own person | B's person, on B | B's person, on B |
| A person archived, or erased before, writes again | a new customer | a new customer | a new customer |
| One person typed in on two customers | a new customer | the record of the customer the lead is on | the same |
| Again, on the father's open lead, from the son's own number | the lead stays the father's, the row says the son | the same | the same |

All of them are right by the brief. That the form makes a new customer for a known number is `main`'s rule (a duplicate card), not this slice's.
- **Two at once, one new number,** six pairs: the second waited each time and nobody was named wrongly. A form after a website lead makes a second customer when the names differ, as on `main`.
- **While the lead is open:** a contact cannot be deleted (its key), an erased one's lead is archived and blanked, and no request role may delete a link.

#### Rights (run, 19 roles, companies 1, 2 and both, on both pools)
- A stranger of the company, one of another company and an id that does not exist are refused alike by the table, for every role; no role changes a lead's person or moves a link. Company 2 alone sees no lead, person or number of company 1.
- `account_contacts`: `app_user` may update `role` and the stamps only, and nobody but the owner deletes. Its writers on `main`, here and on `feat/vs-customers` only insert, or are definers, so nothing breaks.
- The events of a lead hold codes only, no person.

- As the lead's owner, each of the six roles that work leads, in one company and in two, on both pools: the list, the queue, the bar with `askedBy`, and the number shown are all the lead's person's.
- Project manager, Accounts, the sizing assistant and the briefing see that person's name in the list, as they saw the Owner's; triage and the Co-pilot get the person's id on the lead and no name.

#### The erasure and the copy (run: one person made eight enquiries by the form, a walk-in and the integrations' command, then every id, text and JSON column of every table searched)
- Each of the two copies held no name, number or id of the other, where the one who asked again was known.
- Name and number after the erasure: only finding 5's audit row, and the answer kept in `idempotency_keys` (name and number), which goes with its key when that expires.
- The id stays, on purpose or as before: on the blanked contact, its consents, its erased lead, the audit rows and the seven `enquiry_repeated` rows, those on the father's kept lead too. It leads to a contact with no name.
- A lead made after a join by a person who then goes back names nobody and is not reached by that person's erasure, as the lead agreed.

#### Finding 2, against before
The same scene with the father's lead emptied of its person, which is how the rules read it before this slice: his copy held no lead, note or answer, and both erasures asked about the lead and the note. With the lead naming him, his copy hands them over and the son's erasure asks nothing. So it comes with this slice.

#### One more, low
| # | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| 6 | Low (run) | `packages/db/tests/security/lead-makers.test.ts` | A fourth way of my own, in `packages/domain/src/commands/crm`, passed the suite (6 of 6): `schema['opportunities']` under a short name, and an insert through a helper that takes the table | Match the bracket form, and count any `.insert(` of a bare name in a file that mentions the leads |

#### Whose the migrations are
0472 and 0473 here are `fix/fu-erase-own`'s, an old text of its 0474 and 0475; they are dropped at the prep and were read only where this slice leans on them. This slice's own are 0474 (the column) and 0475. Its lines to carry onto the erasure's new text: in `privacy_shared_records()`, `contact_id` in `lead_shown` and the person named read first (after the erasure's own `v_theirs` and `v_kept`), `asked_again`, and the two tests in `lead`; in `erase_privacy_subject()`, the wider lock on the leads, `contact_id` in the update of the erased leads, and the emptying of the kept ones. The erasure's update now skips a lead erased before, which is right for the link too. When it looks again after an order closes, an erased person's own `enquiry_repeated` row reads as somebody else's: a case for that belongs in the prep.

#### Not checked
- **No journey was run,** and no screen, picture or dark or narrow page: seat 4's part. I listed the cases of the calling, dialling, leads, walk-in, WhatsApp quote, duplicates, privacy and lead sources specs and read part of the privacy one. None of the listed cases is named for a call or a quote on a customer of two people.
- The web workers themselves (a signed Meta, Google, WhatsApp or website delivery): their code was read to the command, and the command was run. An import was read, not run here; the builder's cases cover it.
- The full suites, the build and the plans again: the builder's figures leave no doubt that asked for it.
- The slice merged with `main` and with the erasure as it is now.

#### Verdict
**Not ready to merge.** Findings 1 and 2 block it. Finding 3 is the open half of the brief's point 6 and belongs in the same round. Findings 4 and 6 can follow; 5 was there before and is a small change. Who is named, the refusals, the rights and the undoing are sound.

### Review, people (seat 4, lane 980)

24-12-2026, Opus 5.6 at high, on `37edd9074`, the production build in the cloud VM. The verdict comes last. *Slice*: this branch brings it. *Before*: so without it. *Erasure*: `fix/fu-erase-own`'s lines. "Tried" is on the screens, with the stored row read beside it; "read" is the code only.

#### Findings
| # | Severity | Where | How a person meets it, and the evidence | Smallest fix |
|---|---|---|---|---|
| P1 | **High**, *slice*, tried | Calling: `calling-screen.tsx:327` (the heading), `:113` (the queue), `calling-parts.tsx:293` (the search). Converting: `lead-workspace.tsx:296`, `lead-board.tsx:54` and `:114`. The number under them comes from `call-queue.ts:373` | **The father's name stands over the son's number.** Hariram (…7181) is the customer, Mukesh (…7182) was joined into him and asked for a rooftop. Mukesh's lead reads "**Hariram Farmer**, Residential Rooftop, New · Phone ending 7182 · Number to dial +91 … 7182 · Say this first: Hello, please note …" (his language, English). The caller rings Mukesh and asks for Hariram. Before, name and number were both Hariram's. Converting heads both leads of a father and son "Bhanwar Convert". The DTO already carries `contactName` and `askedBy`; no screen uses either. Four people of one house on one customer are four equal lines in the queue, the search and the board ("Kamla Fourhouse · Sanganer" four times, all …7180), so a caller rings one phone four times and asks for Kamla each time | One line under the heading on both screens, by the number: "Ask for Mukesh Farmer", and where nobody is known "Not known who asked. This is Hariram Farmer's number." In the queue, the search and the board the person's name after the customer's when the two differ (one more field). The briefs of `vs-leads` and `vs-customers` plan this; then this slice waits for them, or carries the line itself |
| P2 | **High** for what it gives away; the list is *before*, the number is the *erasure's*, tried | `queries/privacy/privacy.ts:302` (the choice), `:189` (`subjectPhoneLast4` of a lead), `commands/privacy/requests.ts` (`assertErasureNamesOne`, asked for an erasure only) | **A copy asked for by lead can be the brother's.** Naresh and Mahesh are on one customer. The case form lists "Naresh Privacy" twice, with nothing to tell the two leads apart. Whichever is chosen, the case says "Naresh Privacy, a lead, phone ending 7191", Naresh's number. The first of them was Mahesh's lead: its copy held Mahesh's note. An erasure by lead is refused here, a copy is not | Refuse a copy by lead as an erasure is, when the customer has several people (one condition and its sentence); and show the lead's own person and number in the choice and on the case, by `contact_id` |
| P3 | Medium, *slice*, tried | `app.privacy_shared_records()`, `lead` with `asked_again` | **The asker's own enquiry is missing from their copy, and nobody is told.** Mahesh asked again and it joined the lead that names Naresh. Naresh's copy then has no enquiry and no note at all, while its Read me says "This is a copy of the records we hold about you". The case page shows the handler nothing either. For an erasure the handler is asked, for a copy not | For a copy, a lead that names the asker is the asker's; only what stands on it since the other asked is left out. Or one sentence on the case and in the Read me that some records were left out because we cannot tell whose they are. Decide it with seat 11's 2 and 4: they touch the same lines |
| P4 | Medium, *slice*, tried | `queries/privacy/items.ts`; the words of the case and of the answer | **The handler is asked without being told what we know.** Naresh's lead names him, yet the page says "we can't tell whether these records belong to this person" and the row says only "Open, Residential Rooftop, on the customer Naresh Privacy". After *Keep* the answer tells him "we could not tell whether they are yours". Both are untrue here | On an enquiry's row: "Names this person. Mahesh Privacy asked again on it." |
| P5 | Medium, *slice*, tried | `leads-screen.tsx:112`, `list-leads.ts` (`customersOf`) | **The Owner is shown as though they had asked.** Vikas filled in the website form from his father Gopal's phone. The lead rightly names nobody, but the list says Contact "Gopal Webfather" as for every other lead, and Calling the same. The item has no `askedBy`, so no screen can tell. It is the builder's question 1; my answer is that the list must say it | `askedBy` on `LeadListItemDto`; in the column "Not known who asked" over the Owner's name |
| P6 | Medium, *slice*, tried; the other half of seat 11's 2 | `app.ingest_lead_write()` | **The name the form gave is kept nowhere.** After Vikas's enquiry his name is in no timeline row, lead, contact, Inbox item or audit row. The company was told who asked, and nobody can read it. Seat 11 found it for an enquiry that joins an open lead; it is the same for a lead made new. The lead's answer 2 covers both if it says so | With that answer: also for a new lead, and shown on Calling, not only on the lead's page |
| P7 | Medium, tried; who is meant is *before*, the id is the *slice's* | `timeline-row.tsx`, `new-lead-form.tsx:115`, `walk-in-form.tsx:102` | **Nobody learns who asked again.** Mukesh asks for a pump from his own number. The form says "Hariram Farmer already has an open lead for this. The enquiry was added to it", the history says "Enquired again", and Calling gives Hariram's number. The row stores Mukesh's id and no screen reads it | "Enquired again: Mukesh Farmer" in the history, and the typed name in the form's sentence |
| P8 | Medium, *before*; the builder's question 2; the dialog tried, the chat chosen by the code | `quote-whatsapp.ts:44`, `send-dialog.tsx` | **A quote goes to another of the family and the dialog does not say so.** Lokesh asked and has no chat. The dialog offers "On WhatsApp … The customer gets the quote document with an Accept button": it is his father's chat. Once Lokesh had written without agreeing it says "the customer has not agreed to get WhatsApp messages", though his father had. Messages of orders, dispatches and visits are seat 11's 3 | Name the person and the last four digits in the dialog ("It goes to Bhanwar Convert, phone ending 7189. Lokesh Convert asked."), and in the refusal whose agreement is missing |
| P9 | Medium, for the lead | the brief's question 2 | **Nobody builds the correction.** `crm.lead.person.set` was put off to `vs-customers`; its run file has `crm.contact.add` and not this. A wrong or empty person cannot be put right on any screen, by anybody | Name it in a brief |
| P10 | Low, *before*, tried | `errors.dial_number_missing`, `calling.lead.noPhone` | **A way out that leads nowhere.** After the Owner is erased, a lead that names nobody says "No phone number recorded … This customer has no main phone number. Add one on the customer page". The customer's page shows Mahesh with a main number, and adding one changes nothing: there is no Owner, and no command makes one | With nobody named and no Owner, the only living person of the customer; else a sentence that says to open the customer |
| P11 | Low, *before*, tried and read | `messages-screen.tsx:155`, `whatsapp-thread.tsx:82`, `ai/concierge/prompt.ts:143`, the quote's document | **The son's chat bears the father's name.** Messages lists two lines "Bhanwar Convert"; the open chat, the quote page and the builder ("Quote for Bhanwar Convert") say the same for Lokesh, and the document takes that name (read). The WhatsApp assistant is given the customer's name for whoever writes (read), so it can greet the son by his father's name | The name of the chat's number beside the customer's; the assistant's file in a slice of its own |

Seat 11's 2 and 3 are not counted again here.

#### Tried and sound
- In the leads list the contact and the number are one person's on every lead that names somebody: the four of a house, father and son, a dealer's three staff, two people of one name (told apart by number), two brothers. A son renamed on the customer's page shows his new name at once.
- A quote sent by a double press went once, to Lokesh's chat, once he had written and agreed, though his father had written last.
- The dealer's three leads each give the number of the member of staff who asked. The firm's name over it is right; who to ask for is not said (P1).
- The brothers: a copy asked for by person holds nothing of the other. After Naresh's erasure his lead names nobody, Mahesh's lead keeps his name and number, and Mahesh's chat and note stay.
- "Record consent" asks who agreed, by name.

- **A join undone** (a double press): each lead goes back with its person, and the list names each with his own number.
- **A lead given to a colleague:** the colleague's list and Calling give the same person and number.
- **No signal:** pressing D says "The answer did not arrive. Check your connection and try again."; no number is shown.
- Calling, the leads list and a customer's page at 1280, 400 and 320 px and with text at 200 %, light or dark: axe clean, nothing wider than the page.

- **Two tabs:** when a number is changed elsewhere, D shows the new number under the old "Phone ending 7182" until the lead is opened again. Low, *before*.
- **A visit:** its details give "Customer Journey schedule customer · Phone +91 … 8872". That customer has no Owner, and the number is another person's, nobody said whose. Low, *before*; the brief leaves the visit's number the customer's. The line by the number that P1 asks for belongs here too.

#### Planted wrong names
Eight, one at a time, each taken out again; without one, 117 of 117 passed in the six domain files that touch the person. All eight were caught: the Owner said to have asked (1 case failed), the form taking the first person (5), the repeat row naming the Owner (1), the customer's name given for the person's in the call bar (2) and in the list (2), the Owner before the asker (5), the quote to the newest chat (2), the intake guessing in a family (13). They hold what the queries answer. No test on this commit reads a person's name on Calling or Converting, which is why P1 passed.

#### Checks, on `37edd9074`'s code
- Passed: the build, typecheck, lint of the touched folders of contracts, db, domain and web, `format:check`, copy-lint, the size budget, `pnpm test` (web 3,407 passed, 1 skipped; all 12 tasks). `check-doc-links.py`: 1 bad link, in `fu-label-files.md`, not this slice's.
- My first eight short browser runs did not go through the machine's lock; all later ones did.

#### Not checked
- **The slice's journeys and the db, privacy, moves and web security files were not run by me.** The fix round's code reached the branch first, and I was told to stop at that.
- A real call or message; the field person's day and the notice of a visit, read only; the payment reminder and the prints, but for the quote's name, read; Converting, the messages and the privacy case on narrow or dark pages; the keyboard beyond Calling's keys; the five pictures of the erasure, which are not made; what the fix round has written since.

#### The builder's questions
1. The list does not say whom it shows: **it must** (P5), and Calling and Converting still more (P1). 2. The quote to another's chat: **right only if the dialog says so** (P8). 3. The sentence about the main number is wrong in two cases, not one (P10). 4. `leadCustomer()` in `vs-leads`: right; until then P1 stands. Point 6's open half: seat 11's 3 stands.

#### Verdict
**Not ready to merge as reviewed.** P1 first, in this slice or by merging it only together with the screens that say whom to ask for; P2 before any real request for a copy, by whoever owns the page. P3 and P6 go with seat 11's 2 and 4, in the same lines. P4, P5, P7 and P8 are small and belong in the round; P9 needs a home; P10 and P11 can follow. Who is stored on a lead, and the number beside it, were right in every household I tried.

### Check of the fixes, people (seat 4, lane 1003)

*The lead answered this check on 25-12-2026 at 15:55 (above: P12 blocks, one more round in two steps). I agree with it and add nothing; what follows is of the code before that round.*

25-12-2026, Opus 5.6 at high, on the fix round's code at `08c7e3ed7`: its production build, on a database that was empty (the four migrations ran on it). The households were made anew by the commands. "Tried" is on the screens with the stored row read beside it.

#### New findings
| # | Severity | Where | How a person meets it, and the evidence | Smallest fix |
|---|---|---|---|---|
| P12 | **High**, tried | `use-call-logging.ts` (`given`, kept by the lead's id only); Calling, and Converting's Calls tab by the same code | **After "Who asked?" the number of the person before stays on the screen, large, under the new name.** Mukesh's lead, D pressed, then "Hariram asked", saved. The card reads "**Hariram Farmer** · Phone ending 2101 · Number to dial **+91 … 2102**": Mukesh's number. It is P1 again, in the one moment the question is made for: a caller who has shown the number, hears who it was, says so and dials again | Let the number go when the lead's person changes (hold `askedBy` beside the lead's id), but keep the moment it was shown for the call's start |
| P13 | Medium, tried | `LeadCall`, "How this call would go out" | **The calling rules shown are the person's before.** Anil's lead said "Can call. Every calling rule is met." Chandan, whose number is on the do-not-disturb list, was named: the same words stayed. D and C were then refused by the server, so the card said "Can call" and "not allowed" together. The other way round, a lead whose number had just been added kept "We have no phone number for this person", with the number above it. Opened anew, both were right | Read the plan again when the lead's person or number changes |
| P14 | Medium, tried | `app.set_lead_person()`, the quote's page | **A stopped quote still says "Sent", and nothing can send it.** The quote was on its way to the father, the son was named, the message was stopped and the caller told once, in a notice that fades. The quote's page then says "Sent" with Withdraw, Re-quote and Record acceptance: no word that nobody got it, and no way to send it to the son but a new quote. The history says "Who asked was recorded", not that a message was stopped. Only the father's chat tells it. A colleague who takes the lead over waits for an answer to a quote nobody has | On the quote's page "Not sent on WhatsApp: another person was named on the lead", with "Send the quote" again; the count of stopped messages in the history row, which holds it already |
| P15 | Medium, tried | `call-queue.ts` (`contactName`), `calling.lead.noPhone`; what is left of P10 | **"We have no phone number for Mahesh Privacy", and we have.** After the Owner's erasure the customer is named after Mahesh. The kept lead names nobody and there is no Owner, so the sentence takes the customer's name. His other lead gives his number. "Add a number" does lead out: Mahesh stands there with it, and one choice mends the lead | Where nobody is named and nobody stands in: "We don't know who asked. Choose who, to see their number." |
| P16 | Low, tried | `who-asked-dialog.tsx` | **What is typed is lost by one stray tap.** A tap beside the question closes it, and the name and the reason are gone; so does a look at another choice empty the name. With one hand on a phone that is likely | Keep both in the state of the question, and do not close it by a tap outside once something is typed |
| P17 | Low, tried | the same; `set-lead-person.ts` | **Three answers that do not help a caller with somebody waiting.** A number of five digits: "Some details are missing or incorrect", not what a number looks like. A number of a colleague's customer: "A colleague already looks after this customer. Ask your team lead to pass this lead to them", though this customer is the caller's own; that the name can be saved without the number is not said. A second person of the same name (a father and his son) cannot be added at all | The lead form's own sentence for the number; "This number belongs to a customer a colleague looks after. Leave it out and save the name."; for one name twice, a number that differs lets it pass |
| P18 | Low, tried | the same | **A mistake is taken back only in part.** The person before is chosen again in the same way, with a reason, and both steps stand in the history. The wrong new person stays on the customer with their number, for good: no screen takes a person off. From then on that number has two holders, so the next enquiry from it names nobody | In the areas of customers: take a person off who has no lead and no record |
| P19 | Low, tried | `send-dialog.tsx` | When somebody else was named while the dialog stood open, it rightly refuses and shows "What you read" and "Now", but above it still says "Lokesh asked. Bhanwar is another person of this customer", when the lead names Bhanwar by then | Take who asked from the same fresh answer |
| P20 | Low, tried | the copy's Read me, `export-note` | Mahesh asked again on his brother's lead, by his own number and name, and the row holds his id. His own copy leaves out his words of that day and says "Some enquiries on your phone number were made by somebody else". That is not so here: it was he | Give a person what stands with their own `enquiry_repeated` row; else the sentence without "by somebody else" |

| P21 | Medium, tried | `calling-screen.tsx`, `lead-workspace.tsx`, `lead-board.tsx`, `calling-parts.tsx`, `leads-screen.tsx`, `slot-dialog.tsx` and their tests | **Most of the places P1 and P5 were mended in are held by no test.** With the customer's name put back by hand, one place at a time, all 160 tests of these folders pass: for the headings of Calling and Converting, the queue, the board, the search, the leads list and a visit's details. Only the shared part is tested by itself, and the journey of `calling.spec.ts` reads Calling's heading. `feat/vs-leads` draws every one of these pages anew, so the merge can lose P1 with all checks green | One test of the finished page for each: the name over the number is `askedBy`'s, on Calling, its queue and search, Converting and its board, the list and a visit. Before the merge |
| P22 | Medium, *before*, tried; the area of messages | `whatsapp-chats.tsx` | **On the son's lead Converting offers the father's chat to write in.** Lokesh has none; the page shows "Bhanwar Convert, +91 … 2109" with its reply box open under Lokesh's heading, and says nothing of it. It takes the customer's chats, the newest first, and does not follow "Who asked?" | The chat of the lead's person first; for another's, the sentence the send dialog has |

#### P1 to P11, by the ways they were found
| # | Now | The test that holds it, tried by taking the mend out |
|---|---|---|
| P1 | **Mended where I found it, open in one moment (P12).** Mukesh's lead: "Mukesh Farmer, Customer: Hariram Farmer, Phone ending 2102, +91 … 2102", his English line. The four of a house are four lines by name in the queue, the search and the board; the dealer's three staff by name with the firm under them; Converting heads Lokesh and Bhanwar apart; a visit names the holder of its number. Two of one name are still equal lines, told apart by the number only. A call not saved is still told by the customer's name ("The call with Mateshwari Pumps may not be saved") | The shared part: caught. The pages: **not caught** (P21), but for Calling's heading in the journey |
| P2 | **Mended.** The choice gives each lead its own person and number, and a copy by lead is refused with "Log the case for the person who asked, not for the lead" | Caught, 4 cases |
| P3 | **Mended.** Naresh's copy holds his enquiry and his note; the Read me and the case say what is left out. One sentence is untrue for the one who asked himself (P20) | `asked-by-another.test.ts`, read |
| P4 | **In part.** The row now says "Names this person. Mahesh Privacy, phone ending 2112, asked on 25-12-2026. Somebody who gave the name Pooja Thirdname …". Above it still stands "we can't tell whether these records belong to this person", and after *Keep* the answer still tells Naresh "we could not tell whether they are yours", for the enquiry that names him. The name a form gave is listed among the notes as a bare name, with no word of what it is | `who-asked.test.tsx`, read |
| P5 | **Mended** in the list, the queue, the search and Calling | The list's words: **not caught** (P21); the answer behind them: caught |
| P6 | **Mended.** "Another person asked on this number, as Vikas Webson", on Calling and in the history, for a new lead and for one joined. Whose copy such words go to after a press on "Who asked?" is seat 11's R1; I did not see it, since I read no copy after that press | `set-lead-person.test.ts`, read |
| P7 | **Mended.** "Hariram Farmer already has an open lead for this. The enquiry from Mukesh Farmer was added to it", and "Enquired again: Mukesh Farmer" | Caught for the form |
| P8 | **Mended.** "It goes to Bhanwar Convert, phone ending 2109. Lokesh Convert asked …"; the refusal names whose agreement is missing; a change meanwhile is refused and shown (P19 beside it) | `who-asked.test.tsx`, `whatsapp-quotes.test.ts`, read |
| P9 | **Mended**, built here: below | Caught: a colleague written over, a message still sent |
| P10 | **In part.** The way out leads to where it helps; the sentence can be false (P15) | `who-asked-dialog.test.tsx`, read |
| P11 | Left to the areas of customers and quotes, as ruled. The same two places are still so | none |

The person who left (N9 of the brief's household, a number given on): there is still no way to take a person off a customer (P18). A lead of theirs can now be given to another.

#### "Who asked?" in the middle of a call
- **How long.** One of the customer's people: four presses (the button, the person, the field, Save) and at least three letters typed. By keyboard one Tab from the heading, then 1.4 seconds for a machine that knows the way; the question stands in 0.2 seconds. Nearly all of a person's time is the reason, typed on a phone with a customer waiting. Smallest help: "They said so on the phone" as one press, with the field for anything else.
- **The call is not lost.** Opened while it rang, saved while it was on the line: the bar went on, ended, and the outcome was saved. Digits, N and D pressed on a choice saved no outcome and moved no lead. Left open for 30 seconds while the call ended, it kept what was typed and gave the focus back to its button.
- **Refused as it should be:** a name the customer has, five digits, a colleague's customer's number, nothing typed (P17 on the words). A new person with a name only: "We have no phone number for Vikas Webson", with "Add a number", which opens on him and asks for that alone.
- **No signal:** opened or saved, "The answer did not arrive. Check your connection and try again", and what was typed stays. A double press made one person.
- **A colleague at the same moment:** nothing is written over; "What you read: Kamla. Now: Dinesh", and the second press saves.
- **After it,** the name, the last four digits, the opening line's language, the script's card and the queue follow at once. The number already shown and the calling rules do not (P12, P13), nor the chat (P22). The quote on its way to the father was not sent, and the chat says why; the quote's page does not (P14).
- **Who may:** asked of the server, a caller for another's lead and one of another company get "not found"; Accounts, the project manager, the field engineer, HR and the inventory manager are refused; the General Manager passes. A team lead with a team was not tried by me.
- **Sizes:** 1280, 400 and 320 px, light or dark, and letters at 200 %: axe clean, nothing wider than the page, the button, the choices and Save at least 44 px high on a phone. At 320 px the question is longer than the screen and scrolls; at 200 % it is about four screens long to Save.

#### The brothers, whole
- **The copies, file by file.** Naresh's holds himself, his number, his enquiry, his note, his place and his chat; Mahesh's the same of his. Neither holds the other's name, number, note, chat or web message, nor the third person's.
- **The case** says under "What is not in the copy" whom the enquiry names, that Mahesh and "somebody who gave the name Pooja Thirdname" asked on it, by the numbers' endings and the day.
- **The erasure of Naresh** asked 5 questions; with his name erased and the others' words kept, his name, number, note and chat were in no text or JSON column of any table. The customer is named after Mahesh.
- **Mahesh after it:** his lead, number, note, chat and web message stand, and Calling gives his name over his number. The kept lead names nobody (P15).

#### Checks
- **The journeys**, pictures ignored: calling, converting, privacy, whatsapp-quotes, leads, customers, click-to-dial, schedule, duplicates, the incoming call and the walk-in, 91 passed in each of light, dark and phone; none failed, none tried twice.
- **Planted faults:** 13. Six were caught (above and the Owner said to have asked); seven in the pages were not (P21).
- **The db security suite,** whole: 3,999 passed. The domain files of this slice and its neighbours, `tests/security` with them: 919 passed in 39 files. The web files that touch it, named one by one: 283 passed in 16 files, run without the machine's lock at the lead's word, with nothing else running.

#### Not checked
- Web's other security files and domain's: the round's own figures, on `738da13a5`.
- A copy read after "Who asked?" (seat 11's R1), an erasure of the name a form gave with *Erase* chosen, and a team lead with a team pressing "Who asked?".
- Orders, dispatches, handovers and payment reminders on their way when the person changes: the quote alone was tried on the screens.
- P12 on Converting: the same code, read and not tried. A real call or message, a screen reader, the pinned pictures.
- Seat 10's round and the merge with `feat/vs-leads`.

#### Verdict
**The code of `08c7e3ed7` may not be merged yet.** First P12, since it puts the wrong number under the right name in the very use the question is made for, and with it seat 11's R1. P21 comes before the pages are drawn anew, or nothing tells when P1 is lost again; P13 and P14 belong with P12. P15, the rest of P4, P19 and P20 are words that are not true, and small. P16, P17, P18 and P22 can follow. Everything else I found in the first review is mended: whom a lead names, whose number stands beside it, whose chat a quote goes to, and what each brother gets and leaves behind were right in every case I tried.

### The fixes checked, data and rights (seat 11, lane 995)

25-12-2026, Opus 5.6 at high, on `046140d0f` (the fix round's report `08c7e3ed7`), with `main` at `f89d5d880`. The verdict comes last.

#### What the fixes brought (run, the tables read as their owner)
| # | Severity | Where | What is wrong | Smallest mend |
|---|---|---|---|---|
| R1 | **High** (run) | `app.privacy_shared_records()`, `asked`; `app.privacy_asked_elsewhere()`; the case's `ASKED` in `queries/privacy/items.ts` and `anotherAsked()` read it alike | **One ordinary press gives the stranger's words back to the lead's person, which is finding 2 again.** Any `person_set` after an enquiry nobody could name counts as its answer, also when it names the person the lead already had. Run twice. (a) Vikas's form on Mohan's lead, then "Who asked?" saved with Mohan, whom the dialog has chosen as it opens: before it, Mohan's copy held nothing of Vikas's; after it, his name, "my own roof" and his consumer number, no word that others asked, and Mohan's erasure asked about nothing. (b) The same by "Add a number" for Sita, who had none, on her own lead: Vikas's name, words and number are in her copy. (c) A lead that names nobody, from a call on the family's phone, then Vikas's form on it, then the lead said to be Sita's: the same | A `person_set` answers only when it changes whom the lead names (`personBefore` is not `contactId`), and an entry of `other` only when it names somebody of the name given; in all four places, with a case for each of the two ways |
| R2 | **Medium** (run) | `app.privacy_asked_elsewhere()` with `app.erase_privacy_subject()` | **"Erase" at Bhanu's erasure takes Asha's own enquiry.** She is a living customer and the lead names her; he only asked on it while the two were joined. The case offers the lead as one record beside his note. With *Erase* pressed on both, her lead was blanked and archived, her consumer number gone and her name off it; by the code the files of its quotes go too. The same stands for a lead of any customer whose number the erased person shares | A lead that names somebody who stays is not offered itself: only what stands on it since the other asked, with the answers written since |
| R3 | **Medium** (run) | `app.unmerge_customers()`, and the `lead_created` entry | **A lead made while two were joined still hands over the other's words.** Ruling 4 mends the enquiry added to Asha's lead. The one Bhanu made himself stays with her after the undoing and names nobody, and nothing on it says it was his: her copy held "Bhanu second", and his erasure did not ask about it. That it stays was agreed; that it is in her copy was not said | The `lead_created` entry of a known customer carries `contactId`, as `enquiry_repeated` does; `asked` reads that kind already |
| R4 | Low (run) | `app.erase_privacy_subject()`, what is kept on a customer erased whole | A father alone on his customer is erased and his son's enquiry kept: the lead stays open in the list and in Calling with no customer name, nobody named and no number, so a caller gets a line with nobody to call | Archive the lead that is kept there, or say it in the question |

**R1 reopens finding 2 of the first review (the son's words and bill given to his father), and no other. The test that should have caught it is `set-lead-person.test.ts`, "answers an enquiry nobody could name, which is then no longer told as another's":** it names a new person of the very name given, never the person the lead has already nor another, and reads the call bar but not the copy. The copies of `asked-by-another.test.ts` are never read after "Who asked?".

#### My findings of lane 979, by the way each was found
| # | Now | Seen by the rows |
|---|---|---|
| 1 | Mended | The bodies, below; this slice's migrations ran on an empty database, and ten files of the domain's suites passed on it (285 cases) |
| 2 | Mended for the form alone, **open again through R1** | The son's form from his father's phone: the father's copy holds neither name, words, consumer number nor bill, and says that others asked; both erasures ask about the lead, the name and the words, with the father alone on the customer too |
| 3 | Mended | Order, dispatch, visit and handover go by the lead's person: `lead-person-told.test.ts` |
| 4 | Mended for an enquiry added to a lead, not for a lead of their own (R3) | Asha's copy holds nothing Bhanu wrote on her lead; both erasures ask. A caller who sees Asha alone gets his id in the history, no name |
| 5 | Mended | The row holds the company, the pipeline and the kind of customer |

#### Whose name, number or address is shown to whom (run, 19 roles, companies 1, 2 and both, owner of the lead or not, both pools)
- Company 2 alone sees nothing of company 1's lead by any read: the call bar, the list, the search, "Who asked?", the history, both parts of a privacy case.
- The search shows who asked to exactly those who find the lead. Inventory, field and HR are refused; triage and the Co-pilot find nothing; sizing and the briefing see the name, as in the list.
- "Who asked?" gives names and last four digits to whoever reads the lead and the customer, never to an assistant. `app.set_lead_person()`, called past the command, refuses whoever does not work the lead, in both companies.
- `app.privacy_copy_left_out()` and the two lists of a case are the Executive's alone. An Executive of company 1 is told of an enquiry in company 2 by its kind and day, no name or word.
- No new table or policy. The two new definers check the permission and the company, set the search path and are closed to `public` and `readonly_reporter`; the three helpers are closed to every request role.

#### The bodies against `main` as it is today (by the texts, each statement)
- `fix/fu-erase-own` is on `main` (#494). Its two migrations there, 0477 and 0478, are word for word those this branch stands on. **Finding 1 is mended:** the four functions of the erasure that this slice writes afresh hold every line of `main`'s but those the report's differences name, and there is one `privacy_shared_records()`.
- The other functions of `main` it redefines stand on `main`'s latest too: `ensure_account_entity()` 0016, `unmerge_customers()` 0451, `ingest_lead_write()` 0457, and `whatsapp_customer_chat()`, `whatsapp_queue_milestone()` and `visit_cancel_check()` 0473. The two checks of 0481 lose no value of `main`'s and add one each (`person_set`, `person_changed`).
- **The numbers do not clash today:** `main` ends at 0478 and this slice's are 0479 to 0482. `feat/vs-leads`, whose own was a 0477, has moved it to 0501: whichever merges second numbers its own after the other's last, with later journal times, or the migrator passes them by.
- **A merge today** has one conflict, `tools/copy-lint/copy-lint.config.json`: both sides' button words stay.
- **One clash that no conflict shows (by the texts), with the slices that wait beside this one** (`feat/vs-leads` at `5747a4740`, which has taken `join/two` in; its migrations run 0479 to 0501, so all four numbers of this slice are taken there). Its 0500, of `vs-visits`, brings `app.visit_booked_check()`, which calls `app.whatsapp_customer_chat()` with four arguments. This slice drops that one for one with five, so the question before a visit is booked would fail when it is asked, not when the migration runs. Whoever merges second gives it the project's lead, as `visit_cancel_check()` does, or its answer is of another chat than the message. None of the others there writes a function or check of this slice.
- **What a merge has to keep, whatever moves:** this slice's four after the erasure's two and after any later migration that writes one of these functions or checks; the old `whatsapp_customer_chat()` of four arguments dropped with its revoke said again for five; `app.ingest_lead_write()` dropped and granted anew, since it answers one column more; and no second `privacy_shared_records()`.

#### Would the tests notice each mend taken out
Each fault is planted alone in the function on the database, or in the code, the slice's own suites run on it, and the function put back and compared with the migration. Without a fault the suites are green.

| Taken out | Noticed |
|---|---|
| The intake says nothing of a stranger's name | yes, `asked-by-another` |
| An entry nobody could be named for is passed over | yes, `asked-by-another` |
| Whom the lead named before is forgotten | yes, `set-lead-person` |
| What was asked on another customer's lead is not looked for | yes, `asked-by-another` |
| The copy keeps the answers of a form (consumer number, bill) | yes, `asked-by-another` |
| The copy keeps the sizings made since | **no**, 143 green with `shared-erasure` |
| An order made since somebody else asked is told by the lead's person as before | **no**, 143 green |
| What was kept before stays kept though it is chosen to go | yes, `shared-erasure` |
| The chat by the newest message again | yes, `lead-person-told` |
| Messages on their way are not stopped | yes, `set-lead-person` |
| A quote just sent is not stopped | yes, `whatsapp-quotes` |
| `app.set_lead_person()` for whoever does not work the lead | yes, `phase4-sweep` |
| `app.privacy_copy_left_out()` without its check of the right | **no** in the two suites of this slice and `phase4-sweep`; the read before it refuses by itself |
| The older audit rows of walk-ins are left | yes, `asked-by-another` |

So three mends have no test, all low: a case each for a sizing and an order made after a stranger's enquiry, and the definer called past its read. **Not run, eight:** the copy with the quotes, the tasks or the calls made since; a kept note deleted; a kept lead still naming the person erased; the walk-in's audit row with the name again; a copy by lead of a customer with several people; "Who asked?" read by an assistant. The last three have cases of their own by name.

#### Not checked
- No journey, screen or picture: seat 4's part. No signed delivery from Meta, Google, WhatsApp or a website: the commands behind them were run.
- The whole suites again, the build, the plans at volume: the round's own figures.
- The slice merged with `main` or with `feat/vs-leads`: compared by the texts alone.

#### Verdict
**Not to be merged yet.** R1 blocks it: finding 2 of the first review comes back by one ordinary press on "Who asked?" or "Add a number". R2 and R3 are small and belong in the same round, since both decide whose words go to whom. R4 and the three missing tests can follow. All else of my five findings is mended, the bodies stand on `main`'s latest text, and nobody is shown a name or number they may not read.

### The data mends checked (seat 7, lane 1197)

25-12-2026, Opus 5.6 at high, on the code of `6073b3ead`, on 54332 migrated and seeded anew. Every scene was run by the product's own commands, and the copy read as the worker makes it; the names and numbers are invented. "Marked" below: each person's name, number, words and consumer number are looked for by themselves in each copy, each case and each text and JSON column of every table. Lines are those of `6073b3ead`.

#### Findings
| # | Severity | Where | What is wrong | Smallest mend |
|---|---|---|---|---|
| D1 | **High** (run) | `app.set_lead_person()`, `0482`:100 | **An answer to "Who asked?" that is put right leaves the words with the wrong person.** Mohan and Sita have one phone; a first WhatsApp message with words of its own makes a lead that names nobody. "Who asked?" says Sita. Put right to Mohan, Sita's copy still holds the message as her own, and its Read me says that she asked on an enquiry in another person's name; Mohan's copy does not have it. The first press answers the entry that made the lead, and no later one can, since it does so only while the lead names nobody. The comment in `app.lead_asked()` that the last answer counts is therefore never true | Where the entry says `asker: unknown`, answer it also when it is answered already: `e.type = 'lead_created' and e.payload_json ->> 'asker' = 'unknown' and (x.how = 'answered' or v_lead.contact_id is null)`. Tried: the message moves to Mohan's copy and leaves Sita's, and the false sentence goes. A case that changes the answer and reads both copies |
| D2 | **High** (run) | `app.unmerge_customers()`, `0480`:515 to 528, with `opportunities_contact_account_check` | **One press on "Who asked?" and the join can never be undone.** The lead came by the join, and it is said to be somebody of the customer that was kept, or somebody new, who is put on the kept customer. The undoing moves the lead back before it looks at whom it names, so the whole of it is refused with "Some details don't fit together. Please check them and try again." Only naming one of the lead's own people again opens it, which nothing says. It came with "Who asked?" in the fix round, not with this one | Before the leads go back, empty the person of those who go back and name nobody of the customer they go to (`account_contacts` of the merged customer, read after its people are back). Tried: all five ways are undone. A person who is on both customers must be looked for so and not by the list of people moved, or `lead-person-moves.test.ts` fails |
| D3 | **Medium** (run) | `app.privacy_asked_elsewhere()`, the site, `0480`:945, with `app.refuse_anonymised_customer()` | **R3's new question cannot be answered with Erase once the other customer is erased.** Bhanu's own lead with its village, made while joined, then undone; Asha erased, everything kept; then Bhanu's case asks about the village on her customer. With *Erase* the whole erasure is refused and nothing of him goes, with a sentence about details removed "because there was no contact for a long time". With *Keep* the rest goes and his village stays for good | Let the guard pass a change to a row that is itself named for the erasure: `or (tg_op = 'UPDATE' and app.in_lead_anonymise_scope(to_jsonb(new) ->> 'id'))`. Tried: the village goes. **On `join/two` its latest text is in 0489, with the constraint's name from the trigger: start from that one** |
| D4 | **Medium** (run) | `app.privacy_shared_records()`, `since` in `lead_told`, `0480`:1062; the `lead_created` entry of a new customer, `create-lead.ts`:87 and `0480`:330 | **The erased person's consumer number goes to the other person of the customer.** Mohan, typed in with his lead and his number; Sita asks on it; Mohan is erased and the lead kept for her sake. Her copy holds his number, lists the lead as hers and says that nothing is left out; her own erasure asks about nothing. The same with two customers joined (Asha's number in Bhanu's copy). By the text the lead's older quotes and sizings go the same way. Two causes: the entry of a lead made with its customer names nobody, and an entry that names somebody else counts only where the lead itself tells whose it is. The row in the case warns that others can get what is kept, but not that a number is on it, and the answer says "what that person told us stays", meaning Sita. Before this slice such a lead went whole with Mohan | Two lines: `case l.w when 'other' then 'asker' else 'other' end`, and `contactId` in the entry whenever the person is known, the import too. Tried, both together: no copy of hers holds it, the note says so, and the case asks. The case "one with a new customer needs neither" changes with it. **For the lead to decide:** whether his answers from before go with him when the lead is kept, as hers since do in R2; today they stay on the lead and in the audit trail, and the row does not show them |
| D5 | Low (run) | `app.privacy_asked_elsewhere()`, `asked`, `0480`:927 | **A son who is a customer himself is lost sight of by the right answer.** Vikas has a customer of his own with the same number. Until "Who asked?" his case asks about his words, name and consumer number on his father's lead, and his copy says that something is left out. Once the lead is said to be Vikas, a new person on the father's customer, his own case asks about nothing and his copy says nothing is left out, though his name and number are the same | Count an `answered` entry too when it came on a number of theirs and the person it was answered with has their name |
| D6 | Low (run) | the tests | Mends that no test notices; the table below | A case each |

**Was there before, not this slice's** (run; `app.merge_leads()` is unchanged): two leads of two joined customers are made one, and the join undone. The task "Ring Bhanu about ..." that moved with it stays on Asha's lead: it is in her copy, whose note says nothing is left out, and Bhanu's erasure does not ask about it.

#### R1 to R4, by the way each was found, then a step beside
| # | By seat 11's way | Beside it |
|---|---|---|
| R1 | **Mended.** (a) the father already there, pressed once and twice: nothing of the son in his copy, and his case asks about the lead, the name and the words. (b) "Add a number" for Sita on her own lead, and (c) nobody named, the son's form, then Sita: the same; in (c) the first caller's note is hers | A second stranger after the answer; another of theirs with a number, then taken back; the press beside a second form of the son (4 pairs) and beside the erasure of the one named (12 pairs: either the press or the erasure is refused, and nobody erased is named): all hold. **D1** is (c) one press further |
| R2 | **Mended,** undone and still joined: his bill and words go, hers stay whole; then hers, and nothing of either is in any table | He asks twice with her answer between: her later number stays. A lead of company 2 with the case in company 1: his answers and words go there, the lead stays, and neither copy tells of it. The other order: **D4** when still joined |
| R3 | **Mended:** her copy holds nothing of the lead he made while joined, by a form or typed in; both cases ask about it, with its village | Named as hers afterwards and joined again: his words stay out of hers. The other order: **D3** |
| R4 | **Mended:** archived, and the row says so | With an order under way it is archived too; "Who asked?" on it is refused |

Rights: on the lead of R1, ten roles in company 1, 2 and both, on both pools. Company 2 alone sees no entry, no name and no press; `app.privacy_copy_left_out()` is the Executive's alone; the press is for those who work the lead.

#### The copy after each answer to "Who asked?"
| Answer | The father, whom the lead named | The one named | His own and nothing else's? What is left out, said? |
|---|---|---|---|
| The person already there, once or twice | his name, number and note | the same | yes; yes |
| Another person of theirs, or a number added | his name and number; not his note, since the lead is no longer his | nothing of the form | yes; yes |
| Somebody new with a number, the name of the form | the same | the son's name and words; not the bill or number of the form | yes; yes |
| "We could not tell" (nothing pressed) | nothing of the son's | | yes; yes |
| Changed from the son to a third | the same | the third: nothing; the son: his words still | yes; yes |
| Taken back to the father | his name and number, not his own note | the son: his words still | yes, on the careful side; yes |
| Changed, where nobody was known at first | | the one named by mistake keeps the words | **no, D1** |
| On a lead of a customer joined | nothing of the third customer's people, joined or undone | as above | yes; yes. **D2** at the undoing |
| On a lead of an erased customer | refused | | |
| The father erased first, then the press; the press first, then the erasure | gone from every table | as above | yes, but for the older answers, **D4** |

- **The audit trail** holds no name, number or word of any press: ids only. After an erasure in either order, nothing of the one erased is in it but what was chosen to stay (the consumer number of a kept lead, D4).
- A press by mistake that is taken back keeps the lead's own person's note out of his copy for good, and at the erasure of the one named by mistake his note is offered. Careful, and the case asks; no finding.

#### The mends taken out, one at a time
In the function on the database or in the source, `whose-words` run, then `asked-by-another` and `set-lead-person`; most of those still unnoticed under `shared-erasure`, `joined-erasure`, `privacy`, `lead-person-moves` and `lead-person` as well. Each put back and compared.

| Taken out | Noticed |
|---|---|
| R1: any later `person_set` answers (8 cases); the name is not looked at (6); two people of one name (1); the maker of a lead nobody was known for (2) | yes, `whose-words` |
| Whom the lead named before is forgotten | yes, `set-lead-person` |
| A naming counts from its own moment, not from the lead's start | yes, `whose-words` |
| R2: the lead offered whole (5); the answers of a shared customer (4) and of another's (1); what stood before (1); the trail of an answer (1) | yes, `whose-words` |
| R3: the entry of an integration's lead names nobody (3); the site, shared (2) and on another's (1) | yes, `whose-words` |
| R4: not archived (1). P4: `others_asked` (1). P20: his own words (5); that a stranger asked on his number too (3) | yes, `whose-words` |
| R1: a **later** enquiry nobody could name is answered by the press as well (the builder's decision 2) | **no**, 60 and 230 green |
| R2: sizings alone since do not ask | **no**, the same |
| R3: a site on another's customer is offered though an order, a project or a claim of theirs stands at it | **no**, the same. The one to write first: without it a living customer's address goes |
| R2: a task, and a note to a colleague, on another's customer | **no**, the same, two mends |
| R2: a choice about the answers is asked again when somebody else has asked since | **no**, the same |
| R3: the trail of the enquiry that a site came with | **no**, the same |
| R2: the trail of a sizing; an answer chosen to stay is not taken as the lead kept; `app.privacy_copy_left_out()` for what was asked on another's customer | **no** in the 60 of the first three suites; not run under the others |
| The first answer counts and not the last; a press that names the one already there counts as a naming; the maker's entry is answered though the lead names somebody; the answers of a customer erased whole | no, and nothing changes by it as the code stands (the first of them is D1) |

Not taken out: the four in the source of `domain` (the form's entry, who and unknown; what stood before, by the form; `answers` on the entry).

#### Not checked
- No journey, screen, picture or build; no web test: the lane was bound to the data. The builder's six faults in the source of `web` were not planted again.
- The whole suites, the plans and speed, `db:verify` and the migrations' numbers for the join.
- P14 and P17 beyond the builder's cases; a signed delivery, an import, and voice or field.
- D4's quotes and sizings were read, not run. With the four mends of D1 to D4 in the database (the import and the form's entry apart), the eight suites about leads and erasures passed, 267 cases; the form's entry was tried by the scenes alone, and the join's branch not at all.

#### Verdict
**The join may go on:** none of this changes what the join has to bring together, and R1 to R4 are mended by the way each was found. **Before the slice merges, D1 and D2 must be in,** each a few lines in a function the join moves anyway, with a case each. D3 and D4 belong in the same round, D3 on the text `join/two` has. D5 and the missing cases can follow.

#### Where it stands
25-12-2026, at the day's close. Nothing is planted any more: the source is that of `6073b3ead`, the functions on 54332 are put back and compared.
- **Tried:** R1 to R4 by their ways and a step beside; the copy after every answer in the table; 32 mends taken out, those unnoticed a second time but for the last three. D1 to D5 are each seen by the rows, and the mends of D1 to D4 tried.
- **Left, and small:** the three mends of the last "no" row under the erasure suites, and the four in the source of `domain`. Neither can change the verdict.
- **To go on:** write D1 and D2 with a case each, D3 on the text of 0489 of `join/two`, D4 as the lead decides; then a look at those alone, by the ways told above.
