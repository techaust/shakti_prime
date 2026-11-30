# DP1 DPDP rights requests, incidents and the grievance contact (Phase 7)

| | |
|---|---|
| Branch | `feat/dp1-privacy-rights` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): personal data leaves the system as an export, and erasure |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), from 06:47 UTC; early check reported 09:55 UTC; done reported 12:50 UTC, on Opus 5.5 at high |
| State | done |
| Next step | the lead, to review and integrate (Linux baselines, `checks-ok` for `js-budget.json`) |

## Brief
Build [phase7 §4 DP1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail) as written, with question 4 as decided. BLUEPRINT §7.5 and SECURITY §5 are its sources; DATABASE §7 plans the two tables. Points settled here:

1. **`privacy_requests`:**
   - Fields: kind (access, correction, erasure, grievance, consent withdrawal), the person (a lead, a customer account's contact or an employee, by reference), received at, due by, state on a machine (received, in progress, answered, refused with a reason), and who handled it.
   - The due date comes from a named default "pending legal advice" in `WORKSHOP_DEFAULTS`. It is never presented as the law's number.
   - Forced RLS; read and write with new `privacy.*` permissions held by the Executive role only (GM read). `privacy_incidents` the same: detected at, nature, records affected, whether the Board and the people were told and when, each with a named default deadline pending legal advice.
2. **Access** is answered by an export.
   - A worker builds a ZIP of the person's records across the modules, masked as the screens mask them (Aadhaar never, phone and identity numbers as their masks), with no cost, margin or rate.
   - It is stored as a new file purpose (`privacy_export`) readable only with `privacy.read`, linked from the request, and expired after a named default.
   - It is a command, audited with the row counts.
3. **Correction** goes through the existing commands of each record (the request links to what was changed). DP1 adds no write path of its own.
4. **Erasure** reuses the anonymisation path that `lead-anonymise` already runs, extended to the person's other records, where no law requires keeping them. Records that must be kept (invoices, GST, payments, the audit trail, the append-only ledgers) are kept and listed in the answer with the reason. It is a command, audited, irreversible, with a confirmation step on screen.
5. **The grievance contact** (name, email, phone) is a per-company setting the client gives. Until it is set, the privacy notice and the landing page show no contact block, and the request register shows a notice to the Executive that it is missing; never a placeholder.
6. **The privacy notice** is a public page with plain final English from what the system does (BLUEPRINT §7.5: what is collected, why, who sees it, how long, the rights and how to use them). It is linked from the landing page and the sign-in page. The text goes to the owner for the client's legal review; list it under "For the owner".
7. **Screens:** Admin › Privacy, with the register, a request's page (its machine's buttons, the export, the erasure with its confirmation) and the incidents list. Journeys with axe.

**Early check (Tier A):** once the two tables with their RLS and tests, the request machine and its commands, and the export worker with its masking test are committed, write a short report, push `report: dp1-privacy-rights early check`, then stop.

Files owned: `privacy_requests`, `privacy_incidents`, the `privacy.*` permissions, the export worker and file purpose, the erasure command, Admin › Privacy, the privacy notice page and the landing page's link.

Do not touch: other modules' commands beyond calling them; the anonymisation job's schedule.

