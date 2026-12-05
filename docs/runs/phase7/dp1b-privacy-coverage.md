# DP1b Privacy coverage: every table with a person's data classified, the erasure and the copy extended to match, and a guard (Phase 7)

| | |
|---|---|
| Branch | `feat/dp1b-privacy-coverage` on GitHub, from `main` `42c7617c0` (the brief only; last migration 0359, J8); the build starts once DP1 has merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it changes what an irreversible erasure removes and what leaves the system in a person's copy, across every module's tables, with row security on all of it |
| Usage | brief drafted 04-12-2026 04:50 UTC by a brief lane in the lead's cloud VM (Opus 5.5 at high) |
| State | briefed: the lead confirmed points 1 to 11 as drafted (04-12-2026); point 8's third parties go to the owner and the legal adviser under "For the owner" |
| Next step | the lead reads, edits and commits the brief, and records the decision of 04-12-2026 in DECISIONS; the build starts once DP1 has merged |

## Brief
**The lead, 04-12-2026:** DP1's erasure and copy name none of the tables merged after DP1 was built; its integration entries list the gaps after each take of `main` (`prep/dp1-privacy-rights`, run file lines 409, 471 and 530). DP1b closes them. For every table on `main` holding a person's data it records one classification: erased (or anonymised) with the person's case, kept with a stated reason, or listed in the person's copy (a table may be kept and listed). It extends the erasure and the copy to match, and adds a guard test that fails whenever a table with a person's data is not classified, so no later slice can leave a gap. The periods stay the legal adviser's: the named defaults of DP1, and no new number.

