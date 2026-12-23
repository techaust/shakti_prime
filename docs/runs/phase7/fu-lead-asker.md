# A lead knows which person asked

| | |
|---|---|
| Branch | `fix/fu-lead-asker` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every way a lead is made, and whose data it is |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026; the brief drafted on seat 6 (lane 758), Opus 5.6 at high, 23-12-2026 |
| State | brief drafted, for the lead to read and edit; production waits for it |
| Next step | the lead settles what is marked (lead to confirm) and "For the lead to decide"; the build waits for `fix/fu-erase-own` and `fix/fu-teams` on `main` |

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

## Review