Review checklist: the export masks as the screens do and carries no cost; erasure keeps what the law keeps and says why; every step audited; Executive-only writes; no invented legal number or contact; RLS fails closed on both tables.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/dp1-privacy-rights`, Postgres on 54332): early check
Skills loaded: `add-table`, `add-command`.

**Built (schema, migrations, commands, worker; no screen yet):**
- Contracts: `packages/contracts/src/privacy/index.ts` (kinds, subjects, states, export parts, kept records and reasons, every input and DTO); `privacy.read`, `privacy.write` (Executive-only) and `privacy.export.build` (platform-only) in `permissions.ts`, the worker's grant in `system-principal.ts`; the `privacy_export` file purpose; the subscribed event `privacy.export.requested` (the file's id only).
- Schema `packages/db/src/schema/privacy.ts`: `privacy_requests`, `privacy_incidents`, `privacy_contacts` (the grievance contact, one row per company). Migrations: `0292_dp1_privacy` (generated; `files_purpose_check` widened `NOT VALID`), `0293_dp1_privacy_rls` (forced RLS, policies, column grants, the two guards, `app.platform_only_permissions()` and `app.role_may_hold()` restated from their latest with DP1's line, `files_privacy_export_read`, the export's two definers, `app.privacy_grievance_contacts()`), `0294_dp1_privacy_erasure` (`app.erase_privacy_subject()`).
- Domain: the `privacy_request` machine (`received → in_progress → answered | refused`; an access request answers only once its export is built, an erasure request only once erased); commands `privacy.request.log|start|answer|refuse|export|erase`, `privacy.export.record` (worker), `privacy.incident.record|notify|note|close`, `privacy.contact.set`; `packages/domain/src/privacy/export.ts` (the columns of each part and the masking) and `packages/domain/src/files/zip.ts` (a deflate ZIP writer); `WORKSHOP_DEFAULTS.privacy` (four named defaults pending legal advice: 30 days to answer, 7 days an export opens, 72 hours to tell the Board, 72 hours to tell the people).
- Web: the export worker `apps/web/src/workers/privacy/export-event.ts`, registered for `privacy.export.requested`; activity-log labels and code groups; catalogue entries (errors, role editor, activity, the export's own words under `privacyExport`).
- Docs: SECURITY §3.1, §3.2 rows and §5 (rights, breach), DATABASE §4.1 definers and §6.10 rows, `docs/data` and `docs/state-machines` regenerated.

**How the export and the erasure work (for the review):**
- Export: `privacy.request.export` (Executive) names a new file id on the request and emits the event; the worker, as `system:workers` holding only `privacy.export.build`, reads the person's records through `app.privacy_export_records()` (only for the file the request last asked for), writes each part as CSV of the listed columns only (a column the query answers but the list does not name is never written, so no cost, margin or rate can reach it), masked: Aadhaar never (free text as `redactText()`, names through the Aadhaar masker), phones and GSTIN by their last four, codes in words; stores the ZIP as `<company>/privacy_export/<file>.zip` and records it with `privacy.export.record` (audited with the rows and parts). The file is read only through `files_privacy_export_read`: `privacy.read` for the company, while the request names it and before it expires.
- Erasure: `privacy.request.erase` (confirm: true) runs `app.erase_privacy_subject()`, the retention job's per-customer block without its idleness checks: people's names, emails and phones, notes, WhatsApp texts and numbers, tasks' titles, inbox and agent notes, the Co-pilot's notes, import rows, sites, the customer's name and GSTIN, every lead of the customer in every company, and the personal values in the audit rows about them. Kept, each listed with its reason on the request: a customer with a quote, order, project, warranty claim, loan or serial keeps its name, GSTIN and the sites those name (`tax_records`), with the quotes, orders, proformas, payments, loans, projects, warranty claims, serials; the consents (`consent_proof`); the audit trail without its personal details (`audit_trail`); a staff member's record and leave (`staff_records`).

**Tests added:** db `privacy.test.ts` (fail-closed reads, every staff role on both pools, other company, agents, grants, the insert, update and incident guards, both export definers, the export file's policy and expiry, the erasure definer's refusals, the public contact definer); the three tables in `ENTITY_TABLES` with a fixture row per company and a matrix rule, `NARROWER`, `enum-sync` pairs; domain `privacy.test.ts` (each command's denied and wrong-company case in one table, the happy paths, the export recorded by the worker with its audit counts, the incident register, the grievance contact, the erasure of a whole customer and of one the law keeps); `privacy-request.test.ts` (machine) and the machines fixture; `export.test.ts` (the masking test: no Aadhaar, phones and GSTIN by their last four, no unlisted column, formula cells, dates in IST); web `privacy-export.test.ts` (the worker end to end on real Postgres with an in-memory store); agent refusal inputs; `unmaskedFields` example.

Counts: db `privacy.test.ts` 17 cases (27 tests with its role table); domain `privacy.test.ts` 13 cases (23 tests with the command table); `export.test.ts` 9; `privacy-request.test.ts` 7; the machines fixture 4 guard cases; web `privacy-export.test.ts` 3.

**Checks (all through `heavy.sh`):**
- `pnpm --filter @shakti/contracts --filter @shakti/db --filter @shakti/domain --filter web typecheck`: exit 0.
- `pnpm exec eslint --max-warnings 0` over every folder and file touched: exit 0.
- Unit: contracts 26 files, 347 passed; domain 131 files, 3304 passed; db 12 files, 174 passed (after `pnpm db:docs`); web 179 files, 1342 passed, 1 skipped.
- `pnpm copy-lint`: "catalogues and templates are clean". `pnpm format:check`: "All matched files use Prettier code style!". `pnpm db:docs` and `machines:docs` regenerated and committed.
- Security suite on the slot's Postgres: db 76 files, 2387 passed (the whole db suite); domain 128 of 129 files, 1832 of 1833 passed; web 47 of 48 files, 552 of 553 passed. The two failures are outside DP1 and come from this slot database's age, not from the slice: `tests/queries/inventory.test.ts` "lists hubs with their bins…" times out at 20 s (38.9 s alone) and `tests/sync.test.ts` "pages a round…" ends "the pull never finished"; both passed on this database in the run before (three full runs since the slot was migrated) and both failed again run alone. A fresh database at integration should clear them.
- Migrations: after an edit of 0293 while it was applied, DP1's objects were dropped and the drizzle rows of 0292 to 0294 deleted on the slot database, then `pnpm db:migrate` applied the three cleanly on top of `main`'s 0291 (twice); no Docker or `fresh-db.sh`.

**Not done yet (the next lane):** Admin › Privacy (the register, a request's page with its buttons, the export's link, the erasure's confirmation, the incidents list, the grievance contact form), the queries and their `EXPLAIN (ANALYZE)`, the server actions, the public privacy notice and the links from the landing and sign-in pages, journeys with axe, the removal of an expired export's bytes from the store (expiry is enforced by `files_privacy_export_read` now; the bytes stay until a sweep removes them), DATABASE §7 retention line, the phase 7 design's Built record.

**Assumptions (the brief did not settle them):**
1. The four periods are named defaults pending legal advice in `WORKSHOP_DEFAULTS.privacy`: 30 days to answer a request, 7 days an export can be opened, 72 hours to tell the Board and 72 hours to tell the people affected. None is presented as the law's number; the owner and the client's legal adviser confirm them.
2. A request is dated by the day it arrived (`received_on`, may be earlier than today, never later) and is due on a day (`due_on`), both calendar dates in India.
3. On screen and in the catalogue a request is a "privacy case": "request" is a banned word in copy (§11.2).
4. The grievance contact is its own table, `privacy_contacts` (one row per company, set with `privacy.contact.set`), rather than columns of `entities`, so DP1 touches no other module's command; the public pages read it through `app.privacy_grievance_contacts()`, which answers any request context (the contact is published by design).
5. `privacy.write` is Executive-only in both `EXECUTIVE_ONLY_PERMISSIONS` and `app.role_may_hold()`; `privacy.read` is the Executive's (all) and the General Manager's (entity); both are agent-forbidden. The export is built by `system:workers` with a new platform-only `privacy.export.build`, so `app.platform_only_permissions()` and `app.role_may_hold()` are restated (from TC2's and 0223's latest) with DP1's line: check them against `main` at the merge.
6. The export file is stored by the worker as `files.process` and is not an upload purpose (`app.file_purpose_grant()` names nothing for it, as for a call's transcript); a person reads it only through `files_privacy_export_read` (privacy.read for the company, while the request names it and before it expires).
7. The export covers the person's shared customer records (people, phones, customers, sites, consents) and what the request's company holds of them (leads, timeline notes, calls, tasks, quotes, orders, WhatsApp messages, warranty claims, projects), or a staff member's record and leave. Quote and order totals are the customer's own prices and are included; no cost, margin, supplier rate, bank detail or source cost model is. Codes are written in plain words (`in_progress` as "In progress") rather than one catalogue entry per code. A lead names its customer and all its people; a person names only themselves.
8. Erasure covers the customer's leads in every company (the customer is shared, ADR 0008), as the retention job does. A customer with a quote, order, project, warranty claim, loan or serial keeps its name, GSTIN, billing state and the sites those documents name; its people, phones, notes, messages, tasks' titles and other sites are erased. A person of a customer with other people erases only that person and their link. A staff member's erasure erases nothing and records the staff record and leave as kept (`staff_records`). Audit rows keep who did what and when, with their personal values blanked as the retention job does (the owner's decision of 13-10-2026).
9. Correction adds no write path: the request page will link to the person's records, and the answer says what was changed (the audit trail holds each change).

### 30-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/dp1-privacy-rights`, slot 3: Postgres on 54333, app on 3033): done
Skills loaded: `add-table`, `add-command` (the early check); nothing new in this lane. The slot database was a new container: migrated and seeded first.