The sources are BLUEPRINT §7.5 ("data-principal export and deletion, subject to legal retention") and §7.9 (the retention table), SECURITY §5, DATABASE §7, [phase7 §2](../../03-roadmap-appendix/phase7.md#2-decisions-for-the-owner) question 4 (decided: "erasure by the anonymisation path where no law requires keeping the record") and §4's DP1 line. DP1's run file holds the rules this slice extends: its Brief point 4, assumptions 7 and 8, and Review findings 1, 3, 4, 5 and 9. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands).

**What this slice needs first, and waits for.**
- **DP1** (`feat/dp1-privacy-rights`; its latest resolution is on the scratch branch `prep/dp1-privacy-rights`, ahead-prepped on F3's prep head, migrations 0366 to 0372 there). Needed: `app.erase_privacy_subject()` (latest body in `0372_dp1_erased_files_rls.sql` on the prep branch), `app.privacy_export_records()` (`0370_dp1_privacy_fixes.sql`), `packages/contracts/src/privacy/index.ts` (`PRIVACY_EXPORT_SECTIONS`, `PRIVACY_KEPT_RECORDS`, `PRIVACY_KEPT_REASONS`, `PRIVACY_ERASED_RECORDS`), `packages/domain/src/privacy/export.ts` (`PRIVACY_EXPORT_COLUMNS`), the erased-files worker and `files.bytes_pending`, and `privacy.spec.ts`. **Do not start before DP1 has merged.** Then take `main` into this branch by a merge commit (never a rebase) and build on DP1's code as merged. Where `main` names a thing differently from this brief, use `main`'s name and say so in the report.
- DP1's prep head already holds **F3**, **FN6** and **AG1** (`prep/f3-field-jobs` merged `main`, AG1's head, FN6's prep head and F3), and DP1's next step is to merge after them. So F3's and FN6's tables should be on `main` when this build starts. If not, they wait like the others below.
- **The other queued slices with tables to classify** are not on `main`. Point 11 settles how each is covered, whether it merges before or after this slice.

| Slice | Branch | Its tables (or columns) holding a person's data |
|---|---|---|
| F3 field jobs | `prep/f3-field-jobs` (prepped) | `surveys`, `survey_photos`, `project_signatures`; `files.captured_at`, `captured_lat`, `captured_lng`, `captured_accuracy_m` |
| FN6 job costing | `prep/fn6-job-costing` (prepped; inside F3's prep head) | `job_budgets` (no person's column; cost data) |
| J11 handover and CMC | `feat/j11-handover-cmc` | `project_handovers` (with the kit's PDF), `cmc_register`, `serials.warranty_starts_on` |
| AG2 orchestrator | `feat/ag2-orchestrator` | `project_sla_alerts` (ids, days late, a dismissal code) |
| AG3 chief of staff | `feat/ag3-chief-of-staff` | `chief_briefings` (a masked narrative that names no customer by design; removed after 90 days by its own sweep) |
| R2 returns and surplus | `feat/r2-returns-surplus` | `stock_returns` (a customer return of a dispatch, its reason), `stock_return_lines`, `stock_return_serials`, `surplus_pool`, the scratch table `app.surplus_posting_scope` |
| HR4 the CA's export | `feat/hr4-ca-export` | `salary_sheets` (with the workbook file), `salary_sheet_lines` (each person's name, days and money), `salary_sheet_runs` |
| HP1 help | `feat/hp1-help` (prepped) | `help_feedback` (a staff member's words) |
| TC4 connector updates | `feat/tc4-connector-updates` (prepped) | `tally_connector_releases`, `tally_connector_update_reports` (no person's data) |
| H4 inventory home | `feat/h4-inventory-home` | none: H4 adds one index (`stock_movements_entity_moved_idx`) and reads only; nothing to classify |

Points the lead's note leaves open, settled here:

1. **One register of every table** (lead to confirm).
   - A declared list, `PRIVACY_COVERAGE`, in `packages/contracts/src/privacy/coverage.ts`, beside DP1's kinds. Both the db suite (the guard) and the domain (the copy's columns) read it. `@shakti/db` already imports `@shakti/contracts`, and plain data needs no database.
   - One entry per table of the database: every table of `public`, and the scratch tables of `app` that hold subject ids (`app.lead_anonymise_scope`, R2's `app.surplus_posting_scope` when it merges). Partitions are left out (`relispartition`), since they follow their parent.
   - Each entry names the sides it holds data about: the customer side (a lead, a customer or a customer's person: DP1's `lead` and `contact` subjects), the staff side (DP1's `employee` subject) or a third party (point 8). Or it is `none`: the table holds no person's data.
   - For each side, the fate:
     - `erased`: rows deleted, or the person's columns emptied, with the columns named;
     - `anonymised`: the row is kept and its personal values blanked (the audit trail, as DP1 does);
     - `kept`: with one reason from `PRIVACY_KEPT_REASONS` (point 4) and the kept record it is counted under in the answer;
     - `ownRule`: removed by a rule the table already has, named: AU1's and VC1's triggers on `app.lead_anonymise_scope`, F4's selfie sweep, AG3's 90-day sweep, the purges of `ask_conversations`, `webhook_inbox`, `outbox_events` and `idempotency_keys`.
   - For each side, the copy: the export part (a `PRIVACY_EXPORT_SECTIONS` value) the table's rows appear in, or `left out` with the reason (cost data, an internal note, a mirror of Tally, no personal value).
   - A `none` entry may name person-shaped columns it was checked for, each with why (point 2).
   - **File purposes too:** a second list classifies every value of `FILE_PURPOSES`, since a file's fate follows its purpose: J7's `whatsapp_media` sources and masked copies, J3's `customer_document`, F4's `attendance_selfie` and `expense_receipt`, D2's `arrival_photo` and `challan_pdf`, J10's `discom_pack_pdf`, F3's `survey_photo` and `signature`, J11's kit, HR4's `salary_sheet`.
   - The alternative, if the lead prefers: a marker in SQL (`comment on column … is 'personal'`) read from the catalogue. The declared list is proposed because a reviewer reads it in one file, and lint and typecheck hold it to the contracts' kinds.
2. **The guard** (lead to confirm), `packages/db/tests/security/privacy-coverage.test.ts`, on real Postgres:
   - **Complete both ways.** Every table in the catalogue (as above) has an entry, and every entry names a table that exists. Every file purpose in `FILE_PURPOSES` and in `files_purpose_check` has an entry. A new table or purpose without one fails with a message that names it and points at this register.
   - **The guard bites.** Inside a rolled-back transaction, as the migrator, the test makes a table with a `name` and a `phone` column and shows that the check names it as unclassified.
   - **Person-shaped columns.** A table classified `none`, or a side not declared, fails when it has a column that refers to a person or holds a person's data, unless the entry names that column with why. The person references: `account_id`, `contact_id`, `contact_phone_id`, `opportunity_id`, `site_id`, `customer_site_id`, `thread_id`, `employee_id`, `partner_id`. The data-shaped columns: `name`, `*_name`, `phone`, `*_phone`, `email`, `address`, `village`, `pin`, `lat`, `lng`, `captured_*`, `gstin`, `consumer_no`, `wa_id`, `e164`, `body*`, `narrative`, `transcript*`, `payload_json`. Actor stamps (`created_by`, `updated_by`, `*_by`) are staff ids on nearly every table and are not counted.
   - **Matches the contracts.** A unit test in contracts: every `kept` reason is in `PRIVACY_KEPT_REASONS`, every kept record in `PRIVACY_KEPT_RECORDS`, every erased record in `PRIVACY_ERASED_RECORDS`, and every copy part in `PRIVACY_EXPORT_SECTIONS`. A domain unit test: every copy part has its columns in `PRIVACY_EXPORT_COLUMNS`.
   - **Proved per table, not only declared.** One coverage fixture, `seedPrivacySubjects()` in `packages/db/src/testing`, makes a customer with one person and a lead, with one row in every table the register classifies on the customer side (a project through the subsidy and handover steps, a survey with a photo and a signature, a document and an intake, a visit offer, a dispatch, a payment). It also makes an employee with one row in every staff-side table, and a second person and a second employee as controls. The domain test walks the register and fails on any customer-side or staff-side entry the fixture made no row for, so a new entry needs a fixture row. Then, for each entry, it checks:
     - `erased`: the named columns are empty, or the rows are gone;
     - `kept`: the row is unchanged and counted in the answer's `kept` under its record and reason;
     - `ownRule`: the scope rows are in place for the named rule;
     - the copy: the row is in its part with only the listed columns, masked, and nothing of the control person's or employee's rows.
3. **The rule for deciding a fate** (lead to confirm). DP1's rule, applied table by table:
   - A record is erased unless a law or a running contract needs it.
   - Where the customer is kept (DP1's `v_kept_accounts`: an order dispatched or invoiced, a proforma, a payment, a project, a warranty claim, a loan, a serial), the records of that order or project are kept with it. The person's own contact details, free text and the files they sent are erased as DP1 does.
   - Where the customer is erased whole, every record of theirs that no law keeps is erased.
   - Someone on the staff keeps their staff and pay records, as DP1 decided (assumption 8). DP1b lists each kept staff record with its count instead of DP1's two lines, and erases nothing of a staff member. The alternative, for the owner and the legal adviser: erase what is not an employment record (Ask conversations, Talk to Shakti sessions, spoken requests, notices, saved views) once the person has left. That is not built here.
4. **Reasons and records the answer names** (lead to confirm). `PRIVACY_KEPT_REASONS` gains the lead's categories:
   - `government_records`: subsidy applications, gates and their history, DISCOM packs, a project's documents and site photos for PM Surya Ghar;
   - `pay_records`: incentives, commissions, reimbursements and salary sheets;
   - `job_costs`: job cost entries, project cost lines and job budgets;
   - `reconciliation`: the links of Tally vouchers to orders, and the payments they made;
   - `handover_proof`: the customer's signature at handover, the handover record and its kit, the CMC terms.

   The existing `tax_records`, `payments`, `warranty`, `stock_ledger`, `consent_proof`, `audit_trail` and `staff_records` stay. `PRIVACY_KEPT_RECORDS` and `PRIVACY_ERASED_RECORDS` gain one value per new kind of record the answer names (for example `subsidy`, `documents`, `site_photos`, `signatures`, `handover`, `dispatches`, `returns`, `attendance`, `expenses`, `incentives`, `salary_sheets`). Each new value gets a `privacy.kept.*` or `privacy.why.*` sentence in `en.json`. A sentence says why in plain words and names no law and no period (DP1's finding 11). Keep the list short: one record per thing the person would recognise, not one per table.
5. **The proposed classification** (lead to confirm, row by row). C is the customer side, S the staff side. "With the project" means kept while DP1 keeps the customer, which any project does.

   | Table (slice; where) | Fate | Copy |
   |---|---|---|
   | `surveys` (F3; F3's prep head) | C kept with the project, `government_records` (the survey step of a subsidy flow) | `surveys`: the survey's kind, state, submitted day and its answers (sizing inputs, as DP1's `sizings`) |
   | `survey_photos` and their `survey_photo` files, `files.captured_*` (F3) | C kept with the project, `government_records` (BLUEPRINT §7.9: field photos for the project's life and 5 years after) | `site_photos`: each photo's day, requirement, and the place it was taken (captured time, latitude and longitude), listed, never the image |
   | `project_signatures` and their `signature` files (F3) | C kept, `handover_proof` | `signatures`: the signer's name and the day, never the image |
   | `job_budgets` (FN6; F3's prep head) | C kept, `job_costs`; no person's column | left out: cost data |
   | `document_requests` (J7; main) | C kept with the project | `documents`: each ask, its step, the day asked and whether it was sent |
   | `document_intakes`, with their `whatsapp_media` sources and masked copies (J7; main) | C: an intake filed as a document follows that document (next row); one not filed is erased: its masked copy is marked deleted with its bytes due, and its review and reject reasons emptied. The WhatsApp source file is already erased by DP1 as inbound media of the person's chats; check that `app.whatsapp_media_files_in_use()` cannot hold it back | `documents`: each paper sent, the day and its state |
   | `documents`, `identity_documents`, `customer_document` files (J3; main) | C kept with the project, `government_records` (BLUEPRINT §7.9: KYC masked copies, electricity bills and subsidy documents, the project's life and 8 years after). A customer erased whole has its documents unfiled and their files marked deleted with their bytes due | `documents`: kind, step, filed day; an identity paper by its kind and last four digits, never the file |
   | `visit_offers` (J9; main) | C: offers on the erased chats that were not chosen are deleted; a chosen one is kept with its visit | `visits`: the times offered and the one chosen |
   | `schedule_slots` (J5; main) | C kept with the project; S kept, `staff_records` | `visits` (C): each visit's day and state; left out of the staff copy (a work schedule, not a staff record) |
   | `subsidy_applications`, `subsidy_gates`, `subsidy_gate_events` (J4; main) | C kept, `government_records` | `subsidy`: the scheme's state, DISCOM, consumer number and portal application number by their last four, sanctioned load, each gate's state and days; the staff's rejection reasons left out |
   | `discom_packs` and their `discom_pack_pdf` files (J10; main) | C kept, `government_records` | `subsidy`: each pack's gate and ready day, listed, never the PDF |
   | `qc_inspections` and their `qc_photo` files (J6; main) | C kept with the project, `warranty` | left out: an installation check of the equipment, with no personal value |
   | `project_cost_lines` (J6), `job_cost_entries` (FN5; main) | C kept, `job_costs` | left out: cost data |
   | `project_handovers` with the kit's PDF, `cmc_register`, `serials.warranty_starts_on` (J11; `feat/j11-handover-cmc`) | C kept, `handover_proof` | `handover`: the handover day, the warranty basis, each CMC term's dates and state; the kit listed, never the PDF |
   | `project_sla_alerts` (AG2; `feat/ag2-orchestrator`) | `none` (a project's id, a step, days late and a dismissal code), with `project_id` named as checked | left out |
   | `chief_briefings` (AG3; `feat/ag3-chief-of-staff`) | `none` (masked again before it is stored, names no customer by design, removed after 90 days by `chief-briefings-purge`), with `narrative` named as checked | left out |
   | `stock_returns` and their lines and serials (R2; `feat/r2-returns-surplus`) | C kept, `tax_records` (goods returned against an invoiced dispatch) | `returns`: each customer return of their orders, its number, state and days; the reason is staff text and is left out |
   | `surplus_pool`, `app.surplus_posting_scope` (R2) | `none` (stock lots and ids) | left out |
   | `dispatches`, `delivery_challans`, `eway_bills`, `arrival_photo` and `challan_pdf` files (D2; main) | C kept, `tax_records` (the challan and the e-way bill); the driver's name and phone are a third party's (point 8) | `dispatches`: each dispatch of their orders, its number and the days it left and arrived; no driver, vehicle or photo |
   | `reconciliation_links`, `payments` (TC3; main) | C kept, `reconciliation` and `payments` | `payments`: DP1's part gains TC3's payments (day, amount, source) |
   | `payment_reminders` (FN3; main) | C kept with the order, `payments` | `payments`: each reminder's day and amount due |
   | `tally_vouchers`, `tally_ledgers`, `tally_refused_rows` and the other Tally mirror tables (TC2; main) | C kept, `tax_records` (a mirror of the statutory books, rewritten from Tally's snapshot; the BOS never writes Tally) | left out: the accountant's records |
   | `voice_commands` (VC1; main) | C `ownRule`: VC1's `lead_anonymise_scope_drop_voice_commands` drops the proposals naming an erased lead; S kept (no period yet: STATUS's follow-up) | left out of both copies |
   | `agent_run_traces` (AU1; main) | C `ownRule`: AU1's `lead_anonymise_scope_drop_traces` | left out |
   | `notifications` (main) | C erased: a notice whose subject is an erased lead or customer is deleted, or its `payload_json` emptied (the builder reads which `main` allows); S kept | left out |
   | `attendance_events` and their `attendance_selfie` files (F4; main) | S kept, `staff_records`; the selfies `ownRule` (F4's 90-day sweep) | `attendance` (S): each check-in's time, type, place (latitude, longitude, accuracy) and whether it was inside the site; never the selfie |
   | `regularisations`, `attendance_event_reviews` (HR2; main) | S kept, `staff_records` | `attendance` (S): each correction asked (day, times, their own reason, state); each review's decision and day, without the reviewer's note |
   | `expense_claims` with their approvals, `expense_lines` with their `expense_receipt` files (F4, FN5; main) | S kept, `pay_records` | `expenses` (S): each claim's state, total and days, each line's category, day, amount and description; never the receipt image |
   | `expense_reimbursements` (FN5; main) | S kept, `pay_records`; a company's monthly run, no person's column | left out |
   | `incentive_accruals` (HR3; main) | S kept, `pay_records`; C kept, `pay_records` for a customer who is a referral partner (`partner_id`) | `incentives` (S): their own movements (month, kind, state, amount); a partner's commission in the customer's copy (lead to confirm) |
   | `incentive_rules`, `incentive_rule_slabs`, `incentive_closes` (HR3; main) | `none` (a role's rules and a company's closed months) | left out |
   | `salary_sheets`, `salary_sheet_lines`, `salary_sheet_runs` and the `salary_sheet` file (HR4; `feat/hr4-ca-export`) | S kept, `pay_records` | `salary_sheets` (S): their own lines (month, version, days, incentive and reimbursed amounts), never another person's line or the workbook |
   | `help_feedback` (HP1; `feat/hp1-help`) | S kept, `staff_records` | `feedback` (S): their own words and the screen |
   | `commission_accruals`, `referral_partners`, `dealer_terms`, `dealer_outstanding` (S2; main) | C kept, `pay_records` and `payments` | left out (the builder checks for a bank detail; never in a copy) |
   | `ask_conversations`, `ask_messages` (main) | S `ownRule` (90 days); a question naming a customer goes with them | left out |
   | `webhook_inbox`, `outbox_events`, `idempotency_keys` (main) | `ownRule` (each one's purge) | left out |
   | `knowledge_files`, `knowledge_chunks` (main) | `none`, with the vault's text columns named as checked: a vault document is filed by staff and not about a subject by reference (lead to confirm; a vault document naming a customer is outside any case today) | left out |
   | `users`, `user_entity_roles`, the auth tables, `mobile_devices`, `push_subscriptions`, `notification_preferences`, `saved_views`, `caller_profiles`, `targets`, `voice_sessions`, `unavailability`, `crews`, `crew_members` (main) | S kept, `staff_records` (`voice_sessions`: no period yet, STATUS's follow-up) | left out of the staff copy, except their own `unavailability` (time away) in `attendance` (lead to confirm) |

   Every table DP1 already covers keeps DP1's classification, written into the register as it stands. Every other table on `main` when this build starts gets an entry: the builder reads each table's columns and reports every entry the table above does not settle, under "Decisions".
6. **The erasure, extended** (lead to confirm the shape).
   - `app.erase_privacy_subject()` is DP1's single definer. Restate it from `main`'s latest body after DP1 merges, and split it into one helper definer per module, each called by the core in a fixed order with the core's arrays (customers erased whole, customers kept, leads, people, chats, phones, files): `app.erase_privacy_projects(...)` (surveys, photos, signatures, documents, intakes, visit offers, subsidy, packs, handover, CMC), `app.erase_privacy_logistics(...)` (dispatches, returns), `app.erase_privacy_finance(...)` (payments, reminders, reconciliation), and `app.erase_privacy_people(...)` (notifications, the staff side's kept counts).
     - Each helper answers its erased counts, its kept rows and its files. It sets `search_path = ''`, is executable only by the table owner (called inside the core, never by a request role) and is revoked from `public`, `app_user`, `app_reader` and `readonly_reporter`.
     - A later slice then adds or changes one helper, never the core.
     - The alternative: restate the whole definer with the new blocks, as DP1 did. That is smaller now, but every later slice restates 400 lines.
   - **Erased with the case**, as point 5's table says: the documents and intakes of a customer erased whole (their files marked deleted with `bytes_pending`, so DP1's worker removes the bytes in each file's own company), the visit offers not chosen, and the notices about the erased lead or customer. Every subject id goes into `app.lead_anonymise_scope` for the append-only exceptions, as DP1 does.
   - **Kept** records are counted in `erasure_json.kept` with their record and reason, one line per kind that has rows.
   - **The audit trail:** the audit rows whose aggregate is one of the new kinds of record about the person (a survey, a document, an intake, a visit offer, a subsidy gate) are blanked with `app.audit_blank()`, as DP1 blanks a lead's.
   - Nothing kept is deleted or changed, and no append-only ledger is touched beyond what DP1 already does.
7. **The copy, extended** (lead to confirm).
   - The new parts are `surveys`, `site_photos`, `signatures`, `documents`, `visits`, `subsidy`, `handover`, `dispatches`, `returns` (customer side) and `attendance`, `expenses`, `incentives`, `salary_sheets`, `feedback` (staff side). Each is a CSV of only the columns `PRIVACY_EXPORT_COLUMNS` lists, masked as DP1 masks: consumer, portal and identity numbers by their last four, free text through `redactText()`, codes in words, dates in India's time. No cost, margin, rate, bank detail or image.
   - `app.privacy_export_records()` is restated from DP1's latest (or split per module, as point 6), and keeps DP1's finding 1:
     - a person's copy holds the customer-level parts only for the customers they are the only person of;
     - a lead's copy holds only the lead's own records;
     - nothing of another person, another employee or another company's records the case cannot see.
   - The ZIP's part names and column headings come from the catalogue entries DP1's worker uses.
   - The copy's audit row records each part's rows under a key the audit redaction does not treat as personal. This is DP1's review R3: the key `phones` is written as `****` today (lead to confirm taking it here).
8. **Third parties** (lead to confirm; a question for the owner if the lead prefers). Some tables hold people DP1's subject kinds cannot name: a vendor's people (`vendor_contacts`), a driver's name and phone on a dispatch (`dispatches.driver_name`, `driver_phone`) and a lender's staff, if any.
   - The register classifies them `third party`, kept with the record they belong to (`tax_records` for a dispatch, the supplier's record for a vendor contact). No erasure or copy path is built for them.
   - The case form still offers only a lead, a customer's person or a staff member. A request from a third party is answered by the Executive by hand.
   - Record this under "For the owner" in the report.
9. **Periods: none new.** DP1b adds no `WORKSHOP_DEFAULTS` value. A kept record's period is its existing named default (`retention.projectYears`, BLUEPRINT §7.9's financial and field-photo periods through the existing settings, `attendance.selfieDays`, `retention.chiefBriefingDays`), and the answer's sentences name no period. Records with no period yet (`voice_commands`, `voice_sessions`) stay STATUS's follow-ups. The privacy notice gains a line only where it would otherwise be untrue about a new category: field photos, signatures, attendance check-ins and their places. Each changed sentence goes on the owner's list for the client's legal review, beside DP1's.
10. **DP1's small follow-ups taken here** (lead to confirm): review R3 (point 7) and R4 (`packages/db/tests/security/privacy.test.ts` turns off `privacy_requests_guard` around its deletes; the guard fires on update only, so the deletes need no change to the trigger). Also the `files` row of DATABASE §6, which lists no `discom_pack_pdf` (DP1's prep note).
11. **Tables of slices that merge after this one** (lead to confirm):
    - Build on what `main` holds when DP1 has merged.
    - At each later take of `main`, classify the tables that came in with the merged slices, as point 5's table proposes, with their fixture rows, helper blocks and copy columns.
    - A slice that merges after DP1b finds the guard failing on its tables. Its integration prep adds its entries, as point 5's table proposes, with their fixture rows and the helper blocks or copy columns their fate needs. The lead copies this brief's row for it into that slice's prep note.
    - DP1b adds one line to [AGENTS §6](../../../AGENTS.md#6-database-changes) and to the `add-table` skill's checklist ("classify the table in `PRIVACY_COVERAGE`; the guard fails until it is").
    - The alternative: DP1b waits until F3, J11, AG2, AG3, R2, HR4 and HP1 have all merged, then covers them in one build. That is complete at once, but it waits for the whole queue.
12. **Screens: no new screen.**
    - A case's page and the erasure's confirmation dialog show the new kept and erased records through the new catalogue sentences (`privacy.kept.*`, `privacy.why.*`, `privacy.erased.*`).
    - The copy's parts list on the case page shows the new parts with their row counts.
    - `privacy.spec.ts` gains one assertion that a kept record of a new kind (a subsidy application of the journey's customer) shows in the erasure's answer with its reason, with axe.
    - No baseline is made here. If a picture changes, the lead's prep remakes it.
13. **Documents.**
    - SECURITY §5's rights line: erasure and the copy cover every table in `PRIVACY_COVERAGE`, and the guard keeps it so.
    - DATABASE §7: a "Privacy coverage" line naming the register and the guard. §4.1: the helper definers, with DP1's two definers' rows updated.
    - phase7 §4's DP1 line: a "Built (DP1b)" note.
    - `pnpm db:docs` regenerated.
    - The owner's list in the report: the changed notice sentences, the third parties (point 8), the staff-side alternative (point 3).

**Early check (Tier A):** once the register, the guard, the coverage fixture, the restated erasure and copy definers (or their helpers) and their tests are committed, write a short report, push `report: dp1b-privacy-coverage early check`, then stop. The tests to commit first:
- **The register is complete.** The guard of point 2 passes on `main` as merged, fails on a table made in a rolled-back transaction with a `name` and a `phone` column, and fails on a file purpose with no entry. The person-shaped column check passes, and every column it lets pass is named in the register with why.
- **Every customer-side entry is proved.** With the coverage fixture:
  - the erasure of the customer's lead empties every `erased` entry's columns and keeps every `kept` entry's rows unchanged, each counted in `kept` with its reason;
  - the scope rows are in place for each `ownRule` entry;
  - the files erased (a document's, an intake's masked copy) are marked deleted with `bytes_pending` and listed with their companies for DP1's worker;
  - the control person's rows are unchanged.
- **One person of a customer with others.** Their copy holds none of the other person's documents, intakes, visit offers, photos or signatures (DP1's finding 1, extended), and their erasure leaves the other person's records as they were.
- **Every staff-side entry is proved.** The employee's erasure erases nothing and lists every kept staff record with its count. Their copy holds each staff part with their own rows only, never the control employee's, and no selfie, receipt image, cost or another person's salary line.
- **Masking.** The new parts carry consumer, portal and identity numbers by their last four only, no cost, margin, rate or bank detail, and only the listed columns. Unit tests extend DP1's `export.test.ts`.
- **Another company.** A case of company 1 neither erases nor copies company 2's records of the same shared customer beyond what DP1 already erases across companies (the customer's leads in every company), and the files of company 2 are removed in company 2's own request.

Files owned:
- `packages/contracts/src/privacy/coverage.ts` and its unit test; the new values in `packages/contracts/src/privacy/index.ts` (DP1's file, owned by no slice once DP1 has merged).
- The migrations restating `app.erase_privacy_subject()` and `app.privacy_export_records()`, and the helper definers.
- `packages/domain/src/privacy/export.ts` (the new parts' columns) and `export.test.ts`.
- `packages/db/src/testing/privacy-subjects.ts` (the coverage fixture) and its export from `@shakti/db/testing`.
- `packages/db/tests/security/privacy-coverage.test.ts`; the coverage cases in `packages/domain/tests/commands/privacy.test.ts` (or a new `privacy-coverage.test.ts` beside it); the R4 fix in `packages/db/tests/security/privacy.test.ts`.
- The `privacy.*` and `privacyExport.*` additions in `en.json`, and the notice sentences point 9 names.
- The one line in AGENTS §6 and the `add-table` skill (point 11), and the documents of point 13.

Do not touch:
- Any other module's commands, policies, triggers or definers. Call or read them inside the erasure and copy definers only.
- AU1's and VC1's scope triggers, F4's selfie sweep, W2's media retention, the import purge and the retention job `app.anonymise_stale_leads()`.
- J3's file checks and `app.file_is_sensitive()`.
- DP1's machine, permissions, worker and screens beyond the catalogue sentences and the parts list (point 12).
- Any file of a queued slice still on its branch (F3, FN6, J11, AG2, AG3, R2, HR4, HP1, TC4): their entries come with them (point 11).
- `WORKSHOP_DEFAULTS` (no new period).

Review checklist:
- Every table in the database and every file purpose has an entry; the guard fails on a new table or purpose with a person's data and no entry, and was shown to fail.
- No `none` entry hides a person-shaped column without a stated reason.
- Every `erased` entry is erased, every `kept` entry is kept and named in the answer with a reason that names no law and no period, and every `ownRule` names a rule that exists.
- The copy holds only the person's own records, only listed columns, masked as the screens mask; no cost, margin, rate, bank detail, image or another person's data.
- A kept customer's tax, subsidy, handover and payment records are untouched; a customer erased whole leaves no document, intake, photo or notice of theirs behind, and their files lose their bytes in each file's own company.
- Staff records are kept and listed, never erased.
- Nothing invented: no new period, no legal citation, no contact.
- The restated definers keep every line of DP1's latest body that this brief does not change, and every helper checks nothing a request role can reach.
- Every step is audited as DP1's are, with counts and never values.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and DP1's lines in §4) as its source, with DP1's run file as merged. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`), or the lead's session. Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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

  Run your own journeys through the lock (`pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/privacy.spec.ts --ignore-snapshots`) and say in the report which ran. A seat's integration prep runs the whole journey set and makes the Linux baselines (DECISIONS, 28-11 and 01-12-2026), so make no baseline yourself.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>" (or "lead's session"). Commit it with the subject `report: dp1b-privacy-coverage <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: dp1b-privacy-coverage blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time you take `main` in (0359 on 04-12-2026; DP1's seven and the other queued slices' come before yours once they merge). The lead renumbers them at the merge. Never cite a migration number in code. When you restate a definer, diff its body against `main`'s latest migration that defines it, and say in the report which one that was.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 03-12-2026, [STATUS](../../10-status.md#in-progress), and the slices in flight beside it):**
- `dp1-privacy-rights`: **needed first.** The erasure, the copy, their contracts and worker. Its prep head also holds F3, FN6 and AG1.
- `f3-field-jobs` and `fn6-job-costing` (prepped): surveys, photos, signatures, the photos' place, job budgets. They should be on `main` before DP1, so before this build starts.
- `ag1-sizing-agent` (ahead-prepped): changes `sizings`' facts, not their columns. No new table.
- `j11-handover-cmc`, `ag2-orchestrator`, `ag3-chief-of-staff`, `r2-returns-surplus` and `hr4-ca-export` (built, waiting for the cap or the queue): their tables are in point 5. Whichever merges after DP1b adds its entries at its prep (point 11).
- `hp1-help` and `tc4-connector-updates` (prepped): `help_feedback`, and two connector tables with no person's data. The same rule applies.
- `sr1-hardening` (SR1 part two, on `hold`): no table. It redefines grants and policies; keep its lines if it merges first.
- `f5-uploads-push`, `h4-inventory-home`, `rp1b-margins` and `g3-phase3-exit`: no table of a person (H4 adds one index).

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine. `app.erase_privacy_subject()`, `app.privacy_export_records()`, `files_purpose_check` and `app.platform_only_permissions()` are the ones to diff.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `nav.ts` (DP1b adds no entry) and `copy-lint.config.json`;
- `WORKSHOP_DEFAULTS` (DP1b adds none);
- the permission catalogue and seed (DP1b adds none);
- the file purposes (DP1b adds none; it classifies them in its register);
- the event catalogue and worker registry (DP1b adds none);
- the testing lists, the retention list and `PRIVACY_COVERAGE` (one entry per table, kept in the register's order);
- `turbo.json` and `.env.example`.

## Report

### 04-12-2026, early check, a builder lane in the lead's cloud VM (Opus 5.5 at high)

**Built** (branch `feat/dp1b-privacy-coverage`, `main` taken in at `c4b01abce`; one migration after `main`'s last, 0372, with a later journal time):
- The register: `packages/contracts/src/privacy/coverage.ts` (`PRIVACY_COVERAGE`, one entry per table of `public` and `app` in name order, 200 entries; `PRIVACY_FILE_COVERAGE` in `FILE_PURPOSES` order; `PRIVACY_OWN_RULES`; `PERSON_REFERENCE_COLUMNS`, `isPersonDataColumn()`, `unaccountedPersonColumns()`), exported from `@shakti/contracts`; the new values in `packages/contracts/src/privacy/index.ts` (10 copy parts, 18 kept records, 5 kept reasons, 4 erased records).
- The guard: `packages/db/tests/security/privacy-coverage.test.ts`.
- The migration `dp1b_privacy_coverage`: four helper definers called by the erasure, `app.erase_privacy_projects()`, `app.erase_privacy_logistics()`, `app.erase_privacy_finance()` and `app.erase_privacy_people()` (each `security definer`, `search_path = ''`, checks `privacy.write` on the company, revoked from `public`, `app_user`, `app_reader` and `readonly_reporter`); `app.erase_privacy_subject()` restated from 0372's body and `app.privacy_export_records()` from 0370's (their latest), every line kept, the helpers' parts added.
- The copy's columns: `packages/domain/src/privacy/export.ts` (the ten new parts; `payments` gains `paidOn`, `source`, `remindedOn`). R3: `privacy.export.record` audits each part's row count as `partRows` (`packages/domain/src/commands/privacy/export.ts`).
- The coverage fixture: `packages/db/src/testing/privacy-subjects.ts` (`seedPrivacySubjects()`, `seedPrivacySharedCustomer()`, `privacyRowKey()`), exported from `@shakti/db/testing`: a customer in companies 1 and 2 with a row in every customer-side table and a file of every purpose the register gives a side, a control customer, an employee with a row in every staff-side table, and a control employee.
- `en.json`: `privacyExport.files.*` and `privacyExport.headers.*` for the new parts, `privacy.parts.*`, `privacy.kept.*`, `privacy.why.*` (no law, no period) and `privacy.erased.*` (the `files` sentence now names papers); `apps/web/src/screens/contract-values.ts` follows the contracts.
- R4: `packages/db/tests/security/privacy.test.ts` no longer disables a trigger around its deletes; the staff copy's parts are five.
- `docs/data/` regenerated.

**Tests added:** contracts `coverage.test.ts` 10; db `privacy-coverage.test.ts` 6 (complete both ways, person-shaped columns accounted, named columns exist, a rolled-back `privacy_guard_probe (id, name, phone)` is named, a file purpose with no entry is named, own rules exist); domain `tests/commands/privacy-coverage.test.ts` 7 (the customer's copy: every customer part has rows, only listed columns, no control marker, company 2's paper absent, Aadhaar by its last four, no cost or rate; the copy's audit `partRows`; the staff copy; the lead's erasure walked over every customer-side entry and file purpose with the control unchanged and the intake's masked copy marked deleted with `bytes_pending` and given to the worker; the staff erasure walked, nothing erased, six kept lines; one person of a customer with others, copy and erasure; a customer erased whole with papers in companies 1 and 2, the notice deleted, and each file given to the worker with its own company); `export.test.ts` +3 (12).

**Checks** (each through `heavy.sh`):
- `pnpm typecheck` per workspace (`@shakti/contracts`, `@shakti/db`, `@shakti/domain`, `web`): clean.
- eslint on each touched folder: clean; the final whole-repository `pnpm lint`: exit 0.
- Unit tests: contracts 365 passed; db 206 passed (after `pnpm db:docs`); domain 3867 passed; web 1491 passed, 1 skipped.
- `pnpm test:security`: db 96 files, 3042 passed; domain 157 files, 2380 passed; web 56 files, 619 passed, 2 skipped. No flake met, nothing rerun.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean (five of my files formatted). `pnpm db:docs`: regenerated. `machines:docs`: not touched.
- `pnpm build` and `pnpm --filter web js-budget`: every page within its budget (119 pages).
- Journeys: not run at the early check (no screen changed yet).
- `EXPLAIN (ANALYZE)`: no list or search added.

**Decisions the brief did not settle (assumptions):**
1. Tables with only id references and no person's data (`customer_merges`, `duplicate_candidates`, `opportunity_tags`, `whatsapp_message_keys`, `whatsapp_milestone_sends`, `tally_purchase_vouchers`) are `none` with those columns named under `checked`, with why.
2. A Tally ledger is matched to the customer by GSTIN, the only link it has.
3. An intake never filed is deleted whole (counted as `intakes`) rather than emptied: a rejected intake must keep its reason.
4. Bank-proof identity papers are left out of the copy (a bank detail); an Aadhaar card is copied by its last four only.
5. An intake's state is written as filed, not used or received; a document request's outcome as sent yes or no.
6. A staff answer lists leave, attendance, expenses, incentives and other privacy cases only when it has some (DP1 always listed leave).
7. The payments part mixes three kinds of row (milestone, payment received, reminder sent); the new columns stand empty on the others. A received payment is counted under DP1's `payments` line through its milestone's paid amount.
8. Notices to staff about an erased lead, chat or erased-whole customer are deleted (`notices`); about a kept record they stay, with ids only.
9. Other privacy cases about the person are kept (`privacy_requests`, `audit_trail`).
10. The purposes `job_photo`, `receipt` and `selfie` are classified as holding nothing yet: no screen or worker stores such a file.
11. Counts across companies follow DP1: the lead's erasure counts the customer's records in every company it erases.
12. Point 6's split: four helper definers by module, called in order, rather than one larger body.

**For the owner** (to the client's legal adviser):
- The third parties of point 8: suppliers' people (`vendor_contacts`), the driver's name and phone on a dispatch, and the grievance officer (`privacy_contacts`), each kept with its record and never in a copy.
- The staff-side alternative of point 3.
- The notice sentences of point 9 are not written yet; they come with the screens and documents after the early check.

**Unfinished (after "continue"):** the case page and dialog through the new sentences, the privacy notice lines, `e2e/privacy.spec.ts`, the AGENTS §6 and `add-table` line, the documents of point 13.

**Skills loaded:** none (the early check adds no table and no command).


### 04-12-2026, done, a builder lane in the lead's cloud VM (Opus 5.5 at high)

The lead accepted the early check (04-12-2026), with assumptions 1 to 12 as named defaults; this entry builds on it from `8753e8269`.

**Built since the early check:**
- Screens (point 12): no component changed. The case page's parts list, erased list and kept lines already render through the catalogue, so the new values show by their `privacy.parts.*`, `privacy.erased.*`, `privacy.kept.*` and `privacy.why.*` sentences. The erasure dialog's two sentences name the new records: `privacy.dialogs.eraseRemoves` (papers sent and never filed, visit times not chosen) and `eraseKeeps` (subsidy applications, site photos, handover signatures).
- The privacy notice (point 9): `privacyNotice.sections.collect.body` gains site and work photos with where and when each was taken, the handover signature, and staff check-ins with their place. No period was added.
- The journey: `apps/web/e2e/setup/privacy.ts` gives the erasure customer a confirmed rooftop order under PM Surya Ghar, its project and a subsidy application (written with the guards set aside, as J4's subsidy fixtures are; a customer made by an earlier run is given one too). `apps/web/e2e/privacy.spec.ts` asserts that the erasure's answer names "Subsidy applications, their steps and the papers sent to the electricity company: records the subsidy scheme asks us to keep", with axe on the page.
- Documents (points 11 and 13):
  - AGENTS §6 step 6 and the `add-table` checklist: classify the table in `PRIVACY_COVERAGE`.
  - SECURITY §5's rights line names the register and the guard.
  - DATABASE §4.1: the four helper rows, with DP1's two definers' rows updated (0373 added).
  - DATABASE §6: `discom_pack_pdf` in the `files` row's purposes (point 10).
  - DATABASE §7: a "Privacy coverage" line.
  - phase7 §4's DP1 line: a "Built (DP1b)" note.
  - `pnpm db:docs` regenerated.
- The restated definers were diffed against `main`'s latest bodies: `app.erase_privacy_subject()` against 0372, `app.privacy_export_records()` against 0370.

**Checks** (each through `heavy.sh`):
- Journeys: `pnpm build && pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/privacy.spec.ts --ignore-snapshots`, on the host with axe: 37 passed (1.6 minutes). No baseline was made.
- `pnpm test:security` (the database already held the journey seed's rows):
  - db 96 files, 3042 passed. The first run met one collision: `alert-counts.test.ts` inserts the Co-pilot's cap for company 3, which the journey seed had written (`0199e2e0-…a000` to `a002`). I deleted those three seed rows, which the seed writes again, and the rerun passed.
  - domain 157 files, 2375 passed. `reader-parity.test.ts` timed out at 20 s in five cases, also when rerun alone. With `--testTimeout 300000` all 8 cases passed, with every query equal on both pools (133 s): the database is slow, the results are right.
  - web 56 files, 618 passed, 2 skipped, 1 failed: `sync.test.ts` "pages a round…", rerun alone, "the pull never finished". The pull sends every active stocked item, and 412 of the 414 on this database were written in the last three hours by repeated suite runs (12 by the coverage fixture), past the test's cap of 99 pages of 3. The database has aged; this needs a fresh database, the lead's to make. At the early check, on the same database with fewer runs, the web suite passed 619.
- Unit tests: web 1491 passed, 1 skipped; db 206 passed (contracts and domain unchanged since the early check: 365 and 3867).
- Typecheck of the four workspaces: clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. Whole-repository `pnpm lint`: exit 0.
- `pnpm build` and `pnpm --filter web js-budget`, last: every page within its budget (119 pages; no new page).
- `check-doc-links.py`: the same 9 findings as without this branch's changes (other run files and line anchors), none from DP1b.
- `EXPLAIN (ANALYZE)`: no list or search added.

**For the owner** (to the client's legal adviser), in addition to the early check's list:
- Assumption 4, at the lead's word: bank-proof papers are left out of a person's copy until the adviser answers, since a person's own bank detail may belong in their copy.
- The changed sentences for the legal review:
  - `privacyNotice.sections.collect.body`: "…when you agreed to be contacted; photos of your site and of the work, with where and when each was taken; and your signature when the work is handed over. For our staff, we also keep each attendance check-in with the place it was made."
  - `privacy.dialogs.eraseRemoves` and `eraseKeeps`, as above.
  - The new `privacy.why.*` reasons: `government_records` "records the subsidy scheme asks us to keep", `pay_records` "records of what we paid", `job_costs` "needed to show what the work cost", `reconciliation` "needed to match payments with the accounts", `handover_proof` "proof that the work was handed over".
- Point 8's third parties and point 3's staff-side alternative, as in the early check.

**Unfinished or uncertain:**
- The web security suite's `sync.test.ts` paging case on this aged database (above). A fresh database is needed to see the whole suite green in one run.
- HP1 (`role_guide`) and J11 (`handover_kit_pdf`) add nothing here; the guard names them at the lead's re-take.

**Skills loaded:** none (no table, no command, no component changed).

### 04-12-2026, fixes, a builder lane in the lead's cloud VM (Opus 5.5 at high)

Every finding of the review (`655c8ad66`) is fixed, as the lead's note says. 0373 was edited in place, before the first `db:migrate` of the recreated slot database.

| # | Fix | Proof |
|---|---|---|
| 1 | `app.erase_privacy_projects()`: `v_files` also takes every `customer_document` file naming a customer erased whole, filed or not (`files.account_id`, not yet deleted). | Domain "a customer erased whole": an unfiled upload is added beside the filed papers. All four files are marked deleted with `bytes_pending` and given to the worker with their companies. |
| 2 | `unaccountedPersonColumns()` names a person's data column on a table with a side unless a side's fate names it (rows erased, the column in `erase`, `columns` or `erasedWhole`, an own rule or a file purpose), or the entry lists it under `checked` (no person's data) or the new `keeps` (kept with the row, with why). The patterns gain `*_email`, `*_address`, `mobile*`, `aadhaar*`, `last4` and `dob`. The 23 columns this named on `main` are listed: `keeps` for the staff record (`employees`, `users`), sign-in (`mobile_devices.name`, `sessions.ip_address`), check-in places, the driver and suppliers' people and the grievance officer (third parties), the signer, the consumer number and the Tally mirror; `checked` for `customer_loans.lender_name` (a bank's name). Person references keep their rule: a reference to a side the entry declares is covered by that side's fate. | db guard: `contacts.alt_phone` and `attendance_events.customer_phone` added in a rolled-back transaction are both named. Contracts unit test: a named column, a kept table with `keeps`, and rows erased whole. |
| 3 | `app.privacy_export_records()`: a lead's copy carries signatures and identity papers only when its customer has the one person (`v_contacts`), as `people` and `phones` do. | Domain "one person of a customer with others": the lead's copy has its project but no signer and no identity paper. A new case: the lead of a one-person customer has both. |
| 4 | Each of the four helpers also refuses a company outside the request, with the core's check. | (No request role can execute the helpers; defence in depth.) |
| 5 | The copy lists every identity paper but `bank_proof`, by kind and last four. PAN is written "PAN". | The fixture's paper gains a PAN (`5678`) and a bank detail (`9012`). The person's copy lists Aadhaar and PAN, never `9012`. |
| 6 | Surveys, site photos and papers are kept for `government_records` only where their project is under a scheme (`projects.scheme <> 'none'`), otherwise for `tax_records`. A record may now have two lines, so the case page keys a kept line by record and reason. The register gains `withoutScheme` (`BY_SCHEME`). The dialog's `eraseKeeps`, `erasure.notYet` and `erasure.nothingErased` say "records we need to keep", which is true for each reason. | The domain walk accepts either reason. The fixture's project is under no scheme: surveys, site photos and papers are `tax_records`, subsidy `government_records`. The journey's customer is under PM Surya Ghar and still reads its subsidy line. |
| 7 | The purpose case widens `files_purpose_check` in a rolled-back transaction and expects the probe named. The customer walk compares each kept line's count with the fixture's rows (`keptCountProblems()`). Tables counted with another are listed with why, and the counts beyond the subject's own rows are named: company 2's paper, the staff fixture's visits on the project, and the cases the file logged earlier. `unavailability`'s staff record is `attendance`, as the SQL counts it. The staff fixture's assignment and visit are now on the subject customer's project, by id. | All counts match. |
| 8 | The core locks the subject's chats (`whatsapp_threads`, `order by id for update`) right after it finds them, before any helper runs. | Covered by the suites; no race test. |

**Checks** (each through `heavy.sh`; the slot database was recreated empty, then `pnpm db:migrate` and `pnpm db:seed`):
- `pnpm test:security`: db 96 files, 3043 passed; domain 157 files, 2381 passed; web 56 files, 619 passed, 2 skipped. No flake, nothing rerun.
- Unit tests: contracts 366, db 206, domain 3867, web 1491 passed (1 skipped).
- Typecheck of the four workspaces: clean. eslint on each touched folder: clean. Whole-repository `pnpm lint`: exit 0.
- `pnpm copy-lint`, `pnpm format:check`: clean. `pnpm db:docs`: no change.
- `pnpm build` and `pnpm --filter web js-budget`: every page within its budget (119 pages).
- Journeys: `e2e:seed`, then `playwright test e2e/privacy.spec.ts --ignore-snapshots`, on the host with axe: 37 passed. The erase dialog's picture (`privacy-erase-dialog`) changes with `eraseKeeps`; the lead's prep remakes it.

**For the owner** (to the legal review), added to the done entry's list:
- The changed sentences `privacy.dialogs.eraseKeeps` ("Records we need to keep stay, such as …"), `privacy.erasure.notYet` and `privacy.erasure.nothingErased`.
- Assumption 4 now leaves out only bank proof; a PAN is listed by its last four.

### 04-12-2026, fixes 2, a builder lane in the lead's cloud VM (Opus 5.5 at high)

Finding 9 of the re-check (`d7dc76f6e`) is fixed, as the lead's note says. 0373 is unchanged (the finding needs no SQL change), and the recreated slot database was migrated and seeded before any suite.

**The rule** (`packages/contracts/src/privacy/coverage.ts`, `fateCovers()`):
- `erase: 'rows'` covers a person's column only with the new `allRows` flag (helper `erasedAll()`), set only where the SQL deletes every row about the person. It is set on `contact_phones` alone: `app.erase_privacy_subject()` deletes `v_phone_ids`, every phone of every person erased (`v_contacts`).
- `erasedWhole: 'rows'` covers no column: a kept customer keeps those rows, so not every row about the person goes. `allRows` is therefore typed on the `erased` fate only.
- `byPurpose` covers no column.
- `ownRule` stays covering, with one narrowing: a rule may list the columns it `empties` before its row goes, and it then covers only those. `webhook_purge` blanks `payload_json` at `webhookPayloadDays` (30) and deletes the row at `webhookRowDays` (90), so a `sender_name` beside the payload would outlive the payload's period; `import_purge` blanks `raw_json` and `normalised_json` (it serves only the `import` file purpose). Without this, the lead's fourth probe (`webhook_inbox.sender_name`, an `ownRule` table) could not be named while `ownRule` stays covering.
- A listed column (`erase`, `columns`, `erasedWhole` as a list) still covers itself.

**Where each column sits.** The guard passes on `main`'s schema plus the branch (200 tables).

The 23 columns of the first fix round sit where they were. None of their tables had a `rows` fate, so the stricter rule changes nothing for them:

| Table | Columns | Under | Why |
|---|---|---|---|
| `attendance_events` | `lat`, `lng` | `keeps` | where the check-in was made, kept with the staff member's attendance (staff side kept) |
| `customer_loans` | `lender_name` | `checked` | a bank's or lending company's name |
| `dispatches` | `driver_name`, `driver_phone` | `keeps` | the driver, a third party kept with the dispatch (point 8) |
| `employees` | `name`, `phone` | `keeps` | the staff record (DP1's assumption 8) |
| `mobile_devices` | `name` | `keeps` | a staff member's phone, kept with the sign-in record |
| `privacy_contacts` | `name`, `email`, `phone` | `keeps` | the grievance officer the company publishes (point 8) |
| `project_signatures` | `signer_name` | `keeps` | proof of the handover |
| `sessions` | `ip_address` | `keeps` | a staff sign-in, until it ends |
| `subsidy_applications` | `consumer_no` | `keeps` | the electricity connection's number, kept for the scheme |
| `tally_ledgers` | `name`, `gstin` | `keeps` | the Tally mirror, read-only |
| `tally_vouchers` | `party_name`, `payload_json` | `keeps` | the Tally mirror, read-only |
| `users` | `name`, `email`, `phone` | `keeps` | the staff sign-in record (DP1's assumption 8) |
| `vendor_contacts` | `name`, `email` | `keeps` | a supplier's people, third parties (point 8) |

The stricter rule named 10 more columns on the same schema. Each is now classified:

| Table | Columns | Under | Why |
|---|---|---|---|
| `activities` | `body` | `keeps` | only a note has text (`activities_body_check`). The erasure deletes every note of a customer erased for the person (`v_full`); a note on a customer the person shares with others stays with that customer. |
| `activities` | `payload_json` | `checked` | ids, codes and counts only (`payloadProblem()` refuses a name, a number or free text) |
| `contact_phones` | `e164` | covered | `allRows` |
| `copilot_notes` | `body` | `keeps` | a note on a lead the erasure keeps (a customer the person shares) stays with that lead; an erased lead's notes are deleted |
| `files` | `captured_at`, `captured_lat`, `captured_lng`, `captured_accuracy_m` | `keeps` | `files_captured_check` allows a place only on site, inspection, arrival and signature photos, and every one of those purposes is kept with its record |
| `identity_documents` | `last4` | `keeps` | a kept customer's paper, by its last four digits only; a customer erased whole loses the row |
| `notifications` | `payload_json` | `checked` | the ids a notice's link is made from (the table's own rule), never a name, a number or free text |

**Tests** (2 new, 2 changed):
- db guard (`privacy-coverage.test.ts`), 8 cases (was 7):
  - New: "fails on a person's new column where only some rows go". It adds `activities.caller_phone`, `visit_offers.contact_email`, `files.uploader_phone` and `webhook_inbox.sender_name` in a rolled-back transaction, and expects exactly those four named.
  - Changed: "names only columns that exist" now checks the `keeps` names too.
- Contracts unit tests (`coverage.test.ts`), 13 cases (was 11):
  - New: "says every row goes only for rows erased". `allRows` appears only with `erase: 'rows'`, and today only on `contact_phones`.
  - New: "counts rows as covering a column only when every row about the person goes". It covers `allRows`, a whole-row rule, rows in part, `keeps`, `erasedWhole: 'rows'`, `byPurpose` and `webhook_purge`'s `empties`.
  - Changed: the reason check covers `keeps` too and refuses a column listed under both.
  - Changed: the `byPurpose` case now expects its `driver_name` named.

**Checks** (each through `heavy.sh`, on the slot database at 54331, recreated empty and then `pnpm db:migrate` and `pnpm db:seed`):
- db `privacy-coverage.test.ts`, `privacy.test.ts` and `grants.test.ts`: 3 files, 431 passed.
- domain `privacy-coverage.test.ts` and `privacy.test.ts`: 2 files, 37 passed.
- contracts unit tests: 30 files, 368 passed.
- Typecheck of `@shakti/contracts`, `@shakti/db` and `@shakti/domain`: clean.
- eslint on `packages/contracts/src/privacy` and `packages/db/tests/security`: clean.
- `pnpm format:check`: clean.
- The whole-repository `pnpm lint`: exit 0.
- Not rerun, since no SQL, copy, page or command changed: the whole `pnpm test:security`, `copy-lint`, build, `js-budget` and the journeys.
- `EXPLAIN`: no list or search was added.

**Documents:** DATABASE §7's "Privacy coverage" guard sentence now states the stricter rule. SECURITY §5's sentence ("a column … that no entry accounts for") still holds and is unchanged.

**For the lead** (found while classifying; not changed):
- Calls to the erased person's numbers on a lead the erasure keeps lose their recordings, transcripts and call ids (`v_person_calls`). The Caller Co-pilot's notes on those calls stay: `copilot_notes` is deleted by `opportunity_id = any (v_leads)` only, a line from the retention job (0207) through DP1.
- The note's `body` (up to 600 characters) is an assistant's summary of a call with the person. To close the gap, add `or x.provider_call_id = any (v_person_calls)` to that delete, with a domain case. The slot database was already migrated when this was found, and the finding did not need the change.

**Skills loaded:** none (no table, no command, no component changed).

## Review

### 04-12-2026, slice reviewer, a review lane in the lead's cloud VM (Opus 5.5 at high)

Reviewed `feat/dp1b-privacy-coverage` at `89bd90b47` against `origin/main` `a00bdfd26` (the merge base). Verdict: **two high findings block the merge.**

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| 1 | High | `packages/db/migrations/0373_dp1b_privacy_coverage.sql` lines 58 to 66 (`app.erase_privacy_projects()`, `v_files`) | A customer erased whole loses only the files that a `documents` row (or its identity row) names. A `customer_document` upload that was never filed still carries `files.account_id` (J3's `begin-upload.ts` sets it when the upload starts, and the upload sweep refuses only uploads still pending). Such a file is neither marked deleted nor given to the worker. Reproduced on the slot database: a lead whose customer had one ready, unfiled `customer_document` file was erased (`customers: 1`, `documents: 0`), and the file stayed `deleted_at` null and `bytes_pending` false. The person's bill or identity paper outlives an "irreversible" erasure, while the register says `customer_document` is erased whole (`erasedWhole: 'rows'`) and the dialog says papers are erased. | Add `union select f.id from public.files f where f.purpose = 'customer_document' and f.account_id = any (v_erased_whole)` to `v_files`. Add an unfiled upload to the "customer erased whole" case in `privacy-coverage.test.ts`. | confirmed |
| 2 | High | `packages/contracts/src/privacy/coverage.ts` line 888 (`unaccountedPersonColumns`) and `privacy-coverage.test.ts` | The guard counts a data-shaped column (name, phone, email and the like) only on a table that declares no side. A new person's column on any table that declares a side passes silently. Tried on the slot database: with `contacts.alt_phone` and `attendance_events.customer_phone` added, the guard passed. It did fail on the new table, and on `account_id` added to a staff-only table and `employee_id` added to `tags`. So a later slice can add `contacts.alt_phone`, `whatsapp_messages.body_raw` or `customer_sites.landmark_phone`: the erasure leaves it, the copy omits it, and every test stays green. That is the gap the brief's guard exists to close, and DATABASE §7's "Privacy coverage" line claims the guard fails "on a column that … holds their data that no entry accounts for". | On a table with a side, require every person-data column to be named in that side's fate (the `erase`, `columns` or `erasedWhole` list) or under `checked` (or a new `keeps` map) with why. Widen the patterns with `*_email`, `*_address`, `mobile*`, `aadhaar*`, `last4` and `dob`. Add a guard case that adds a column to an erased table and is named. | confirmed |
| 3 | Medium | `0373`, `app.privacy_export_records()`: `signatures` (line 988) and `identity_paper` (lines 1013 to 1021) | A lead's copy (`v_customer_wide := false`, line 804) lists every signature and every Aadhaar last four of the lead's projects, whoever they belong to. DP1's finding 1 keeps another person out of a lead's copy: the `people` and `phones` parts are filled only when the customer has a single person. Failure: a customer has two people, one asks for the lead's records, and the copy carries the other person's Aadhaar last four and, where that person signed the handover, their name. | When the lead's customer has more than one person (`v_contacts` empty for a lead), leave out `identity_paper` rows and the signer's name. Add the case to "one person of a customer with others" with a lead subject. | confirmed (read end to end) |
| 4 | Low | `0373` lines 34, 125, 149 and 206 | The four helpers check `privacy.write` but not that `p_entity` is in `app.entity_ids()`, which the lead's note asks for ("on the company"). No request role can execute them (ACL `postgres` only, checked), so this is defence in depth only. | Add the core's `p_entity = any (coalesce(app.entity_ids(), '{}'))` check to each helper. | confirmed |
| 5 | Low | `0373` line 1019 | Only `aadhaar` identity rows reach the copy. A `pan` row (an `IDENTITY_DOCUMENT_KINDS` value and a `identity_documents_kind_check` value) is dropped with no stated reason. Assumption 4 leaves out only bank proof, and the brief says "an identity paper by its kind and last four digits". | Use `x.kind <> 'bank_proof'`, or record PAN under assumption 4 for the legal adviser. | confirmed |
| 6 | Low | `0373` lines 83 to 94; `en.json` `privacy.why.government_records`, `privacy.dialogs.eraseKeeps` | Surveys, site photos and papers are always kept with `government_records`, which reads "records the subsidy scheme asks us to keep", even for a project under no scheme. Visits are kept under `tax_records`. The dialog calls all of these records "the law requires us to keep". The person is then given a reason that is untrue for their records. | Use `government_records` only where the project has a `scheme`, otherwise the project's own reason. Or put the wording on the owner's list for the legal review. | confirmed |
| 7 | Low | `privacy-coverage.test.ts` (db) lines 151 and 152; `privacy-coverage.test.ts` (domain) `check()` `kept` case; `coverage.ts` `unavailability` | The "purpose with no entry" case appends a string to an array and filters it, so it cannot fail. The `kept` walk checks that the record and reason are named, never the count. The register gives `unavailability` the record `staff_record`, but the SQL counts it under `attendance`. None of these lets a defect through today, and none would catch a regression in its area. | Drive the purpose case through a rolled-back `files_purpose_check` change. Assert each kept line's count against the fixture's rows. Align the `unavailability` record. | confirmed |
| 8 | Low | `0373` `app.erase_privacy_projects()` | No lock is taken on the chats being erased. An intake that the WhatsApp path inserts in a transaction overlapping the erasure commits after the helper's delete and survives. DP1's message blanking has the same window. | Lock the `whatsapp_threads` rows of `v_threads` in the core before the helpers run, `order by id for update`. | plausible |

**Checked and sound:**
- **Restated definers.** `app.erase_privacy_subject()` was diffed against 0372 and `app.privacy_export_records()` against 0370 (no later migration on `main` redefines either). Every line of both is kept except the staff branch's always-present `leave` line, now listed only when there is some leave (assumption 6, accepted).
- **Helper grants.** The ACL of the four helpers is `postgres` only. Each sets `search_path = ''` and is revoked from `public`, `app_user`, `app_reader` and `readonly_reporter`. The core's ACL is unchanged (`postgres`, `app_user`), and the copy's is unchanged too (adds `app_reader`).
- **Answer keys.** The helpers' audit ids match the commands' aggregate types (`survey`, `survey_photo`, `project_signature`, `document`, `document_request`, `document_intake`, `visit_offer`, `subsidy_application`, `subsidy_gate`, `discom_pack`). Their erased keys do not collide with the core's, and the kept lines have unique records, so the case page's `key={k.record}` holds.
- **The register.** On the migrated slot database the guard passes, with 200 tables and every file purpose classified both ways (`FILE_PURPOSES` order, `files_purpose_check`). It fails on a new table (tried) and on a person reference to an undeclared side (tried). Every own rule exists.
- **Cross-company and control rows.** The erasure leaves the control customer's and control employee's rows, company 2's kept paper, and the other person's records unchanged. Company 2's files go to the worker with their own company. The copy filters every new part by `p_entity`, carries only listed columns (`unlisted()` is empty), shows Aadhaar by its last four, and has no cost, rate, bank detail, driver, vendor contact or grievance officer.
- **The copy's audit.** `partRows` holds part names and counts only, and the `phones` part is no longer starred (R3). R4 removes the trigger toggling, and the deletes pass with the guard in place.
- **Documents and copy.** The documents (DATABASE §4.1 helper rows, §6 `discom_pack_pdf`, SECURITY §5, phase7 "Built (DP1b)", AGENTS §6 step 6, `add-table`) match the code, apart from §7's claim under finding 2. `docs/data/` is regenerated from 0373. The new `privacy.why.*` sentences name no law and no period, and no `WORKSHOP_DEFAULTS` value is added.
- **Tests run, on the slot database (port 54331).** It was empty, so it was migrated and seeded first, each step through `heavy.sh`. Results:
  - db `privacy-coverage.test.ts` 6 passed;
  - db `privacy.test.ts` with `grants.test.ts` 423 passed;
  - domain `privacy-coverage.test.ts` with `privacy.test.ts` 36 passed;
  - contracts `src/privacy` 10 passed.

**Not checked:**
- The journey `e2e/privacy.spec.ts` was read, not run (no sign-in in this lane). The same holds for every other journey, the screenshots and axe.
- The whole `pnpm test:security`, typecheck, lint, `copy-lint`, `format:check`, build and `js-budget` were not rerun. The builder's report covers them.
- `EXPLAIN`: the change adds no list or search. The erasure's `notifications` delete (`subject_id::text`, JSON keys) scans that table, once per erasure.

**State of the slot database:** migrated and seeded. The probe columns `contacts.alt_phone`, `attendance_events.customer_phone`, `attendance_events.account_id` and `tags.employee_id` and the table `zz_probe_customer_notes` were added and then dropped. Dropped-column slots remain in the catalogue, which the guard ignores. One probe customer, "Probe farm", was erased, and its unfiled file is left as finding 1 describes. No file of the branch was changed apart from this section.

### 04-12-2026, slice reviewer, re-check of the fixes (a review lane in the lead's cloud VM, Opus 5.5 at high)

Re-checked `655c8ad66..506fa8924` (`25853ef43`, `b4d9270ce` and the fixes report) against the review above, on the recreated slot database (port 54331). It was empty, so it was migrated and seeded first through `heavy.sh`. Verdict: **both high findings are fixed and nothing blocks the merge.** One medium follow-up is new (finding 9).

| # | Was | Now | Evidence |
|---|---|---|---|
| 1 | High | **Fixed** | Reproduced again with a scratch test, since removed: a lead whose customer was erased whole held two ready `customer_document` uploads that were never filed, one in company 1 and one in company 2. The answer was `files: 2, customers: 1`. Both files have `deleted_at` set and `bytes_pending` true, and the `privacy.files.erased` event names them `{id, entityId: 1}` and `{id, entityId: 2}`, so each is deleted in its own company. The domain case "a customer erased whole" now carries an unfiled upload and expects four files. |
| 2 | High | **Fixed** for every fate that names its columns | Added `contacts.alt_phone`, `attendance_events.customer_phone` and `subsidy_applications.applicant_name` to the slot database, as real columns. The guard named all three (`accounts for every column…` failed with exactly those three). The 23 columns already on `main` are each listed under `keeps` or `checked` with why. The new case adds two columns in a rolled-back transaction and expects them named. The residual gap is finding 9. |
| 3 | Medium | **Fixed** | A lead's copy now has signatures and identity papers only when its customer has the one person (`v_contacts`). In "one person of a customer with others", the shared customer is built by the same `customer()` builder, which makes a signature and an Aadhaar, a PAN and a bank-proof identity row. That lead's copy has its project but `signatures` and `identity_paper` are empty. The new positive case (a lead of a one-person customer: 1 signature, 2 identity papers) shows the empty result is not vacuous. |
| 4 | Low | **Fixed** | Each helper refuses a company outside the request. Called as the owner with `app.entity_ids = {1}` and `p_entity = 2`, all four raised "the company is outside the request"; with `p_entity = 1` the call answered. `app_user` still gets "permission denied", and the ACLs are `postgres` only, with `search_path = ''`. |
| 5 | Low | **Fixed** | The copy lists every identity paper except `bank_proof`, writing PAN as "PAN". The fixture's paper has an Aadhaar `4321`, a PAN `5678` and a bank detail `9012`. The copy lists the first two and never `9012`. |
| 6 | Low | **Fixed** | Surveys, site photos and papers are kept for `government_records` only where `projects.scheme <> 'none'` (`scheme` is not null, values `none`, `pm_surya_ghar`, `pm_kusum`), and otherwise for `tax_records`. The two lines of each pair cover every row between them: a paper without a project falls to `tax_records` through `coalesce`. The case page keys a kept line by record and reason. `eraseKeeps`, `notYet` and `nothingErased` now say "records we need to keep", and they are on the owner's list. |
| 7 | Low | **Fixed** | The purpose case widens `files_purpose_check` in a rolled-back transaction and expects the probe named. Each kept line's count is compared with the fixture's rows, with the tables counted under another record listed and why. `unavailability` is `attendance`. |
| 8 | Low | **Fixed** | The core locks the subject's chats (`order by id for update`) right after finding them, before any helper runs. `FOR UPDATE` conflicts with the key-share lock an inbound message or intake takes on its chat, so a concurrent insert either waits or is seen. A deadlock with a path that holds a chat and then reaches for the customer already existed in DP1, at its own `update whatsapp_threads`. Postgres aborts one side, so it is not a new finding. |

**New in the fixes:**

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| 9 | Medium | `packages/contracts/src/privacy/coverage.ts` `fateCovers()` | The guard counts a column as covered whenever its side's fate is `erase: 'rows'`, `erasedWhole: 'rows'`, `ownRule` or `byPurpose`, even where only some rows about the person go. Tried on the slot database with real columns: `activities.caller_phone`, `visit_offers.contact_email`, `files.uploader_phone` and `webhook_inbox.sender_name` all passed the guard. The erasure deletes only `activities` of type `note` and `visit_offers` not chosen, and keeps filed `document_intakes`, every `files` row of a kept purpose, and the `documents` and `identity_documents` of a kept customer (`erasedWhole: 'rows'`, from reading `fateCovers`). So a later slice's `activities.caller_phone` survives an erasure on every call activity, with the guard green. This is the remainder of finding 2, narrower than it was. | Count `'rows'` as covering a column only when every row about the person goes (an `allRows` flag on such entries, or `keeps`/`checked` required otherwise). For `erasedWhole: 'rows'` and `byPurpose`, require the column under `keeps` or `checked`. Keep `ownRule` as covering, since a scope trigger drops the rows and a purge has its period. | confirmed |

**Every line the fixes changed in 0373, against 0370 and 0372:**
- The restated `app.erase_privacy_subject()` and `app.privacy_export_records()` were extracted and diffed again. Every line of 0372 and 0370 is still there, apart from the reshaped lines already accepted at the first review (the staff `leave` line, assumption 6).
- The fixes add these lines:
  - the files `union` for unfiled uploads;
  - the four company checks;
  - the chat lock;
  - the scheme-split kept lines (full partitions, nothing dropped);
  - the `(v_customer_wide or cardinality(v_contacts) > 0)` guards on `signatures` and `identity_paper`;
  - `x.kind <> 'bank_proof'`.
- The only rows these leave out of a copy are the identity papers and signatures of a multi-person customer's lead, which finding 3 asked for. Bank proof was already out. No other row or column is dropped.
- DATABASE §4.1 and §7 and SECURITY §5 match the changed code, apart from §7's guard sentence under finding 9.

**Tests run, through `heavy.sh`, on the fresh slot database:**
- db `privacy-coverage.test.ts` with `privacy.test.ts` and `grants.test.ts`: 430 passed;
- domain `privacy-coverage.test.ts` with `privacy.test.ts`: 37 passed;
- contracts `src/privacy`: 11 passed.

**Not run:**
- The journey `e2e/privacy.spec.ts` was read, not run (no sign-in in this lane). Its erase-dialog picture changes with `eraseKeeps`, and the lead's prep remakes it.
- The whole `pnpm test:security`, typecheck, lint, `copy-lint`, `format:check`, build and `js-budget` were not rerun. The fixes report covers them.

**State of the slot database:** migrated and seeded.
- The probe columns were added and then dropped: `contacts.alt_phone`, `attendance_events.customer_phone`, `subsidy_applications.applicant_name`, `activities.caller_phone`, `visit_offers.contact_email`, `files.uploader_phone` and `webhook_inbox.sender_name`. Their dropped-column slots remain in the catalogue, which the guard and `information_schema` ignore.
- One probe customer, "Probe farm", was erased, with its two files marked deleted and `bytes_pending`.
- The suites' own rows remain.

The scratch test was removed. No file of the branch was changed apart from this section.

### 04-12-2026, the lead's check of finding 9's fix (`a5855fe5d`, `e4f05337e`)
Read `fateCovers()` as changed: an `erase: 'rows'` side covers a column only with `allRows` (one entry, contacts' phones, whose SQL deletes every row); `erasedWhole` and `byPurpose` cover no column unless named; an own rule covers only its `empties` when it lists them. Stricter only, so a wrong `allRows` is the one way through, and it is set once. The reviewer's four probes and high 2's two are rolled-back cases the guard names. On a fresh database (54390): contracts `src/privacy` 13 passed; db `privacy-coverage.test.ts` with `privacy.test.ts` 37 passed. Finding 9 is fixed; DP1b is ready for integration.

## Integration

### Integration prep (ahead), 04-12-2026, prep lane (cloud VM, an agent of the lead session on a seat, worktree `/home/user/shakti-wt/dp1b-ahead`, branch `prep/dp1b-privacy-coverage`, Postgres 54331, app 3031; `integrate.sh` on 54340): blocked on js-budget
Ahead-prep on F5's prep head (the chain HP1 #376 and J11 #379 merged → AG2 #380 → RP1b #381 → F5 #382 → DP1b), from the slice's reviewed head `180dbcc31` (saved in `../dp1b-ahead-premerge.sha`), following slice-integration §5 and §10. Part 4 stopped at js-budget, so the journeys and the Linux baselines were not run.
- **Merged commits:**
  - `main` `a458689c1` (AG2 #380, on J11 #379, HP1 #376 and #378): merge commit `44522f82b`;
  - `origin/prep/f5-uploads-push` `bf0319b22` (F5's prep head, holding AG2, RP1b and F5): merge commit `905373757`. This commit also holds the register's new entries below, which the guard demanded once F5's head was in.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge: the lockfile unchanged. `.env` gained `.env.example`'s three empty `FCM_*` lines (F5).
- **Migrations:** DP1b's one migration moves from `0373_dp1b_privacy_coverage` to **`0386_dp1b_privacy_coverage`**: `renumber-migrations.mjs origin/main 180dbcc31` moved it to 0384 (after AG2's 0383), then `renumber-migrations.mjs origin/prep/f5-uploads-push 44522f82b` moved it to 0386 (after F5's `0385_f5_uploads_push_rls`), journal time `1796377812981`, after F5's `1796373464899`. The second run takes the first merge's sha: the script moves the journal entries of its second argument that the base lacks, and deletes their files by those tags, so with `44522f82b` it moved only `0384_dp1b_privacy_coverage` and deleted that file. With the premerge sha the tag would have been `0373_dp1b_privacy_coverage`, and the first run's 0384 file would have stayed on disk. The SQL is the same either way, since the script copies it verbatim. No stale file is left: 387 SQL files, 387 journal entries, 387 snapshots. `pnpm db:generate`: "No schema changes, nothing to migrate" after each merge; `pnpm db:docs` after each and after the last edit of `05-database.md`. The edits to the migration came after the last renumbering. `05-database.md`'s six rows citing 0373 for DP1b now cite 0386.
- **How the conflicts were settled:** after `main`, the three generated `docs/data` files (`main`'s, then `db:docs`), the migration meta (renumbering), and `05-database.md`'s `files` row. That row keeps DP1b's `discom_pack_pdf` and HP1's `role_guide`. J11's `handover_kit_pdf` is missing from it on `main` as well, and is not added here. After F5: only the `docs/data` files and the migration meta. `en.json` and `copy-lint.config.json` merged without a conflict hunk both times, so `merge-json.py` and `merge-copylint.py` were not needed.
- **Redefinitions, each diffed against the tip (F5's prep head):**
  - `app.erase_privacy_subject()`: DP1's 0372 holds the latest body. `app.privacy_export_records()`: DP1's 0370 holds the latest body. No migration from 0373 to 0385 (HP1, J11, AG2, F5; RP1b has none) redefines either, and 0366 to 0372 are byte-identical to the slice's base (`git diff 180dbcc31 HEAD` is empty for them). DP1b's restatements, diffed by its builder against those bodies, stand.
  - `app.erase_privacy_projects()`, `_logistics()`, `_finance()` and `_people()`: new in DP1b, with no other definition anywhere.
  - `files_purpose_check` (HP1's 0375, J11's 0377), `app.file_purpose_grant()` (HP1's 0376, J11's 0378), `app.platform_only_permissions()`, the notice type checks: DP1b redefines none of them. The guard reads `files_purpose_check` as it stands.
  - `app.audit_blank()`, `app.require_privacy_export_build()`, `app.has_perm()`: called, not redefined. J11's handover commands audit only ids (`auditFields: []`; the kit's file id), so the audit blanking list needs no new aggregate type.
- **The coverage taken in** (the guard named `cmc_register`, `help_feedback`, `project_handovers`, `project_sla_alerts`, `role_guide` and `handover_kit_pdf`; each now has an entry as point 5's table proposed, with a fixture row, the helper's count and the copy's columns):
  - J11's `project_handovers` and `cmc_register`: customer side kept, under a new kept record `handover`, for `handover_proof` (catalogue: "The handover of the work and its maintenance contract"). `app.erase_privacy_projects()` counts both tables' rows of the subject's projects on one line. They are copied into a new customer part, `handover` ("Handover and maintenance.csv"): the handover's day, the warranty basis and the kit's ready day, never the PDF, and each maintenance term's start, end, years and state.
  - J11's `handover_kit_pdf` purpose: kept with the handover (`handover_proof`), left out of the copy, never the PDF. J11's `serials.warranty_starts_on` is a date on an already kept serial with no person's data, so `serials`' entry is unchanged.
  - HP1's `help_feedback`: staff side kept with the staff record (`staffRecord`). `body` is named under `keeps`. A staff member's copy gains a new `feedback` part ("Feedback on help pages.csv": the page, their words through `redactText()`, the day), and only their own rows are listed, by `author_id`.
  - HP1's `role_guide` purpose: holds no person's data (a role's guide).
  - AG2's `project_sla_alerts`: no side. It holds a step's lateness alert to staff (ids, days late, a dismissal code), with `project_id` named under `checked`.
  - F5's `mobile_devices.push_token`: named under `keeps`, cleared at sign-out by F5's `clear_push_token` trigger. The staff side stays the staff record.
  - RP1b adds no table, purpose or column.
  - Where: `coverage.ts`, `privacy/index.ts` (`handover` in the parts and kept records, `feedback` in the parts), `contract-values.ts`, `export.ts` (`PRIVACY_EXPORT_COLUMNS`), `en.json` (`privacyExport.files.*`, `privacyExport.headers.handover.*` and `.feedback.*`, `privacy.kept.handover`, `privacy.parts.handover` and `.feedback`), `privacy-subjects.ts` (a handover with its kit file, a maintenance term, and each employee's feedback), and in 0386 the projects helper's kept line and the copy's two parts. The test fix `d0ee5f843` adds `feedback` to DP1's `privacy.test.ts` list of a staff copy's parts.
  - Checked on the slot database before the parts: `privacy-coverage.test.ts` 8 passed (db), `privacy-coverage.test.ts` 8 passed (domain), `privacy.test.ts` 29 passed. To get there, 0386 was re-applied (all of it `create or replace` and grants) and its recorded hash updated. The parts below ran on fresh databases.
- **Keys used twice:** none. Checked: `en.json` and `copy-lint.config.json` (no key twice in any object), the event workers' `registry.ts` and the event catalogue test's lists, the journey users' keys. DP1b's journey numbers its project and order from a UUID's last eight hex digits, so it cannot clash with the fixed journey numbers. DP1b adds no menu item, so HP1's help test needs no file.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `905373757`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. No Prettier finding.
- **Part 2** (`unit`), on `905373757`: `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, 0 cached:
  - contracts 369 (30 files); db 207 (16); domain 3967 (158); web 1551 passed, 1 skipped (212);
  - ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 148 (24 suites).
- **Part 3** (`security dbverify`), five runs:
  - On `905373757`: db `privacy.test.ts` "answers a staff member's record and leave" failed: `expected [ 'attendance', 'employee', …(4) ] to deeply equal [ 'attendance', 'employee', …(3) ]`. The new `feedback` part was missing from the test's list; the merge caused it, and `d0ee5f843` fixes it.
  - On `d0ee5f843`, three runs: each failed only `fail-closed.test.ts` "pin_codes returns zero rows when the context has an empty entity scope" (`expected 0 to be greater than 0`), the known flake. The suite holds pin codes only while a file using the CRM fixture is running. Once the file failed, vitest's results cache (`packages/db/node_modules/.vite/vitest/…/results.json`, `failed: true`) ran it first in every later run, before any pin code existed. Deleting that local cache, and changing no test, ended it.
  - The fifth run, on `d0ee5f843`: `=== INTEGRATION PARTIAL (security dbverify)`. db 3097 passed (100 files); domain 2453 passed (163 files); web 643 passed, 2 skipped (60 files). `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`), on `d0ee5f843`: `=== INTEGRATION FAILED`. `jsbudget rc=1`; audit, build and gitleaks rc=0. Audit: 5 moderate, already reviewed and ignored. Build: `2 successful`, 0 cached. Gitleaks: 83 commits, no leaks.
- **Blocked, js-budget** (the lead raises budgets; `js-budget.json` not edited):
  ```
  - /admin/integrations loads 252.1 kB of JavaScript (gzip), over its budget of 252 kB
  - /admin/users loads 246.1 kB of JavaScript (gzip), over its budget of 246 kB
  - /projects/cmc loads 219.0 kB of JavaScript (gzip), over its budget of 219 kB
  ```

  | Page | Chunks | Raw kB | Gzip kB | Budget kB | On F5's prep head (gzip) |
  |---|---|---|---|---|---|
  | `/admin/integrations` | 20 | 814.9 | 252.1 | 252 | 251.9 |
  | `/admin/users` | 20 | 787.0 | 246.1 | 246 | 246.0 |
  | `/projects/cmc` | 19 | 702.8 | 219.0 | 219 | 218.9 |

  - Within budget but close: `/projects/[entityId]/[projectId]` 237.7 of 238, `/admin/privacy/[id]` 217.3 of 218, `/settings/notifications` 198.4 of 199, `/home` 195.5 of 196, `/projects/subsidy` and `/reports` 194.9 of 195, `/admin/privacy` 249.5 of 252.
  - The rise of 0.1 to 0.2 kB on pages DP1b never touched comes from DP1b's growth of the shared privacy values (`contract-values.ts`, with this prep's `handover` and `feedback`) on top of the chain's pages, which were already at their budgets.
  - The journeys and the Linux baselines for desktop-light, desktop-dark and phone wait for the budgets. Nothing in `apps/web/e2e` changed in this prep.
- **Commits** (all pushed to `prep/dp1b-privacy-coverage`): `44522f82b` and `905373757` (the two merges, the second with the register's new entries), `d0ee5f843` (DP1's test list).
- **Final tree** before this entry (`d0ee5f843`): `04b03a5037fe199fffcbab1748624670eb898782`.

### Integration prep (ahead) continued, 05-12-2026 (IST), the budgets raised (a prep lane in the cloud VM, an agent of the lead session on a seat, same worktree `/home/user/shakti-wt/dp1b-ahead`, Postgres 54331, app 3031; `integrate.sh` on 54340): ahead-prepped
Nothing was merged again. The merges stand as in the entry above: `main` `a458689c1` by **`44522f82b`**, then F5's prep head `origin/prep/f5-uploads-push` `bf0319b22` by **`905373757`**. DP1b's migration is **`0386_dp1b_privacy_coverage`**. The redefinitions checked are those of the entry above, and none clashed:
- `app.erase_privacy_subject()` (0372) and `app.privacy_export_records()` (0370) are redefined by no migration from 0373 to 0385, so DP1b's restated bodies stand.
- The four helper definers are new.
- DP1b redefines none of `files_purpose_check`, `app.file_purpose_grant()`, `app.platform_only_permissions()` or the notice type checks.
- The register gained J11's, HP1's, AG2's and F5's entries as listed above.

`main` has since moved to `9b5416f72` (F5 #382 merged). This branch holds F5's prep head, not that merge; the lead takes `main` in at the integration.
- **The budgets:** the lead's `3664470b4` raised `/admin/integrations` to 253, `/admin/users` to 247 and `/projects/cmc` to 220.
- **Part 4 again** (`audit build jsbudget gitleaks`), on `3664470b4`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, each step rc=0.
  - Audit: 5 moderate, already reviewed and ignored.
  - Build: `2 successful`, 0 cached.
  - js-budget: "Every page is within its budget (121 pages)": `/admin/integrations` 252.1 of 253, `/admin/users` 246.1 of 247, `/projects/cmc` 219.0 of 220.
  - Gitleaks: 26 commits, no leaks. The scan reads `origin/main..` from the main checkout, where `main` now holds F5 #382.
- **Journeys and Linux baselines:** each project on a fresh database (`fresh-db.sh shakti-pg-dp1b-ahead 54331`). The update run was `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`; then came another fresh database and the same run without updating. Every run was after 18:30 UTC, within one IST day.

  | Project | Update run | Verify run | Pictures written |
  |---|---|---|---|
  | desktop-light | 384 passed, 2 skipped | 384 passed, 2 skipped, nothing changed | 2 |
  | desktop-dark | 365 passed, 21 skipped | 365 passed, 21 skipped, nothing changed | 2 |
  | phone | 366 passed, 20 skipped | 366 passed, 20 skipped, nothing changed | 2 |

  - No journey failed. `targets.spec.ts`'s `home-executive` passed in every run.
  - **Pictures, each opened and compared with its old one.** Both are DP1b's own sentences; no other picture changed:
    - `privacy.spec.ts/privacy-erase-dialog` (all three projects): the dialog is 40 px taller on desktop.
      - `privacy.dialogs.eraseRemoves` now ends "…erased in every company, with the papers they sent that were never filed and the visit times they did not choose."
      - `eraseKeeps` now reads "Records we need to keep stay, such as orders that were dispatched or invoiced, payments, subsidy applications, site photos, handover signatures and the record of consent…".
    - `privacy.spec.ts/privacy-notice` (all three projects): `privacyNotice.sections.collect.body` gains "…photos of your site and of the work, with where and when each was taken; and your signature when the work is handed over. For our staff, we also keep each attendance check-in with the place it was made." The page is 40 px taller on desktop and 88 px on phone, and only that paragraph differs.
  - The project DP1b's journey adds (a residential rooftop project of the erasure customer) shows in no other picture. The menu is unchanged, since DP1b adds no item.
- **Commits** (all pushed to `prep/dp1b-privacy-coverage`):
  - `50bc9632e` and `1ca0aa367`: desktop-light's and desktop-dark's pictures;
  - `c4c18ea72` ("test(e2e): dp1b-privacy-coverage's Linux baselines"): phone's pictures.
- **Final tree** before this entry (`c4c18ea72`): `d675253f6f1d8f4b2052e47e88079242fa884061`.