**Built in this lane (on top of the early check):**
- Reads, `packages/domain/src/queries/privacy/privacy.ts`: `listPrivacyRequests` (open by the day due, or all newest first, keyset paged, with counts and an `overdue` flag in IST), `getPrivacyRequest` (with the copy's state and the erasure), `findPrivacySubjects` (a lead by customer name, a customer's person by name or a phone's last digits, someone on the staff), `listPrivacyIncidents` / `getPrivacyIncident` (steps with who took them, `boardLate` / `peopleLate`), `getPrivacyContact`, `publicGrievanceContacts`; contracts for each in `packages/contracts/src/privacy/index.ts`.
- The expired-copy sweep: migration `0295_dp1_privacy_export_sweep` (`app.expired_privacy_export_entities()`, `app.expire_privacy_exports()`), the command `privacy.export.expire` (platform-only `privacy.export.build`, audited per file, `auditWhen: 'changed'`) and `apps/web/src/workers/privacy/sweep-exports.ts`, called by the hourly files sweep route (one line beside the uploads, imports and calls sweeps), as the uploads sweep does: mark deleted, then delete the bytes. It removes a copy past its expiry and a copy no case names.
- Server actions `apps/web/src/actions/privacy.ts` (eleven commands, six reads; the download reuses `openFile`).
- Admin › Privacy (`/admin/privacy`, menu item `admin-privacy`, `privacy.read` at company scope): the register with company chips, open/all views, the grievance officer line with its missing notice (and the Executive's add/change dialog), "Log a case" (kind, who: found by the finder, the day it reached us, what they asked); a case's page (`/admin/privacy/[id]`): its facts, a link to the person's own record for a correction, Start work, Mark answered, Refuse, the copy (prepare, being prepared / check again, download until it expires, its parts and rows, prepare a new one), the erasure (its confirmation dialog with the tick box, then what was erased and what was kept with why); the incidents (`/admin/privacy/incidents`, `/admin/privacy/incidents/[id]`): record, Board told, People told, add step, close. Files under `apps/web/src/components/privacy/`, `apps/web/src/screens/privacy.ts`, `apps/web/src/app/(bos)/admin/privacy/`.
- The public privacy notice `/privacy` (`apps/web/src/app/(public)/privacy/page.tsx`, copy under `privacyNotice` in `en.json`): what is collected, why, who sees it (with AI tools and providers outside India, and what is taken out first), how long it is kept, the rights, how to use them, the Board, a breach; the grievance officers only once named. Linked from the landing page's footer (which also names each company's grievance officer once named, never before) and from the sign-in card. Both read the contacts as the worker principal through `app.privacy_grievance_contacts()` (`apps/web/src/privacy/grievance-contacts.ts`), and show none if the database cannot be reached. The landing page is now rendered on each visit (`force-dynamic`) to read them.
- Journeys `apps/web/e2e/privacy.spec.ts` with fixtures `apps/web/e2e/setup/privacy.ts` (hooked into the seed) and `PRIVACY_JOURNEY` in `e2e/support/users.ts`.
- Docs: DATABASE §4.1 (the two sweep definers), §7 (the privacy exports' retention line), the phase 7 design's Built record for DP1; `docs/data` regenerated.
- Registration points: `en.json` (`privacy`, `privacyNotice`, `nav.adminPrivacy`, `home.hint.adminPrivacy`, landing and sign-in links, activity labels), `nav.ts`, the `/admin` client scope, `contract-values.ts` (+ its test), the copy-lint button keys, `js-budget.json`.

**For the owner:**
- The privacy notice's text (`privacyNotice` in `apps/web/messages/en.json`, shown at `/privacy`) goes to the client's legal review before go-live. The retention periods it states are BLUEPRINT §7.9's (8 years for bills and payments, 12 months for call recordings, 3 years for WhatsApp files, 24 months for enquiries that did not go ahead), themselves for the CA to confirm.
- The four periods of `WORKSHOP_DEFAULTS.privacy` (30 days to answer, 7 days a copy opens, 72 hours to tell the Board, 72 hours to tell the people) are named defaults pending legal advice; the screens say so beside each.
- The grievance officer of each company is the client's to name; until then no contact block shows anywhere.
- `apps/web/js-budget.json` changed (five new pages, and five pages raised by 1 kB for the shell's new menu entry), so the pull request needs the owner's `checks-ok`.

**Tests added in this lane:** domain `tests/queries/privacy.test.ts` 9 cases (paging, counts, overdue, the copy's state, the finder by name, phone and staff, another company, the incidents with steps and lateness, the contact and the public read, refusals); the sweep case in `tests/commands/privacy.test.ts` (now 14 cases, 24 tests with its table); the privacy reads in `reader-parity.test.ts`; the two sweep definers in `grants.test.ts`; the privacy values in `contract-values.test.ts`; journeys `privacy.spec.ts` 6 tests × 3 projects.

**EXPLAIN (ANALYZE) under RLS** (`pnpm --filter @shakti/domain exec tsx tests/spike/privacy-explain.ts`, the General Manager of company 4, 5,000 made-up cases and 2,000 incidents of company 4, kept in the slot database): register open first page 5.4 ms and second page 4.1 ms (counts 1.7 ms), all views 3.3 ms and 3.2 ms, a case's page 1.1 ms, incidents first page 5.3 ms and second 0.8 ms. With nearly every row of the table in company 4 the planner reads `privacy_requests` by a sequential scan (3,333 open rows, 5,000 in all) and only the page's 51 rows look up their person, each by index. The person finder takes 55 ms by name and 43 ms by a phone's last digits over 7,300 contacts: `ilike` is not leakproof, so under the contacts' policy the trigram index is not used and the contacts are filtered in a sequential scan (the phone branch uses `contact_phones_e164_reversed_idx`). It runs once per click of Find in the log dialog; a follow-up could give it a search definer as the order and quote searches have, if the contacts grow by an order of magnitude.

**Checks (all through `heavy.sh`):**
- Security suite (`pnpm test:security`) on the slot's new database: db 76 files, 2387 passed; domain 130 files, 1843 passed; web 46 of 48 files, 551 of 553 passed. The two web failures, `tests/outbox-replay.test.ts` ("sends a replayed event under a new deduplication id…") and `tests/outbox-route.test.ts` ("runs the publisher for a call signed with the current key"), fail only when the domain and web suites run at once (the publisher's batch takes the other suite's pending events first); both pass run alone (14 of 14), and `outbox-replay` also passed in an earlier sequential run. The two failures of the early check (inventory hubs, sync pull) passed on this new database.
- Unit: contracts 26 files, 347 passed; domain 131 files, 3304 passed; db 12 files, 174 passed; web 179 files, 1342 passed, 1 skipped. `pnpm typecheck`: 12 of 12 tasks successful. `pnpm copy-lint`: "catalogues and templates are clean". Whole-repository `pnpm lint`: exit 0. `pnpm format:check`: "All matched files use Prettier code style!".
- `pnpm build`: exit 0 (the build before the last one-line change to the finder's digit reversal, a server change the budget and journeys do not see). `pnpm --filter web js-budget`: "Every page is within its budget (92 pages)."
- Journeys: `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test privacy.spec.ts --ignore-snapshots` on the slot (sign-in works on this VM): 37 passed (the setup and all 6 privacy journeys in desktop-light, desktop-dark and phone), axe on every screen and dialog they open. No pictures committed: the lead makes the Linux baselines (`privacy-case-copy-ready`, `privacy-erase-dialog`, `privacy-notice`); `public.spec.ts`'s landing and sign-in baselines change with the new links. Only `privacy.spec.ts` was run; the other specs were not.

**Assumptions (beyond the nine of the early check):**
10. The person finder searches within what the viewer's row security shows, and the case form offers the three kinds of person; a lead is found by its customer's name.
11. An incident's lateness ("Late") is computed by the database against now, never in the browser.
12. The landing page now renders on each visit, to show the grievance officers; it sends no new script and stays within its budget.
13. The sweep removes a copy no case names at once (it can never be opened), as well as an expired one.

## Review

### 30-11-2026, cloud VM (reviewer, fd525dd0f against origin/main 9f08c388): in progress
The review is under way: the security suite and the privacy journeys are running on the slot database (54332). Findings so far follow; the full table replaces this heading when the review is done.
