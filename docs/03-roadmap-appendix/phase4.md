# Backend and product design: Phase 4 (Projects and field)

Date: 27-11-2026.

**Status:** approved by the owner on 27-11-2026, with every question of §2 decided as the recommended option.

**How it is built:** slice by slice, in the order of §3. Each slice records what it built here in the same pull request, as the earlier designs do. Progress is in [STATUS](../10-status.md).

**Governing documents:**
- BLUEPRINT §5, §6.3, §7.2, §7.5, §8.5, §8.6, §8.7, §8.11, §9.3, §12 and §16;
- ROADMAP §6;
- PRD PRJ-01 to PRJ-07, WA-01 to WA-03 and FLD-01 to FLD-03;
- DATABASE §6.6, and the planned rows `mobile_devices`, `customer_loans`, `identity_documents`, `expense_claims`, `expense_lines` and `attendance_events`;
- API §1, §3.1, §3.2 and §3.2a, and the contracts in `packages/contracts/src/api/` (`sync.ts`, `mobile-auth.ts`, `attendance.ts`, `expenses.ts`);
- ARCHITECTURE §10;
- SECURITY §2, §3.2, §3.3, §5 and §11;
- ADR 0012;
- the machines `project-standard`, `project-surya-ghar`, `subsidy-gate`, `customer-loan`, `document-filing`, `expense-claim` and `dispatch` in `docs/state-machines/`;
- the workshop items PROJ-1 to PROJ-4 and HR-1;
- [the Phase 3 design](phase3.md).

**Contents:** [1. Scope](#1-scope) · [2. Decisions for the owner](#2-decisions-for-the-owner) · [3. Slices](#3-slices) · [4. New permissions](#4-new-permissions) · [5. The project model](#5-the-project-model) · [6. Wave 1](#6-wave-1) · [7. Wave 2](#7-wave-2) · [8. Wave 3](#8-wave-3) · [9. Wave 4](#9-wave-4) · [10. Workshop defaults](#10-workshop-defaults) · [11. Final-phase verification](#11-final-phase-verification) · [12. Questions for the client](#12-questions-for-the-client-final-phase) · [13. Tests per slice](#13-tests-per-slice) · [14. Gaps and conflicts in the governing documents](#14-gaps-and-conflicts-in-the-governing-documents)

## 1. Scope
**What earlier phases left for this phase:**
- Seven machines are specified and none is in use: `project-standard`, `project-surya-ghar`, `subsidy-gate`, `customer-loan`, `document-filing`, `expense-claim`, and the dispatch machine's loan and DCR guards.
- The permissions `projects.*`, `documents.*` and `finance.expense.*` are in the catalogue and the seed. `agent:orchestrator` and `agent:concierge` already declare their Phase 4 grants.
- The mobile and sync contracts are written (`sync.ts` names thirteen collections and four conflict reasons). No route exists.
- The WhatsApp milestones `visit_booked`, `visit_reminder`, `installed` and `handover_kit` are in the list with no values. Their subjects are only `quote` and `sales_order`.
- The file purposes `job_photo`, `survey_photo`, `qc_photo`, `receipt`, `signature`, `selfie` and `customer_document` exist with no reader and no writer. OCR masking covers only `knowledge` and `whatsapp_media`.
- `customer_sites` holds the place: village, PIN, state, latitude and longitude. `sales_orders` has a site and no segment. The segment lives on the opportunity's pipeline.
- Phase 3 builds dispatch with the loan and DCR guards passing while no project or loan is linked (phase3 §8.1), and the surplus pool with `project_id` null.

**In Phase 4:**
- **The standard install flow:** a versioned milestone checklist per company and segment that an Executive edits without code. A project is drafted from a confirmed order that needs installation.
- **The PM Surya Ghar flow:** its gates as machines; the sanctioned-load lock; DCR/ALMM serial validation before dispatch; rejection and resubmission.
- **The document vault for customers:**
  - requirement templates and completeness gates;
  - customer documents uploaded on the web, by the app and on WhatsApp;
  - every document masked before storage and before any model call, with only the last four digits of an identity number kept;
  - classification by Claude vision with a person below the threshold;
  - DISCOM packs generated from the project's records.
- **Customer loans** and their gates on dispatch and, in Phase 5, on payment milestones.
- **The field scheduling board:** a day and week calendar by engineer or crew; drag and drop with conflict detection (double booking, unavailability, travel time); the unassigned queue; a map; site-visit booking by the Concierge, confirmed by a person; the customer's confirmation and reminder on WhatsApp.
- **QC checklists and sign-off.** Labour and contractor charges as cost lines behind `finance.cost.read`.
- **Handover:** the handover kit on WhatsApp, warranty per installed serial, and the CMC register with its yearly reminder and status report.
- **The Android field app** (`apps/field`):
  - mobile sign-in with device-bound tokens;
  - offline sync with server-authoritative transitions, field-level survey merge, idempotent stock and expense commands, and a conflict review screen;
  - today's schedule, jobs, surveys, checklists, geo- and time-stamped photos, signatures, material arrival and leftovers, QC, attendance and expense capture;
  - background uploads, push, navigation and the minimum-version gate.
- **The STATUS reply on WhatsApp** gains projects (`app.status_summary()`).

**In later phases:**
- Payment milestones with loan gates, expense approval and reimbursement, the approval of attendance regularisation, leave and job costing are Phase 5. Phase 4 writes the records they read.
- The Project Orchestrator's own suggestions (slots, document chasing, SLA alerts) as an agent are Phase 6. Phase 4 builds the deterministic slot finder and the requests it will call.

**In the final phase** (the owner's decision of 13-11-2026), every step that needs the client's people or live accounts:
- the requirement lists per step (PROJ-1) and the steps themselves (PROJ-2);
- the classification threshold after a trial (PROJ-3);
- the travel times and offline days (PROJ-4);
- each DISCOM's own pack formats;
- real document photos for the masking check;
- the Google Play and Expo accounts, EAS builds and the staged rollout;
- the Firebase project for push;
- the production map tiles;
- the pilot with 2–3 engineers on live jobs for two weeks (the exit gate).

Each slice is built and tested now on seeded data. Its live step is a row of §11.

## 2. Decisions for the owner
The owner decided all twelve on 27-11-2026, each the recommended option (a), and approved the package list of question 12.

1. **When a project is made** (J1). **Decided: (a).**
   - (a) *Recommended:* a project is drafted on the confirmation of an order whose opportunity's pipeline segment needs installation (`farmer_pumps`, `residential_rooftop` or `commercial_epc`, never `dealer_wholesale`) and which names a site. The segment and the scheme are snapshotted onto the project. A Project Manager or General Manager can also create one by hand for any confirmed order.
   - (b) By hand only.
2. **Changing the steps** (J1). **Decided: (a).**
   - (a) *Recommended:* templates are per company and segment, edited by an Executive, and versioned. A project copies the version current at its creation and keeps it (the machine's `copy_checklist`).
   - (b) Edits apply to running projects.
3. **Government portals and the DISCOM** (J4). **Decided: (a).**
   - (a) *Recommended:* portal and DISCOM steps are recorded by hand: application numbers, statuses, dates and the documents received. There is no portal API and no scraping.
4. **DISCOM packs** (J10). **Decided: (a).**
   - (a) *Recommended:* generic SLD, earthing and structural-declaration templates, filled from the project's records with no field typed again (PRJ-03), until the client sends each DISCOM's format.
   - (b) Wait for the formats.
5. **DCR and ALMM** (J8). **Decided: (a).**
   - (a) *Recommended:* the item's DCR flag and ALMM reference (C5) say a model qualifies. The serial carries its DCR certificate number, typed or scanned at receipt. A subsidy project's material is refused at dispatch and at `material.delivered` for a serial missing either.
   - (b) Per item only.
6. **Travel time and the map** (J5). **Decided: (a).**
   - (a) *Recommended:* travel time is the straight-line distance between sites × a road factor ÷ an average speed, plus a buffer (named defaults, PROJ-4), with no routing service. The map is MapLibre behind a flag, with a key-based tile vendor on dev and staging only. The production tile account is chosen by the owner in the final phase. Sites without coordinates show in the list by village.
   - (b) No map in Phase 4.
7. **The field app** (F1 to F5). **Decided: (a).**
   - (a) *Recommended:* ADR 0012 accepted as written: an Expo development build, WatermelonDB on expo-sqlite and 5 days offline. Field engineers sign in once on a device with their email and password (and the authenticator where their role needs it). The device holds a rotating, device-bound refresh token in the Android Keystore. The app opens with a 4-digit PIN or the phone's biometric. A device is revoked from the web.
8. **Attendance and expenses in the app** (F4). **Decided: (a).**
   - (a) *Recommended:* captured in Phase 4 on the tables DATABASE plans: `attendance_events`, `expense_claims` and `expense_lines`, through the `expense-claim` machine's `create` and `submit`. Approval, regularisation and the export are Phase 5.
   - (b) Both wait for Phase 5.
9. **The classification threshold** (J7). **Decided: (a).**
   - (a) *Recommended:* 0.85 as a named default (PROJ-3). Below it, or on a customer mismatch, the file waits for a person. For the first two weeks of live use every file waits (the workshop's trial), behind one setting.
10. **Labour and contractors** (J6). **Decided: (a).**
    - (a) *Recommended:* contractors are a `kind` of vendor (U1's master). Labour and contractor charges are cost lines on the project behind `finance.cost.read`, written by holders of `projects.write` with that grant.
11. **CMC** (J11). **Decided: (a).**
    - (a) *Recommended:* a CMC record is created at the handover of a PM Surya Ghar project, for 5 years by default, with a reminder to the General Manager each year and a status report.
12. **New packages** (F1, J5). **Decided: (a).**
    - (a) *Recommended:* the owner approves this list, each pinned to an exact version at least two weeks old, installed by the lead in the slice that first needs it:
      - `expo`, `react-native`, `expo-router`, `expo-sqlite`, `expo-secure-store`, `expo-local-authentication`, `expo-camera`, `expo-location`, `expo-image-manipulator`, `expo-notifications`;
      - `@nozbe/watermelondb`, `nativewind`;
      - `jest-expo`, `@testing-library/react-native`;
      - `@dnd-kit/core`, `maplibre-gl`.

      Any other package asks first.

**Unavailability before leave exists** (J5) is decided by the lead, as engineering: Phase 5 builds leave. Phase 4 adds `unavailability` (person, from, to, kind `leave`, `training` or `other`, recorded by holders of `projects.schedule.write`), which the board's conflict check reads. Phase 5's approved leave writes into it, for the people who go on visits.

## 3. Slices
Each slice is vertical, as in Phases 1 to 3: contract → schema, row security and grants → command → worker, route or server action → screen or app screen → end-to-end test, with its documents. A wave is a dependency tier.

**Sync collections:** each slice adds its own to F2's engine, one entry each, and owns its collection's DTO and conflict rule. Tiers follow [models-and-usage §2](../runbooks/models-and-usage.md#2-slice-tiers).

| Wave | Slice | Needs | Tier | Requirements |
|---|---|---|---|---|
| 1 | J1 Projects and the standard flow | Phase 3's merge of H2 | A | PRJ-01, WA-03 (projects in STATUS) |
| 1 | J2 Customer loans | — | A | CRM-08, BLUEPRINT §8.5 (loan gates) |
| 1 | J3 Customer documents and requirements | — | A | PRJ-03 (completeness), SECURITY §5, §11 items 7–8 |
| 1 | F1 Field app foundation and mobile sign-in | — | A | FLD-03 (version gate), API §3.1, SECURITY §2 |
| 2 | J4 PM Surya Ghar and subsidy gates | J1, J3 | A | PRJ-02 |
| 2 | J5 Scheduling board | J1 | B | PRJ-04 (board, conflicts, queue, map) |
| 2 | J6 QC and labour cost lines | J1 | A | PRJ-05, the QC step of PRJ-02 |
| 2 | F2 Sync engine and conflict review | F1, J1 | A | FLD-02 |
| 2 | J7 Document collection on WhatsApp | J3 | A | WA-02, AI-05 |
| 3 | J8 DCR/ALMM and loan gates on dispatch | J2, J4, D2 | A | PRJ-02 (DCR), BLUEPRINT §8.5 |
| 3 | J9 Visit booking and the customer's messages | J5 | A | PRJ-04 (booking, confirmation, reminder), WA-01 |
| 3 | J10 DISCOM packs | J4 | B | PRJ-03 (packs) |
| 3 | F3 Field jobs in the app | F2, J5, J6, D2 | B | FLD-01, Phase 3 question 7 (arrival) |
| 3 | F4 Attendance and expense capture | F2 | B | FLD-01, API §3.2 (check-in, expenses) |
| 4 | J11 Handover, warranty and the CMC register | J1, J4, D2 | B | PRJ-06, PRJ-07, WA-01 |
| 4 | F5 Uploads, push, navigation and the version gate | F3 | B | FLD-03 |
| 4 | G4 Phase 4 exit pack | all | A | the exit gate's engineering items |

**Shared registration points**, edited by several slices of a wave, one line each, as in Phase 3:
- the event catalogue and worker registry;
- the permission catalogue and seed;
- `MACHINES_IN_USE`;
- the sync collections registry (F2);
- `en.json` and `nav.ts`;
- `turbo.json` and `.env.example`;
- the testing lists and the retention list;
- `WORKSHOP_DEFAULTS`;
- the print registry;
- the file purposes' readers and writers;
- the WhatsApp milestone values.

Migrations are numbered at merge, in merge order.

**Files each slice owns, where two could meet:**
- **Wave 1:** J1 owns `projects`, `project_flow_templates`, `project_milestones`, `/projects` and the project page's frame (tabs added by later slices, one line each). J3 owns `documents`, `document_requirements`, `identity_documents` and the Documents tab. F1 owns `apps/field` (the scaffold, navigation, theme from `packages/tokens`), `/api/v1/auth/mobile/*`, `mobile_devices`, `feature_flags` and `GET /me`.
- **Wave 2:** J5 owns `crews`, `crew_members`, `schedule_slots`, `unavailability` and `/projects/schedule`. F2 owns `/api/v1/sync/*`, the app's database and sync loop, and the conflict screen. J6 owns `checklists`, `qc_inspections` and `project_cost_lines`.
- **Wave 3:** F3 owns the app's job screens and `inventory.dispatch.arrive`. F4 owns `attendance_events`, `attendance_sites`, `expense_claims`, `expense_lines`, and the app's attendance and expense screens. J9 owns the Concierge's booking tool.

## 4. New permissions
Each permission gets a row in SECURITY §3.2, its seed and its oracle case, in the slice that first uses it. The keys `projects.read`, `.write`, `.gate.approve`, `.qc.signoff`, `.schedule.write`, `documents.read`, `.write`, `.sensitive.read`, `finance.expense.submit` and `finance.cost.read` are already in the catalogue and the seed, and Phase 4's slices are their first users. A dash means no grant.

| Permission | Executive | GM | Inventory | Project Mgr | Field | Accounts | Agents | Slice |
|---|---|---|---|---|---|---|---|---|
| `inventory.dispatch.arrive` (record arrival and leftovers at a site of the engineer's own job) | all | entity | entity | entity | own | – | – | F3 |
| `field.device.revoke` (revoke a person's phone) | all | entity | – | entity | – | – | – | F1 |

A Field Engineer's `own` scope means the projects and schedule slots they are assigned to, through `project_assignments` (J1). This answers H1's open note: an engineer reads the stock of their own job's dispatch, never a hub's.

**Platform-only grants** (`PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX`, SECURITY §3.3; ADR 0020):

| Grant | What it is for | Slice |
|---|---|---|
| `projects.draft` | Draft a project from a confirmed order | J1 |
| `documents.classify` | File a WhatsApp document against a requirement, or queue it for a person | J7 |
| `projects.reminders.process` | Send the visit reminder the day before, the yearly CMC reminder, and the document-chasing nudges | J9, J11 |

**Agents:**
- `agent:concierge` gains no grant. It books a visit only through J9's narrow tool, which offers slots from J5's finder and makes a *proposed* booking a person confirms (PRJ-04).
- `agent:orchestrator`'s declared grants are used only in Phase 6.
- No agent principal holds `documents.sensitive.read` or `finance.cost.read`.
- The agent refusal sweep covers every Phase 4 command.

## 5. The project model
- **`projects`:** `entity_id`, `project_no` (series kind `project`, code `PRJ`), `sales_order_id`, `account_id`, `site_id`, `segment`, `scheme` (`none`, `pm_surya_ghar`, `pm_kusum`; from the sizing), `flow` (`standard` or `surya_ghar`), `template_version_id`, `state`, `owner_id` (the Project Manager), `sanctioned_load_kw` (locked at feasibility), `hold_reason`, `cancel_reason`, `handed_over_at`.
- **`project_assignments`:** the engineers and crews on a project, for `own` scope.
- **`project_milestones`:** one row per step of the copied template: `position`, `key`, `title`, `state` (`open`, `done`, `skipped` with a reason), `done_at`, `done_by`, and `requires` (document requirement keys).
- **Subsidy projects:** `subsidy_applications` (one per project: portal and DISCOM numbers and dates) and `subsidy_gates` (one per gate, machine `subsidy-gate`) carry the gate sequence of BLUEPRINT §8.5.
- **Documents:**
  - `document_requirements` holds the requirement templates per flow and step: key, label, mandatory, accepted kinds.
  - `documents` is a customer's or project's filed document: file, requirement, kind, classifier confidence, filed by a person or the classifier, sensitivity.
  - `identity_documents` keeps only the last four digits and the masked file.

  A step or gate closes only when its mandatory requirements are filed (the guard `documents_missing`, naming what is missing).
- **Costs:** labour and contractor charges, as `project_cost_lines`, are restricted. Material cost comes from the ledger's issues to the project's dispatches. Both feed Phase 5's job costing; neither is shown without `finance.cost.read`.
- **Retention:** projects, documents and attendance join the retention list (migration 0142's note) with the periods DATABASE §7 gives, or a named default pending the CA.

## 6. Wave 1

### 6.1 J1 Projects and the standard flow
- **Tables:** `projects`, `project_assignments`, `project_flow_templates` (company, segment, version, steps as JSON validated by a contract, `published_at`, `published_by`) and `project_milestones`. The machine `project-standard` is brought into use: `create`, `milestone.complete`, `hold`, `resume`, `complete` and `cancel`, each a command.
- **Drafting:** on `sales.order.confirmed`, the platform-only `projects.draft` drafts the project (question 1). The order page shows its project. Creating by hand is open to holders of `projects.write` at entity scope.
- **Template editor:** Settings › Project steps, for an Executive. A new version is published, and running projects keep theirs (question 2).
- **Screens:**
  - `/projects`: by state, owner, segment and stage, with a keyset list;
  - the project page: the header, Milestones, and the Documents, Schedule, QC, Costs and Loan tabs that later slices add;
  - Account 360's Projects section.
- **STATUS:** `app.status_summary()` includes the customer's own projects and their current step (WA-03).
- **Acceptance:** PRJ-01's criteria; a drafted project copies the current template; an engineer reads only their own projects on every route.
- **Built (J1):** the four tables with the `project` series (`PRJ`); row security with the `own` predicate `app.project_is_mine()` (an engineer's or Lead Converter's projects, owned or assigned), and the customer and village of a readable project through `app.project_customers()`; projects made only by `app.create_project()`, for the platform's drafting on `sales.order.confirmed` (platform-only `projects.draft`, once per order) or a Project Manager's project by hand from the order page; the `project_standard` machine in use through `projects.project.create`, `.draft`, `projects.milestone.complete`, `.hold`, `.resume`, `.complete`, `.cancel`, plus `projects.project.assign` and `projects.template.publish`; the guard `documents_missing` on a stub `app.project_missing_documents()` until J3; `/projects` (an own-scope list led by the caller's own projects, so the `own` predicate runs for those rows only), the project page with its tab frame (`PROJECT_TABS`, Steps built), Settings › Project steps, Account 360's Projects and the order page's link; STATUS on WhatsApp lists the customer's projects not cancelled, nor of a cancelled order, with their next step; on `sales.order.cancelled` the platform cancels the order's project while none of its steps is done, else keeps it and tells its Project Manager (`project_order_cancelled`); guards on the project and step rows hold the commands' line for an `own` writer. A PM Surya Ghar project is drafted with no steps until J4; the default steps and the 8-year retention are named defaults (PROJ-2, the CA).

### 6.2 J2 Customer loans
- **Table `customer_loans`:** `entity_id`, `account_id`, `sales_order_id`, `lender` (a name from a list per company in Settings, else free text), `amount`, `state` (machine `customer-loan`: `applied`, `sanctioned`, `disbursed`, `rejected`), `sanctioned_at`, `disbursed_at`, `reference` and `gates_json`. `gates_json` lists what waits for which state: `dispatch` (default: disbursed) and, in Phase 5, payment milestones.
- **Commands:** `crm.loan.create`, `.sanction`, `.disburse` and `.reject`, with `crm.account.write`. Each is audited and raises its event.
- **Screens:** the Loan tab on the order and project pages, and Account 360's loans.
- **Acceptance:** CRM-08's loan state on the order. A loan-gated order answers its gate as pending until disbursal, read by J8's dispatch guard.

**Built (J2):**
- Tables `customer_loans` and `lenders` (DATABASE §6.2) with row security forced: a loan read with the customer's relationship in its company and written with `crm.account.write` over it, applied for, sanctioned and paid out only on an order the person reads that is not cancelled (`loan_order_cancelled`; a turn-down and a waiver still close a loan there); one active loan per order (`customer_loans_active_unique`); the loan keeps its order's company and customer by a composite key and follows the order through a customer merge (`ON UPDATE CASCADE`); column grants and `app.guard_customer_loan()` hold the machine's moves. Lenders are read by every principal of the company and kept by the Executive.
- The machine `customer-loan` in use: `crm.loan.create`, `.sanction` (the amount above zero, `loan_amount_missing`), `.disburse` (the sanctioned amount recorded) and `.reject` (with the lender's reason), people only, audited; `crm.loan.gates.waive` (`crm.account.write` at company scope, with a reason, audited, once): the order no longer waits on its newest turned-down loan; `crm.lender.create` and `.update`. Events `crm.loan.created`, `.sanctioned`, `.disbursed`, `.rejected` and `crm.loan.gates_released` (`release_gates`, and a waiver: the dispatch `app.order_loan_gate()` answered pending before and not after; the order and the loan's new state), ids and the state only.
- `app.order_loan_gate(order_id)`: from the order's active loan, else its newest turned-down one, `{ loanId, loanState, dispatch, waived, reason }`, the dispatch `none`, `pending` or `met`; a turned-down loan keeps the dispatch `pending` (reason `loan_rejected`) until a new loan replaces it or its gates are waived (lead's triage, 27-11-2026). The one answer J8's dispatch guard reads (`orderLoanGate()` in `packages/domain/src/queries/crm/loans.ts`); `gates_json` holds only `dispatch`, and a Phase 5 milestone keeps its own loan gate (`payment_milestones.loan_gate`) and compares it with `loanState` and `waived`. It answers the operations roles and exactly the readers `customer_loans_read` lets in.
- `notify_owner`: `crm.loan.rejected` brings the notify worker, which tells the owner of the order's lead, or of the customer where the order has none, with the notice `loan_rejected` (`app.notice_loan_owner()`).
- Screens: the Loan tab below the order page's lines (`components/loans/order-loan-panel.tsx`: the gate answer, the active loan, record, sanction, payout and turn-down, Stop waiting for a loan after a turn-down, the earlier loans); Account 360's Loans; Settings › Lenders (the Executive, per company). The project page's Loan tab is one line for J1's frame: `<OrderLoanPanel initial={…} />` with the project's order, read by `getOrderLoans()`. The journeys in `apps/web/e2e/loans.spec.ts`, with a General Manager of the journeys' company.
- Decisions the design left open, taken by the builder and accepted by the lead: the disbursal records no amount of its own; `sanctioned_at` and `disbursed_at` are the time of the command; the lender's reference is a code without spaces (kept whole, as a loan number may be twelve digits); the loan commands write no customer timeline row; who records loans in the client's team (the matrix gives Accounts no `crm.account.write`) is a question for the client (§12 question 6).

### 6.3 J3 Customer documents and requirements
- **Tables:** `document_requirements` (seeded with the defaults of §10 per flow and step), `documents` and `identity_documents`.
- **File purposes:** `customer_document` gets readers and writers (`documents.read` and `.write` per their scopes; `documents.sensitive.read` for a document marked sensitive, such as bank or identity papers). It joins `MASKED_PURPOSES`, so every customer document passes the OCR masking step before storage and before any model call. An identity number is replaced by its mask, with only its last four digits kept (SECURITY §5).
- **Commands:**
  - `documents.file` attaches a masked, clean file to a requirement of a project or a customer, and refuses a file of another customer (`file_customer_mismatch`);
  - `documents.unfile`;
  - `documents.requirement.set` (Executive) edits the templates: it adds a requirement, changes the rule of one or moves one, and like the publishing of steps and checklists it refuses a save from a page another person's change has made untrue, naming who changed what.
- **The completeness check:** `app.project_missing_documents(project, step)` is a definer that the milestone and gate guards read.
- **Screens:** the Documents tab (requirements with their state, upload, view masked) and Account 360's documents.
- **Acceptance:** PRJ-03's first criterion. SECURITY §11 items 7 and 8: a file is only ever filed against its own customer, and no identity number's digits survive in storage, logs or a model call, proved by tests over the masking path with generated documents.

**Built (J3):**
- Tables `document_requirements`, `documents` and `identity_documents` (DATABASE §6.2, §6.6) with row security forced: requirements read in the company and written only with `documents.write:all`; documents read and written with `documents.read` and `.write` per scope (`own`: the customer's owner in the company), a sensitive one only with `documents.sensitive.read`; an identity document's last four digits read only with that grant, while its document stays filed. `files.account_id` names the customer a customer document is uploaded for, and `documents.project_id` a project of the same company (composite key to `projects`).
- The `customer_document` purpose: uploaded with `documents.write` for a customer within that scope, masked before it is kept (it joins `MASKED_PURPOSES`; a PDF is masked page by page), with the last four digits of each hidden Aadhaar and bank account number kept on the file for its filing; read with its document, and by its uploader until it is filed; opened only through its document.
- Contracts in `packages/contracts/src/documents`; the commands `documents.document.file` (refuses `file_customer_mismatch`, a file not yet checked, refused, unscanned where hosted or unmasked, and a sensitive kind without `documents.sensitive.read`), `.unfile` (with a reason, once), `.view` (audits each opening of a sensitive document) and `documents.requirement.set` (an Executive; it adds or changes, as its `mode` says, and an Add of a requirement the step already has is refused with `document_requirement_taken`), all for people only; `files.upload.begin` is for people only too, a person's own recorded Teach session as the person.
- The completeness check `app.documents_missing(entity, account, project, flow, step)`; J1's `app.project_missing_documents(project, step)` reads the project's company, customer and flow and calls it, for a caller who reads the project, so a standard project's step waits for its mandatory papers.
- The 13 default requirements per company (`WORKSHOP_DEFAULTS.documents.requirements`, PROJ-1), seeded once, keys only.
- Screens: Account 360's Documents section (the requirements of a flow's steps, filed or missing, Upload, Open the masked copy and Unfile), which a project's Papers tab shows by step; Settings › Papers to collect (an Executive); the journeys in `apps/web/e2e/documents.spec.ts`.
- Decisions the design left open, taken by the builder: the commands are named `documents.document.*`, as the registry asks; requirement keys, kinds, flows and steps are closed lists with their labels in the catalogue; `bank_proof` is a sensitive kind with no default requirement, and `pan` an identity kind nothing writes yet; filing a sensitive kind needs `documents.sensitive.read`; opening an ordinary document writes no audit row; no masking hint by kind at upload.

### 6.4 F1 Field app foundation and mobile sign-in
- **`apps/field`:**
  - an Expo app with a development build profile, expo-router and NativeWind themed from `packages/tokens` (light and dark), English copy in the app's own catalogue under the copy-lint rules, and Sentry for React Native behind the same scrubbing rules as the web;
  - workspace scripts for typecheck, lint and `jest-expo` tests, run in CI with the other workspaces (a checks change: the owner's `checks-ok`).
- **Mobile sign-in:**
  - `POST /api/v1/auth/mobile/token` (email, password, the authenticator code where the role needs it, and the device's id and name), `/refresh` and `/revoke`, per `mobile-auth.ts`.
  - `mobile_devices` holds the refresh token's hash, its family id and the push token.
  - Access tokens last 15 minutes and are ES256-signed. Refresh tokens rotate and last 30 days.
  - Reusing a refresh token revokes the family (`refresh_reused`).
  - Rate limits apply per token and per address through Redis.
- **`GET /api/v1/me`** answers the person, their roles, `minimumAppVersion` and the feature flags (`feature_flags`, editable with `admin.flags.write`). Every mobile route refuses an app below the minimum version (`app_update_required`).
- **Idempotency:** the Redis front for `Idempotency-Key` on mobile mutations, in front of `idempotency_keys` (STATUS follow-up "Mobile tokens and the Redis front").
- **Web:** Admin › People, a person's page with their phones and Sign out (`field.device.revoke`); and People › Phones, the same phones by name, each person on a page of their own, for whoever holds that permission, with nothing else of the person's page (fu-phone-empty).
- **App screens:** sign in, the PIN or biometric unlock, an empty Today, and Settings (sign out, the version).
- **Acceptance:** the version gate; refresh rotation and reuse; a revoked device is refused at its next call; no token in logs or Sentry.
- **Built (F1, branch `feat/f1-field-foundation`):**
  - `mobile_devices` (an identity table: `auth_service` writes, `app_user` and `app_reader` read the columns without a secret and sign a phone out) and `feature_flags` (`admin.flag.set`, a person has a flag on when any of their companies does); `field.device.revoke` (Executive all, GM and Project Manager entity); `WORKSHOP_DEFAULTS.field` (5 days offline, minimum version `1.0.0`, raised by `FIELD_MIN_APP_VERSION`).
  - `/api/v1/auth/mobile/token`, `/refresh`, `/revoke` and `/me` (`apps/web/src/auth/mobile-*.ts`): the website's Better Auth instance checks the password and code, without the bot check; ES256 access tokens from the field app's own key pair (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`); refresh tokens kept as their SHA-256, rotated on use, the next one derived from the last under a key taken from the private key, so a retry of a lost answer within 120 seconds gets the same pair (the lead's decision of 27-11-2026), and any other old token signs the phone out; the phone checked on every bearer call; the person resolved as a session is, cached under the person and the installation together; a person's phones signed out with their website sessions (a password change or reset, a role change, a suspension, an authenticator reset).
  - The Redis front of `idempotency_keys` (`executeCommand`'s `idempotencyFront`), for F2's mobile mutations.
  - `apps/field`: Expo 58 with expo-router and NativeWind themed from `@shakti/tokens` (CSS variables set from the tokens for the look chosen on the phone: as the phone is set, light or dark, each with higher contrast), the copy catalogue `apps/field/messages/en.json` under the copy lint, and the screens Sign in, Unlock (a 4-digit PIN, five tries, or the fingerprint, asked again after 5 minutes in the background), Today (empty), Settings (sign out, the version) and the update gate; tokens in expo-secure-store only, the PIN as a salted SHA-256, the installation id from expo-crypto; the access token replaced a minute before it ends; a sign-in names the phone's model and Android version; Sentry for React Native, started by a build that names `EXPO_PUBLIC_SENTRY_DSN`, behind the web's scrubbing rules; jest-expo tests. CI's *Field app native build* makes the debug APK.
  - Admin › People, a person's phones with Sign out (Executives, who alone open it), and People › Phones for the General Managers and Project Managers of the person's companies too; the journey `field-phones.spec.ts`.
  - A phone reported lost is signed out and emptied (fu-phone-empty, [its run file](../runs/phase7/fu-phone-empty.md), [SECURITY §2](../07-security.md), Mobile): `field.device.empty`, taken back with `field.device.empty.withdraw` until the phone has been told; the phone hears it from `POST /api/v1/auth/mobile/check`, removes everything it keeps, looks again and says so (`apps/field/src/auth/empty-phone.ts`).

## 7. Wave 2

### 7.1 J4 PM Surya Ghar and subsidy gates
- **Tables:** `subsidy_applications` and `subsidy_gates`. The machines `project-surya-ghar` and `subsidy-gate` are brought into use with one command per event.
  - Gates are approved or rejected with `projects.gate.approve`. A rejection's reason returns the gate for resubmission (PRJ-02).
  - `feasibility.approved` locks `sanctioned_load_kw`; nothing changes it afterwards.
  - `qc.signoff` needs `projects.qc.signoff` (J6's inspection).
  - `material.delivered` checks the DCR serials (J8 adds the serial check; until then it checks the items' DCR flags).
- **Screens:** the project page's Subsidy tab (each gate with its documents, submit, approve or reject, the history of rejections) and Papers and approvals, the gates waiting.
- **Acceptance:** PRJ-02's criteria, each through every path.

**Built (J4):**
- Tables `subsidy_applications` (one per PM Surya Ghar project: the stage of the `project_surya_ghar` machine, the portal application number, the consumer number, the DISCOM, the sanctioned load and when it was locked, whether the load is increased first, the portal's dates, a cancellation's reason), `subsidy_gates` (portal registration, feasibility and net meter, by the `subsidy_gate` machine, with the last sender and the decider) and `subsidy_gate_events` (append-only: every move of a gate with a return's reason), read with the project; opened only by `app.open_subsidy_flow()`.
- The stage lives on the application; the project stays `active` until the flow completes (the subsidy credited) or is cancelled, which writes the project in the same change. J1's `projects.sanctioned_load_kw` stays unused.
- One command per event, people only: `projects.subsidy.open`, `.application.update`, `.load.enhance`, `.survey.complete`, `.load.sanction`, `.registration.approve`, `.feasibility.approve`, `.agreement.sign`, `.material.deliver`, `.installation.complete`, `.qc.signoff`, `.net_meter.install`, `.credit`, `.cancel` and `projects.subsidy.gate.submit`, `.resubmit`, `.approve`, `.reject`. J1's drafting and making of a PM Surya Ghar project open its flow in the same change.
- A gate is sent at its stage only, with the stage's mandatory documents filed (J3's requirements, read live); it is approved or returned with `projects.gate.approve`, approved never by its sender and only with those documents still filed, returned with its reason; an approval moves the project past the gated stage by that stage's own command, and feasibility's locks the sanctioned load for good. A gate is sent with the day its papers were handed in, when it is given, and approved with the day of the answer and, for feasibility, the load, both kept on the application in the same change. The load does not change while the feasibility gate waits for its decision, so an approval names the load the gate was sent with. No portal date nor the credit's day is after today in India (`subsidy_date_in_future`). The guards in the database hold each line on every path, with the commands' permissions (DATABASE §4.1).
- A flow that completes or is cancelled ends its project in the same change, audited as the project's own change and announced as J1's `projects.project.completed` or `.cancelled`.
- `material.delivered` needs the order's solar modules all DCR (`dcrRule()`) until J8 checks each serial; `qc.signoff` needs `projects.qc.signoff` until J6's inspection is read.
- Screens: the project page (the band with the stage's one move for who may make it; its Steps tab with what the stage needs, the portal's and the bill's details and the history; the pages of its own to send an approval's papers, record the answer and change the details; cancellation for a manager under More). The gates waiting stand on Papers and approvals (`/projects/approvals`, `readApprovalsQueue()`; `/projects/subsidy` leads there), and the count per stage on Projects by step ([vs-visits](../runs/phase7/vs-visits.md)). The journey `apps/web/e2e/subsidy.spec.ts`.

### 7.2 J5 Scheduling board
- **Tables:** `crews` and `crew_members`; `schedule_slots` (`entity_id`, project, milestone, engineer or crew, start, end, `travel_min`, state `proposed`, `confirmed`, `done` or `cancelled`, `proposed_by` a person or an agent); `unavailability`.
- **Conflicts:** `findScheduleConflicts()` is a pure function that flags double booking, unavailability and too little travel time between consecutive visits (question 6). It runs before a slot is saved and names each conflict. Saving over a conflict needs a reason and is audited.
- **The slot finder:** `suggestSlots(project, window)` is pure. It ranks free slots per engineer by travel from their previous visit. J9's booking and Phase 6's Orchestrator call it; nothing is saved until a person confirms (PRJ-04).
- **Screens:** `/projects/schedule`:
  - day and week views by engineer or crew, with drag and drop through `@dnd-kit/core`, keyboard-operable;
  - the unassigned queue (milestones waiting for a visit);
  - the map of the day's jobs (MapLibre behind the `schedule_map` flag);
  - Unavailability.
- **Acceptance:** PRJ-04's first criterion. The board renders 30 engineers × 7 days within its JavaScript budget, and its list query has `EXPLAIN` evidence.
- **Built (J5):** `crews`, `crew_members`, `schedule_slots` (a visit to a project's step, or to one of a PM Surya Ghar project's stages with work at the site ([fu-projects-truth](../runs/phase7/fu-projects-truth.md); `subsidy_stage`: survey, installation, quality check, net meter), by one engineer or crew, 12 hours at most, `travel_min` from the visit before, `override_reason`) and `unavailability`; row security reading a visit with `projects.read` for the company, by a scheduler, or by the person on it, and time away by the schedulers and the person; a guard holding every change after a proposal to a person, so an agent only proposes and only a person confirms; `app.schedule_busy()` giving the conflict check a person's visits and time away in every company, another company's by time alone; the pure `findScheduleConflicts()` (double booking, time away, travel as straight-line distance × 1.4 ÷ 30 km/h plus a 15-minute buffer, `WORKSHOP_DEFAULTS.projects.schedule`) and `suggestSlots()` (free times per engineer within 09:30 to 18:00 IST, ranked by the trip from the visit before, unknown trips last, then start, then engineer); the `schedule_slot` machine through `projects.slot.propose` (a scheduler or the Orchestrator), `.confirm`, `.move`, `.cancel` and `.done` (people only), `projects.crew.save`, `projects.unavailability.record` and `.remove`, each save checking the conflicts first and taking a person's reason to save over them, audited with the conflicts named; `/projects/schedule` with the day by the hour and the week by engineer or crew (drag and drop with a mouse through `@dnd-kit/core`, a question before a visit moves, the same move without dragging on the visit's own page, one list in the order of the hours on a phone), the steps and PM Surya Ghar stages waiting for a visit beside the day, Time away and Crews; a page for each visit, for booking and moving one with the slot finder's free times, for a time away and for a crew ([vs-visits](../runs/phase7/vs-visits.md)); the map of the day (MapLibre, raster tiles from `SCHEDULE_MAP_TILE_URL`, its origin added to the page's `connect-src`, its worker served from the site) behind the `schedule_map` flag, off by default; the grid, its drag layer and the map load only when shown. A project's page says each visit proposed or booked, with whom and when, each whose time passed with nothing recorded, or the last one done (`projectVisits()`); the end of a project, by a person or with its order, cancels its visits still to come in the same change, each with its audit row, and tells the engineer or crew of a confirmed one, while a project on hold keeps its visits and one whose time has come stays to be recorded ([fu-visits-end](../runs/phase7/fu-visits-end.md); the question before an end, `visitsToCome()`, names how many are cancelled and who is told, read when it opens, and the end is refused with `project_visits_changed` when they changed meanwhile; with a confirmed one among them it also says whether the customer is told on WhatsApp, `visitCancelCheck()`, as **Cancel visit** on the board does, which neither question waits for; a project that ended before it still names those left booked); and its link opens Book a visit for its current step or stage, one already visited too (`?project=`); a visit's details lead to the project and show the customer's main number to a scheduler who reads the customer (`visitContact()`). What waits for a visit (`scheduleQueue()`, counted for each company by `scheduleCounts()`) follows the rule of what a project waits for (`projects/waiting.ts`): the dispatch waits for the goods, a time kept that went by unconfirmed is no visit, and a step waits since it became the current one. One visit is read with its people's day and, for a clash, the first time they are all free (`scheduleVisit()`, `firstFreeTime()`); the finder leaves out the visit being moved (`slotId`) and offers no time before the next quarter of an hour ([vs-visits](../runs/phase7/vs-visits.md)). A crew's new member is given its visits still to come, a crew with such visits is not archived (`crew_has_visits`), leave approved over a visit is told to whoever looks after its project (`visit_person_away`), and a public holiday or a Sunday is named on the day and beside each free time and refuses nothing. Approved leave writing time away is HR1's (Phase 5); the visit's messages to the customer are J9's.

### 7.3 J6 QC and labour cost lines
- **Tables:** `checklists` (templates per step, with their items and the photo each needs), `qc_inspections` (a project's filled checklist: answers, photos, signer, `projects.qc.signoff`) and `project_cost_lines` (`kind` labour, contractor or other_direct; vendor for a contractor; quantity, rate and amount, all restricted by `finance.cost.read`).
  - Contractors become a vendor `kind` (U1's master; question 10).
- **Commands:** `projects.qc.submit`, `.signoff` and `.reject`; `projects.cost.add`, `.reverse`. Cost lines are append-only, and a correction is a reversal.
- **Screens:** the QC tab and the Costs tab (only with `finance.cost.read`).
- **Acceptance:** PRJ-05's criterion: a cost line is visible only with `finance.cost.read`, on every route, DTO, event and audit value.
- **Built (J6):**
  - Tables `checklists` (per company, business line and step, versioned and never changed; items `yes_no`, `number` with optional bounds, `text` and `photo_required`; publishing none takes the checklist off the step), `qc_inspections` (the version filled on is kept; `submitted`, `signed_off` or `rejected` with a reason; one live check per step; the signer is never the submitter, checked by the database) and `project_cost_lines` (restricted and append-only; the amount is the quantity times the rate to the paisa, checked by the database; a correction is a reversal line that mirrors its line, once). `vendors.kind` (`supplier` by default, `contractor`), set on the vendor sheet. The file purpose `qc_photo` (uploaded by people who write a project, read with `projects.read`), written into `app.file_purpose_grant()` with every earlier purpose kept.
  - The machine `qc_inspection` in use through `projects.qc.submit` (whoever writes the project, on an open step of a project in progress, on the newest checklist of its company, segment and step, every item answered of its kind, each photo the submitter's own upload, completed and not refused by its checks), `projects.qc.signoff` and `.reject` (`projects.qc.signoff`, never the submitter; asked to, a sign-off also marks the step done in the same change, when it is the first open one, its papers are filed and the signer may write the project); `projects.checklist.publish` (the Executive); `projects.cost.add` and `.reverse` (`finance.cost.read` and `projects.cost.write` for the company: question 10 (a) and the owner's answer to the builder's question 1, (a), so the Executive and Accounts). All for people only. Events `projects.qc.submitted`, `.signed_off`, `.rejected` (ids only); no cost event, and a cost line's audit row names its id and kind only.
  - J1's `milestone.complete` gains the guard `qc_not_signed_off`: a step with a checklist is done only once a check of it is signed off, read through `app.project_qc_signed_off()` and held on every path by a trigger on `project_milestones`.
  - Screens: the project page's Quality checks tab (each step with a checklist, filling it with its photos, sign off or send back with a reason, the earlier checks) and Costs tab (only with `finance.cost.read`, and not found at its address without it: the newest 500 charges with their reversals and how many there are in all, the total of every charge as the database adds it up, add and reverse); Settings › Checklists for the Executive; the vendor sheet's kind. Journeys in `apps/web/e2e/qc-costs.spec.ts`.
  - Decisions the design left open, taken by the builder and kept through the slice's review: "business line" is the project's segment; every item is answered; a decided check is final and a new one is submitted after a turn-down; a contractor's charge names an active contractor and only it; cost lines may be added in any state of the project; the checklists and checks join F2's sync collections when its registry is on `main`.
  - The owner's decision (29-11-2026, the builder's question 1, option (a)): the permission `projects.cost.write` (entity scope) adds and reverses a project's cost lines and gives nothing else on a project. The Executive and Accounts hold it; no other role, agent or platform principal does. It writes nothing without `finance.cost.read`, in the commands and in the insert policy on `project_cost_lines`.

### 7.4 F2 Sync engine and conflict review
- **Routes:** `GET /api/v1/sync/pull?since=` and `POST /api/v1/sync/push`, per `sync.ts`.
  - Pull answers the changes to the collections the person may read since an opaque cursor, paged. An expired cursor means a full pull.
  - Push takes 1 to 100 commands in order. Each has its idempotency key and runs through `executeCommand()` as the person, and is answered `applied`, `replayed`, `conflict` (with the server's record), `rejected` or `held` (a later command on a record with a conflict).
- **The collections registry:** F2 builds the engine with `projects`, `project_milestones`, `customer_sites` and `reference`. Later slices add theirs (`schedule_slots` J5, `checklists`, `qc_inspections` J6, `surveys`, `survey_photos`, `material_issues` F3, `attendance_sites`, `expense_claims` F4, `attendance_events`, `items`). A collection names its DTO, its scope rule and its conflict rule.
- **Conflict rules** (ADR 0012):
  - transitions are server-authoritative (`state_changed`);
  - survey answers merge per field by `clientTime` (`field_newer_on_server` only for a field the server changed later);
  - a removed record answers `record_removed`;
  - a short stock movement answers `stock_short`.
- **The app:** WatermelonDB's schema and models; the sync loop (pull, then push the outbox, on start, on regaining a network, every 5 minutes while open); the outbox of commands with client UUIDv7 ids; and the Conflicts screen. Nothing is discarded unseen: each conflict shows both versions and the person's choice.
- **Tests:**
  - the protocol, against the real API and Postgres, with WatermelonDB's LokiJS adapter in Node;
  - a device offline for 5 days with 500 commands syncing without loss or duplicate movements (FLD-02);
  - two devices editing one survey merging field by field.
- **Acceptance:** FLD-02's criteria.
- **Built (F2):**
  - The routes behind the mobile routes' front (`apps/web/src/sync/routes.ts`), and the engine in `packages/domain/src/sync`: the collections registry (`collections.ts`: `reference`, `projects`, `project_milestones`, `customer_sites`, each with its strict record in `@shakti/contracts` `sync-records.ts`, its scope rule and source, its conflict rule and the commands a phone may push), `pull.ts`, `push.ts`, the signed cursor (`cursor.ts`) and the four rules as pure functions (`conflicts.ts`).
  - The working set is the projects the person runs or is on, live or finished within `WORKSHOP_DEFAULTS.field.finishedProjectDays`, with their steps, their sites through `app.sync_project_sites()` (the place, never an address line), none of these for a role that does not read projects, which syncs all the same, and the reference data (the person's companies with their pipelines' segments, the active stocked items). Pull pages hold at most `syncPageLimit` changes; a cursor is signed for the person and their companies and lasts `syncCursorDays`; each round reads again 10 minutes before the last one's start. A record leaving the working set, or an old one joining it, answers `cursor_expired` (a membership hash per round), and the app pulls everything again and drops what it was not sent.
  - Push runs each command through `executeCommand()` as the person with its own key, scoped to the company its input names, and answers `applied`, `replayed` (read from the person's `idempotency_keys`), `conflict`, `rejected` or `held`. Only `projects.milestone.complete` and `crm.site.upsert` may be pushed (`sync_command_unknown` otherwise). A site's edit merges field by field inside `crm.site.upsert`, under the row's lock: the phone names in `editedAt` each field the person changed, with when, on the office's clock as the phone last measured it; only those change (one the input carries unnamed, the required type included, stays as the row holds it; an edit of a site naming none of the fields it carries is refused, `site_edit_no_fields`, and the app keeps no site edit that names none), a time after the command's own counts as its own, and a field someone else changed later (`customer_sites.field_changed_at`, kept by a trigger) stays and is named in `newerOnServer` and in the conflict's `fields`. A command refused for now (`concurrent_change`, `internal`, `integration_unavailable`, `rate_limited`) holds every later command of its project in the batch.
  - `apps/field`: WatermelonDB's schema and models (`src/sync`), on its SQLite adapter with JSI on the phone; the engine (pull, then push the outbox in order in batches of 100, then pull again when anything was sent, and once more round for a command whose photo landed while the sync ran); the outbox with UUIDv7 ids and each command's key kept until the office answers, each command staying as sent until the pull that brings what the office made of it, so the person's own work never leaves the page between; the loop (on start, back on the screen, every 5 minutes, every 30 seconds while offline: the app has no network listener; after a back-off of 30 seconds doubling to 5 minutes, or the server's `Retry-After`, when the office cannot answer; only the session's refusals stop it); a push round ends at the first command refused for now, which goes first next time; the Changes to check tab: each change headed by what it was, its customer and place; for each answer the office kept, the two values as a choice with who and when, the office's as the phone knows it now and asked afresh when it changes, sent by one button; a claim changed here and on the website since, the two side by side, before either is written over (what the office has by one of the person's own changes, whose answer was lost, is no other's), and neither changed nor sent from My claims until one is chosen, what comes after building on that one (the office's, chosen of a claim sent for approval, goes only as the person saw it); a step whose checklist is not signed off leads to that checklist, a refused claim stays in My claims as not accepted, with the reason, and opens again from there or from here with its spends, amounts and receipts, beside any other being filled, until it is put right or given up after a question, and the rest is read and taken off the list; at every sign-out (the person's own, by the office, after too many wrong PINs) the pulled records emptied as soon as the app hears of it, and on a shared phone again before another person's first sync; the commands, photos and signatures the office has not seen kept, unseen by another person and sent only under their own sign-in (`src/auth/signed-out-work.ts`); a lost phone that the office has ordered emptied loses those too (§6.4); Settings shows what was sent and waits, with Send now, and Kept on this phone (`src/screens/kept-screen.tsx`, from Settings and from Today's strip) lists each change and photo that waits by its name and job, with how far the one being sent is.
  - Tests: the web suite's `apps/web/tests/sync.test.ts` (14, through the routes on Postgres, FLD-02's 500 commands included, and an office edit committing while a phone's edit waits for the row); the app's jest tests on LokiJS against the protocol played in memory (`engine.test.ts`, FLD-02 included, `loop.test.ts`, `conflict-copy.test.ts`, `conflicts-screen.test.tsx`); `EXPLAIN` evidence in `packages/domain/tests/spike/sync-explain.ts`.

### 7.5 J7 Document collection on WhatsApp
- **Requests:** `documents.request` sends the customer the list of missing documents for a step through a WhatsApp template (person-triggered in Phase 4, Orchestrator-triggered in Phase 6).
- **Incoming media:**
  - A photo or PDF on a thread with an open request passes W1's scan and the masking step (`document-filing`: `receive`, `scan`, `mask`).
  - It is then classified by Claude vision through the provider wrapper, on the masked copy only. The kinds are the requirement kinds; the answer is a kind and a confidence.
  - `documents.classify` (platform-only) files it when the confidence is at or above the threshold and the sender is the project's customer (`file`). Otherwise it queues the file for a person (question 9).
  - The machine `document-filing` is brought into use.
- **Screens:** Documents waiting for a person: the masked image, the suggested kind, the requirement, and File or Reject.
- **Guardrails:** the classifier's input is labelled untrusted. Its output is a closed enum and a number, validated, with no free text acted on. A file is never filed against another customer.
- **Acceptance:** WA-02's three criteria; the injection set covers a document carrying instructions.
- **Built (J7):**
  - Tables `document_requests` (a person's ask for a step's missing mandatory papers, the list kept, one a step a day in India, open until a newer ask for the step replaces it or every paper it named is filed), `document_intakes` (a customer's WhatsApp file taken in, the `document_filing` machine's state, the masked copy, the suggestion, its confidence and why it waits) and `document_settings` (the trial, on for a company with no row), read with the project (`projects.read` per scope); the template purpose `documents_requested` (one value, the list).
  - `documents.request.create` (people, `projects.write`): a live project, a step of its flow, something missing (`app.project_missing_documents()`) that a customer gives (`PAPER_GIVERS`: the bill, an identity proof or the signed agreement, never our own site photos and reports or the electricity company's letters, which the answer names as `leftOut`), and an ask that can go out now (the company's approved template, the customer's chat with a number, not opted out, a WhatsApp consent; each refusal has its sentence); the platform sends it on `documents.request.created` (`documents.request.deliver`, `messaging.process`) with the list in the catalogue's words, once, and the messaging worker checks it again.
  - The platform's take-in on `messaging.media.checked` (emitted by `files.file.mark_ready` for a WhatsApp file, which now keeps the last four digits as a customer document does, and whose PDF is masked page by page to its end), as `system:workers` with the platform-only `documents.classify` and J7's definers: `documents.intake.receive` (the newest open ask of the chat's customer, or of the chat it went to, on a live project; whether the number is the project's customer's), `.scan`, `.mask` (the masked bytes copied to a `customer_document` of the project's customer, the only copy a model or a filing reads) and `.classify`.
  - The classifier (`packages/domain/src/ai/documents`): a fixed prompt naming the masked picture untrusted, the provider wrapper's default model (the Triage tier's; the call names none), a PDF's first `pagesRead` pages drawn as pictures, the answer held by zod to one object of a kind of the closed list (or `other`) and a confidence from 0 to 1, anything else "not sure"; its spend under `documents:classify` with its own daily cap (`AGENT_DEFAULTS.documents`, flagged for the owner with the per-call estimate); no model, a reached cap or nothing to show leaves the paper for a person. The eval and injection sets play recorded answers in CI.
  - `decideFiling()` files at or above `WORKSHOP_DEFAULTS.documents.classifyThreshold` (0.85) a kind the ask named, from the project's customer's number, outside the trial, an identity or bank paper only as one; the machine's guards and the filing definer check again, and a file is filed against the project's own customer alone.
  - Papers to check, on Papers and approvals (`/projects/approvals`, `projects.write`, over every company chosen; `/projects/documents` leads there): the longest waiting first, each on a page of its own with the masked copy beside its form (an identity paper only with `documents.sensitive.read`), opened on what we think it is, then what was asked for and what the step needs; File (`documents.intake.file`, which says what the paper counts for) and Reject (`documents.intake.reject`, with the reason; the copy marked removed and its bytes deleted on `documents.intake.rejected`). The project page's Documents tab: each step's missing papers, its latest ask and Ask on WhatsApp. The customer's page, Papers: the first step of each project of theirs that goes on which still misses papers, with the same button for whoever writes the project, until it was asked for that day. The trial in Settings › Papers to collect (`documents.trial.set`, an Executive). The journeys in `apps/web/e2e/document-collection.spec.ts`.
  - Papers and approvals, one queue over the companies chosen (`readApprovalsQueue()`): what the reader does (an approval sent back or ready to send, a paper to check, a check to sign off) and what waits for others (an approval with the electricity company, papers the customer was asked for, one's own approval or check), the longest waiting first, with both counts from the same statement; and a paper beside its form with the one after it (`readPaperToCheck()`).
  - Decisions the design left open, taken by the builder and accepted by the lead at the early check: the command names (`documents.request.create`, `documents.intake.*`); the purpose-template path rather than the milestone registry; the masked copy as a customer document; the document filed on the project; the trial a setting that does not end by itself (the workshop's two weeks start at go-live).

## 8. Wave 3

### 8.1 J8 DCR/ALMM and loan gates on dispatch
- **The serial's DCR certificate number:** a column on `serials`, entered at receipt (U2's receive screen gains the field for DCR items) and editable with `inventory.stock.adjust`, audited.
- **Dispatch:** D2's `depart` guards become live:
  - `loanGateRequired` and `loanGateMet` are read from J2's loan on the order;
  - `dcrSerialsRequired` holds where the order's project has a DCR scheme (`WORKSHOP_DEFAULTS.sizing.dcrSchemes`);
  - `dcrSerialsValidated` holds when every picked serial of a DCR item carries its certificate number, and the item its ALMM reference.
- **The project's `material.delivered`** reads the same check.
- **Acceptance:** PRJ-02's first criterion: a dispatch to a subsidy project with a serial that is not DCR-valid is refused by every path, including a direct call to the command. A loan-gated dispatch waits for disbursal.
- **Built (J8):**
  - The certificate: `serials.dcr_certificate_no` (trimmed, 1 to 80 characters, one line; not unique, a certificate covers a batch), written only by `app.serial_dcr_receipt()` at receipt (`procurement.grn.post`, one number per DCR line for every serial of it still without one, `procurement.grn.write`, a receipt the caller received) and `app.serial_dcr_set()` (`inventory.serial.dcr_certificate.set`, `inventory.stock.adjust`, people only, up to 200 serials of the company's DCR items with a reason, each change audited with the number before and after, no event); never cleared, only a DCR item's serial (`app.serials_dcr_certificate_guard()`); the input takes a reference's shape (letters, digits and `/ _ . -`), kept whole by the Aadhaar masking.
  - The check: `dcrSerialCheck()` (`packages/domain/src/sizing/dcr-serials.ts`) and `app.dcr_serial_check()` in SQL, held equal over the same cases: under a scheme of `WORKSHOP_DEFAULTS.sizing.dcrSchemes` (`app.dcr_schemes()`, held equal), every solar module line a DCR item (`dcr_module_not_dcr`) with an ALMM reference (`dcr_almm_missing`), tracked by serial (`dcr_module_untracked`), every serial of a DCR item with its number (`dcr_certificate_missing`).
  - Dispatch: `app.dispatch_gate()` checks, after the e-way bill and payment gates, a delivery's or collection's loan (`app.order_loan_gate()`: `pending` refuses `loan_gate_pending`, `loan_rejected` after a turn-down not replaced or waived, no answer refuses) and, where the order's live project, else its quote, is under a DCR scheme, the picked solar modules (`dcr_serials_unvalidated`, naming each problem's reason, item and serial number); `app.dispatch_depart()` stamps `dcr_validated_at` on the serials a DCR-required dispatch takes out. The machine's `loanGate` and `dcrSerials` guards read the same through `dispatchGateFacts()`; a transfer has neither.
  - `material.delivered`: the order's module serials gone out on its departed and delivered dispatches, at least one, each DCR-valid, in the command and in `app.subsidy_applications_guard()` (`app.project_dcr_problems()`); the command refuses none gone out with its own reason, `dcr_serials_none`, and the others with `dcr_serials_unvalidated` naming each problem.
  - Screens: the dispatch sheet's Checks before it leaves (the e-way bill and the payment due before dispatch while either holds it, never an amount; the loan's answer and state, with a link to the order's Loan section for a person who may open the order; the panels' problems, Add certificate number), shown when one of them holds the dispatch or a loan or a DCR scheme applies; the order page's What the next dispatch waits for, for a dispatcher who does not read the order's payments or loan; the receive screen's optional DCR certificate number per DCR line, scanned or typed; the serial page's certificate number, ALMM reference and check, with Add or Change certificate for `inventory.stock.adjust`.
  - Tests: `packages/domain/src/sizing/dcr-serials.test.ts`, `packages/db/tests/security/dcr-loan-gates.test.ts`, `packages/domain/tests/commands/dcr-loan-gates.test.ts`, the journey `apps/web/e2e/dispatch-gates.spec.ts`; plans in `packages/domain/tests/spike/dcr-gates-explain.ts`.

### 8.2 J9 Visit booking and the customer's messages
- **Booking:** from the board or the project, a person books a visit from `suggestSlots()`.
  - The Concierge gains one narrow tool, `projects.visit.propose`. It offers the customer up to three slots from the finder within the chat and records the customer's choice as a *proposed* slot. A person confirms it on the board.
  - The Concierge's other rules (A3) stay as they are.
- **Messages:** confirming a visit sends `visit_booked` (the engineer's name and the date). The day before, `visit_reminder` goes out through `projects.reminders.process`.
  - The milestones get their values and shapes.
  - Their subject becomes `project` (a migration widens the subject check).
  - A template not approved is held, not sent (WA-01).
- **Acceptance:** PRJ-04's second criterion: an Orchestrator or Concierge suggestion changes nothing until a person confirms it; a confirmed visit sends the confirmation once and the reminder the day before.
- **Built (J9):**
  - Booking: `projects.visit.book` runs J5's `projects.slot.propose` then `.confirm` in one save, each with its own conflict check and audit row; the booking page ends in Book the visit, or in Only keep the time (`projects.slot.propose` alone, which tells nobody); the list of what waits, a drop on the day and a project in progress lead to it.
  - The Concierge's tool (`projects.visit.propose:own`, agent-only, the Concierge's alone; it holds no schedule or project grant): the run lists the chat's own customer's projects waiting for a visit (`app.visit_projects()`) as `P1…` and the open offer by number only; its answer may ask to offer for a listed label or pick an offered number, nothing else. `projects.visit.offer` keeps up to three of the slot finder's free times for the company's Field Engineers, one a day first (`pickVisitOffers()`), from the next day for 7 days, `WORKSHOP_DEFAULTS.projects.visitMinutes` (120, PROJ-4) long and open 48 hours (`AGENT_DEFAULTS.concierge.visitOffer`), in `visit_offers`, and its times become the reply in the catalogue's words, bound to that reply (`projects.visit.bind`), which follows its autonomy as any draft (never sent in Shadow; sent, edited or discarded by a person otherwise); `projects.visit.propose` records the picked time as a *proposed* visit by the Concierge, the project's picks held before the first check (`lockVisitPicks()`: of two picks at once, of one offer or two, one stands and the other finds it), through J5's machine (event `choose`), the engineer's schedule held and `findScheduleConflicts()` run again, and `app.visit_offer_choose()`, which locks the offer's times (one pick per offer, also by a partial unique index) and refuses another chat's offer, one picked or lapsed, one whose own reply was not sent, failed or no longer holds the picked time's line, and a project no longer waiting; the slot finder reads other visits by their distance from the project's site, never their place. No free time, a refused pick, or one the run did not list, hands the chat to people and records no reply; a reply that offers times or gives thanks for a pick is not sent once the project has ended. The board marks the visit as picked by the customer on WhatsApp, and the chat shows each offer, its pick and what became of it.
  - Messages: `projects.visit.booked` on a person's confirmation, and on a confirmed visit moved to another time, engineer or crew, sends `visit_booked` (who comes and when, `visitMilestoneValues()`) through S3's path whenever its start or who comes differs from what the customer was last told (`app.visit_booked_occasion()`, `whatsapp_milestone_sends.occasion`), so a move back to an earlier time is told again, only for the start its values were made from. `projects.visit.cancelled`, a confirmed visit cancelled by a person or with its project, sends `visit_cancelled` once for every visit of that act still to come, which its last event lists (`cancelledVisitWords()`), each by the time the customer was last really told, a booking or a reminder WhatsApp took (`app.visits_told()`, `whatsapp_milestone_sends.visit_times`), or by its own while they were told none, on the chat that told them; a time already called off on that chat is not told again. When the customer cannot be told, that time has come, or WhatsApp does not take or deliver the message, the notice `visit_cancel_not_told` goes to whoever cancelled, else to the project's people (`app.notice_visit_cancel_people()`). A visit booked or moved whose customer cannot be told asks the same people to call (`visit_time_not_told`), and the form says before the save whether the customer hears of it (`visitBookedCheck()`). A visit's message that is no longer true when it would go is refused (`visit_changed`), and so is one whose first time has come (`visit_time_passed`). `projects.visit.remind` (platform-only `projects.reminders.process` with `messaging.process`) sends `visit_reminder` once per visit and day for confirmed visits starting the next day in India, from `/api/v1/workers/projects/reminders` on the schedule `project-reminders-<env>` at 18:00 IST. A template not approved holds either (WA-01). The milestones' subject check carries `project`.
  - Tests: `packages/domain/tests/commands/visits.test.ts` (26), the agent refusal sweep's visit tool section, `apps/web/tests/project-reminders.test.ts`, the filter, prompt and offer units, and the journey `e2e/visits.spec.ts`; plans in `packages/domain/tests/spike/visits-explain.ts`.

### 8.3 J10 DISCOM packs
- **Templates** in the print registry, filled only from the project's records (site, sanctioned load, the sizing, the installed serials, the customer's masked documents), light, A4, on the company's letterhead:
  - the single-line diagram;
  - the earthing declaration;
  - the structural declaration.
- **Generation:** the subsidy gate's `submit` effect `build_pack` generates the pack and files it as the gate's document.
- **Acceptance:** PRJ-03's second criterion: no field typed again; each template renders inside the print budget.

**Built (J10):**
- Table `discom_packs`: a gate's packs, each request a new row (sent, sent again or prepared by hand), being prepared until the render worker records its `discom_pack_pdf`; read with the project by a person who also holds `crm.account.read` (never an agent, the platform or a voice session); written only by `app.request_discom_pack()` and `app.attach_discom_pack()`, and changed once. The pack's PDF is read only through its pack, by the same readers. Question 4 (a): generic templates until the client sends each DISCOM's format (§11, §12 question 7).
- The pack is one A4 PDF, each part on a new page: a cover (the installer, the project, the customer and site, the connection, the system supplied beside the system sized, the installed serials, and the stage's documents by name and filing day) and the single-line diagram (inline, drawn from the recorded system only, with the earthing marks); a gate after the installation (the net meter) adds the earthing declaration and the structural declaration, which declare a system installed at the site, so the portal registration's and the feasibility's packs carry neither. The diagram and each declaration carry the company's signatory block. The diagram's inverter box says how many inverters and their kW in all when the order's inverter lines need more lines than it holds. A fact the records lack prints "Not recorded yet"; a pack is never refused for one, and the gate's card lists what is missing, by the screen each detail is recorded on, before the pack is made (`app.discom_pack_preview()`), never on the pack itself. No price, rate or cost, and no identity digit.
- `build_pack` runs on `submit` and `resubmit` (J4's commands ask for the pack in their own change, so a failed render never undoes the gate's move), and `projects.subsidy.pack.prepare` prepares one by hand at the gate's stage; `projects.subsidy.pack.attach` is the worker's. The pack is a record of its own, not a J3 document.
- Screen: the page that sends an approval's papers lists its packs, newest first (it reads the project's packs once, at most 100 of each gate, and splits them by gate), with Prepare the pack for whoever writes the project at the gate's stage and Open the pack once ready. The journey `apps/web/e2e/discom-packs.spec.ts`; the pack's pages in `print.spec.ts`.
- The serial's DCR certificate number comes with J8.

### 8.4 F3 Field jobs in the app
- **Today and jobs:** the day's visits (`schedule_slots`) as a line down the screen with the present hour, each visit's next work (`nextWork()`), what waits for the person (a checklist sent back, material on its way, a visit of a day that has passed and is not marked done) and their other live jobs; the job with its site, contacts (masked as the web masks them), milestones and navigation.
- **Surveys:** answers per field (`surveys`, merged per field), and `survey_photos` with place and time. What is typed is kept on the phone as it is typed, and saved to the office when the person leaves the survey, puts the app away, takes its first photo or submits; there is no Save button.
- **Checklists and QC:** the step's checklist and its photos, submitted through J6's commands. A checklist sent back opens with the reason and the earlier answers.
- **Signatures:** the customer's signature at handover (file purpose `signature`), offered from the handover step on, and before it only when the office has booked a visit for that step.
- **Material arrival and leftovers:**
  - `inventory.dispatch.arrive` is a new event on the dispatch machine, a field engineer's version of `deliver` with the same arrival photo, for their own job's dispatch. It answers Phase 3's question 7.
  - Leftovers are recorded into R2's surplus pool with `project_id`, through a command the engineer holds by `own` scope.
- **Every task works with no network,** and every photo carries its place and time (FLD-01). A photo is kept on the phone the moment it is taken; its place is added when the phone finds it, or stays empty. The drafts, the camera and the place are as [fu-field-jobs](../runs/phase7/fu-field-jobs.md) left them.
- **Acceptance:** FLD-01's criteria for these tasks, through F2's offline test.
- **Built (F3):**
  - Tables `surveys` (one per project on the phone's id; the sizing inputs of the project's kind, pump or rooftop, and remarks, merged field by field by `field_changed_at`; the `survey` machine, `open` then `submitted`, no reopen), `survey_photos` (a `survey_photo` each, one tagged `site_photos` meeting J3's requirement in `app.documents_missing()`; removed only while open, and kept) and `project_signatures` (append-only, on the `handover` step, a `signature` PNG and the signer's name). A field photo's place and time on the file (`files.captured_at`, `_lat`, `_lng`, `_accuracy_m`, set from `capture` at upload, for the four field photo purposes only); DATABASE's planned `survey_photos.geo` and `taken_at` became these.
  - `inventory.dispatch.arrive` (Executive all; GM, Inventory Manager, Project Manager entity; Field Engineer own) and the dispatch machine's `arrive`: `app.dispatch_arrive()` runs D2's delivery body, moved into `app.dispatch_deliver_apply()`, which `app.dispatch_deliver()` calls as before; `arrival_photo` is uploaded with the new grant. `app.job_dispatches()` gives an engineer their jobs' deliveries and what was issued on them, never a value or a hub's stock. `app.project_contacts()` gives the customer's phone's last four digits and the Project Manager's name. A confirmed or moved visit puts its people on the project (`app.slot_assign_people()`).
  - Commands `projects.survey.save`, `.submit`, `projects.survey.photo.add`, `.remove`, `projects.handover.sign` and `inventory.dispatch.arrive`, people only; sync collections `schedule_slots` (a person's own visits and their crew's, so a job on the phone lists those and never a colleague's), `checklists`, `qc_inspections`, `surveys`, `survey_photos` and `material_issues`, and `project_milestones` takes the signature; `WORKSHOP_DEFAULTS.field.visitDaysAhead` 14.
  - The web: the project page's Survey tab (read-only), the signature beside the handover step, a photo's place and time in the QC tab, and who recorded an arrival in the app on D2's sheet.
  - `apps/field`: the store's version 3; Today, the job, the survey, each step's checklist, the material with Record arrival (the photo is kept first, then the arrival is recorded on a press of its own, or the photo removed) and the signature pad (strokes drawn with plain React Native and encoded as a PNG by `src/jobs/png.ts`); every photo copied into the app's documents folder when taken and deleted once the office has it (`expo-file-system`); a photo's id substituted inside a checklist's answers; what is typed and not yet saved to the office kept per person and job as a draft, each survey answer with the time it was typed, which is its `editedAt`, and dropped 30 days after its job left the person's work, or after the person signed out of the phone and did not come back. Tests: the jest suites with FLD-01's offline day and two phones merging one survey; `packages/domain/tests/commands/field-jobs.test.ts`; `apps/web/tests/field-jobs.test.ts`; the journey `apps/web/e2e/field-jobs.spec.ts`.
  - Decisions taken by the builder and kept by the lead's review of the early check (docs/runs/phase4/f3-field-jobs.md): contacts by a definer beside J1's; one survey per project whatever id the phone gave it; F4's selfie and receipt carry no place on the file; a signature is read by people only; a pushed command may name its own conflict rule; leftovers wait for R2.

### 8.5 F4 Attendance and expense capture
- **Attendance:** `attendance_sites` (an office or hub with its point and radius, `WORKSHOP_DEFAULTS.attendance.geofenceMetres`) and `attendance_events` (person, kind `in` or `out`, time, place, accuracy, distance from the nearest site, selfie file, `needs_review`).
  - `POST /api/v1/attendance/check-in` records outside the geofence with the distance and marks it for review, never refusing it, and one sent with no place, or at a job whose site is not entered, the same way, with no distance (API §3.2). A person's check-out of a visit they are in at is taken also when they were taken off the job meanwhile.
  - A field check-in at the job site is a check-in at the visit's site.
  - The selfie is kept 90 days and never used for face matching (push plan P5-6; DPDP).
- **Expenses:** `expense_claims` and `expense_lines` (category travel, fuel, food or site_purchase; amount; receipt photo; project or overhead), through the `expense-claim` machine's `create` and `submit`.
  - `over_limit` is set from the policy limits once HR-3 gives them. No limit is set until then, which is a named default.
  - Approval is Phase 5.
- **Screens:** the app's Check in and Claims screens, and My work › Claims on the web for office staff.
- **Acceptance:** FLD-01's attendance and expense tasks offline; HR-01's geofence criterion's capture side.
- **Built (F4):**
  - Tables `attendance_sites`, `attendance_events` (append-only), `expense_claims` and `expense_lines` (DATABASE §6.7, §6.8), each a person's own through their HR1 `employees` row: the person reads and writes them; HR (`hr.attendance.manage`) reads the check-ins and the Executive (`finance.expense.verify` for every company) the claims until HR2 and FN5 add their readers. The permission `hr.attendance.record` (own, every staff role); offices kept with `hr.employee.write`. The file purposes `attendance_selfie` (the person and HR; kept 90 days) and `expense_receipt` (the person); the older `selfie` and `receipt` stay unused for a follow-up to retire.
  - Commands `hr.attendance.site.set`, `hr.attendance.check_in` (measured by `measureCheckIn()` against the nearest office or the visit's site, recorded with its distance and marked for review outside the geofence, with a fix less precise than it, with no place or at a job with no site, never refused; at a job with no site `projects.project.site_missing` tells the project's owner, else its Project Managers, once a project, by the notice `project_site_missing`), `finance.expense.claim.create` (the same id with other lines is refused, `expense_claim_lines_differ`), `.update` (the draft's whole list of lines, refused with `changed_since_read` when the claim is not the one the change began from, `seen`) and `.submit` (refused the same way when the claim is not the one the person saw; the website's form and the app both send `seen`; the `expense-claim` machine, `app.expense_claims_guard()` holding the same rule), and the worker's `files.selfie.expire`; each once by the client's ids; no audit value carries a position or a line's amount; `over_limit` from `WORKSHOP_DEFAULTS.expenses.categoryLimits`, none until HR-3.
  - Routes `POST /api/v1/attendance/check-in` and `POST /api/v1/expenses` (create, then submit, each step with a key derived from the call's), and `/files/presign` and `/complete`, for the field app's bearer and the web session through one front (`apps/web/src/auth/bearer-or-session.ts`).
  - Sync collections `attendance_sites` (with `hr.attendance.check_in`), `attendance_events` (the person's own check-ins of today and yesterday in India, whatever else their role reads: when, in or out, and the office or the job with its site's id, never the photo, the coordinates or the distance; nothing is pushed) and `expense_claims` (the person's own claims with their lines, every draft and the rest of the last `syncCursorDays`, with why one was turned down; rule `state`, with the three claim commands).
  - `apps/field`: the store's version 2 (the two collections and the photos), photos kept on the phone with their place and time and uploaded in the foreground before the command naming them is sent; the Check in and Claims screens; the jest tests and FLD-01's offline run (`src/capture/capture.test.ts`). The store's version 5 adds the check-ins pulled. The shutter checks in: a check-in is kept from the photo on, as a draft until the phone has the place (`src/capture/check-in.ts`), and one the app was closed on, or that the phone could not keep as a command, is sent when the person comes back, with the place if it was found. It is made at the office's time as the engine knows it, with the phone's own beside it (`deviceAt`, optional, in the audit row alone). A job with no site is named and not offered; a check-out from a job names that job and its site, also once the office took it away. Checking out asks first, and the screen lists today's and yesterday's check-ins. Several claims are filled at once, each a draft under its own id, kept as it is typed and handed over when the person leaves it, once each spend is complete but for its receipt photo; Send for approval asks for every receipt (`src/capture/claims.ts`). A claim the office has is changed, never made again; one sent from the website while more is typed here shows both, and a day still to come is taken neither by the phone nor by the office. A signature is recorded at the press too, and its picture waits up to a minute for its place.
  - The web's claims (My work › Claims, `/my-work/claims`, where `/expenses` leads, a new or saved claim on a page of its own) with a receipt uploaded per spend; the hourly files sweep removes selfies past `WORKSHOP_DEFAULTS.attendance.selfieDays`.

## 9. Wave 4

### 9.1 J11 Handover, warranty and the CMC register
- **Handover:**
  - The handover kit (`handover_kit` print document: the warranty of each serial, manuals and certificates from the vault, the commissioning report) is sent on WhatsApp as the `handover_kit` milestone, and `installed` goes out at installation.
  - Each installed serial's warranty start is set at handover, or kept from delivery where D2 set it, whichever the workshop names. The named default is handover.
  - The project's `complete` effects `handover_kit` and `register_warranty` run.
- **CMC:** `cmc_register` (project, start, end, state `active`, `due`, `expired`, `renewed`) is created at a PM Surya Ghar handover (question 11). A yearly reminder goes to the General Manager through `projects.reminders.process`. The status report lists every installation by CMC state.
- **Acceptance:** PRJ-06's and PRJ-07's criteria.
- **Built (J11):**
  - Where it differs from the design above:
    - **No manuals:** no record holds a product's manual, so the kit carries none; each product's manual as a PDF is a question for the client.
    - **The PM Surya Ghar handover comes at the net meter's approval** (`net_meter.installed`, the flow moving to `dbt_tracking`), not at the subsidy's credit: the brief's choice (a), confirmed by the lead. `project-surya-ghar.ts` moves `handover_kit` and `cmc_register` there and adds `register_warranty`, in one J11 block; the credit still completes the project, and a project cancelled after its handover keeps its handover, warranties and CMC.
    - **A third definer,** `app.request_handover_kit()`, moves `kit_requested_at` when a person asks for the kit again (`projects.handover.kit.prepare`); a later kit replaces the one named and is never sent to the customer again.
  - Tables `project_handovers` (one per project: the basis, the serials dated, the kit asked for, its file and ready time) and `cmc_register` (one row per term, one live term per project, `renewed_from_id`, `reminded_year`), read with the project on both pools and written only by definers; `serials.warranty_starts_on`; the file purpose `handover_kit_pdf`, read only as the kit its handover names, by a person (`app.request_is_person()`) who reads the project and the customer (`crm.account.read`), as J10's packs are.
  - `recordHandover()` runs inside J1's `projects.project.complete` and J4's `projects.subsidy.net_meter.install` through `app.record_project_handover()` (a person with `projects.write:entity`): each installed serial (a delivered `delivery` or `collect` serial of the order still with the customer) gets its warranty from the handover day in India for the item's months (`WORKSHOP_DEFAULTS.projects.handover.warrantyStartsAt`, `handover`, PROJ-5), or keeps D2's on `delivery`; a PM Surya Ghar project's first CMC term runs `cmc.termYears` (5, PROJ-5) from that day.
  - The kit (`handover_kit` in the print registry): one table of the warranties (the serials of one product with the same dates in one row) with whom to call, the other delivered items with their units, the CMC's dates and the filed commissioning report and net meter certificate from their masked copies, on the letterhead without the bank account, from `app.handover_kit_for_print()` (no price, no customer's phone number or email, no identity digit). A date not recorded stays blank and a certificate not filed leaves no page; what the kit lacks is listed beside Prepare the kit again and in the dialog that hands the project over (`app.handover_kit_gaps()`): Complete project for a standard project, and the net meter's approval for a PM Surya Ghar one. That list, the pack's, and the company's phone, email and website on every paper are [fu-papers](../runs/phase7/fu-papers.md)'s. `projects.handover.kit_ready` sends it as the `handover_kit` milestone's document once per project; `installed` goes once at the install step's completion (standard) or the move to `qc` (PM Surya Ghar). A template not approved holds either.
  - The `cmc` machine; `projects.cmc.remind` in J9's daily run (`projects.reminders.process`) reminds the company's General Managers, else its Executives, `cmc.reminderDaysBefore` (30, PROJ-5) days before each year of the contract and marks a term due that long before its end and expired after it, once per year, catching up a missed day; `projects.cmc.renew` (a person, `projects.write:entity`) opens the next term for 1 to 5 years.
  - Screens: the project's Handover tab (the handover day, each serial's warranty, the kit with Open the kit, which stays while a new kit is prepared, and Prepare the kit again, the two messages' status, the CMC with Renew) and Projects › CMC register (counts by state, the list of one state, Renew).
  - Tests: `packages/db/tests/security/handover-cmc.test.ts`, `packages/domain/tests/commands/project-handover.test.ts`, `apps/web/tests/handover-milestones.test.ts` and `handover-kit-render.test.ts`, the `cmc` machine's and calendar's units, and the journey `e2e/project-handover.spec.ts`; plans in `packages/domain/tests/spike/handover-explain.ts`; the kit's print budget in [print](../04-architecture-appendix/print.md).
  - Follow-ups: J8's DCR number beside the warranty, F3's signature on the kit, and the removal of earlier kits' PDFs with the retention jobs.

### 9.2 F5 Uploads, push, navigation and the version gate
- **Background uploads:** photos are compressed on the device (`expo-image-manipulator`) and uploaded in the background through `/api/v1/files/presign` and `/complete` with the mobile bearer. A record shows pending until its file lands, and an upload resumes after a restart.
- **Push:** through `expo-notifications` with FCM behind an adapter. Notifications use `NOTICE_TYPES`, with project and visit kinds added, and respect each person's preferences and quiet hours (RPT-04). With no Firebase project the adapter stays off; that is the final phase's account.
- **Navigation:** opens the phone's maps app at the site's coordinates, or the village when there are none.
- **The version gate in the app:** below `minimumAppVersion`, the app blocks new work and asks for the update (FLD-03).
- **Acceptance:** FLD-03's criteria.
- **Built (F5):**
  - Notices `visit_assigned` (a visit confirmed or moved, to its engineer and crew, once per confirmation or move), `visit_cancelled` (a confirmed visit cancelled; `projects.slot.cancel`, and every command that ends a project, emits `projects.visit.cancelled`; one taken from a person, by a move or with their crew, and one given to a person with their crew are told in the same two notices through `projects.visit.people_changed`), `qc_rejected` (to the person who submitted the check) and `material_dispatched` (a delivery that left its hub, to the people on its project); `PHONE_NOTICE_TYPES` are these four, the only kinds that reach a phone. Definers `app.notice_visit_people()`, `app.notice_qc_submitter()`, `app.notice_dispatch_project_people()`, `app.notice_phone_targets()` and `app.forget_phone_push_tokens()`, each behind `app.require_notice_sender()`; a trigger clears `mobile_devices.push_token` whenever the row is revoked, so every sign-out leaves no token.
  - The FCM adapter (`apps/web/src/notifications/fcm.ts`, HTTP v1 with a `jose` assertion, off without the three `FCM_*`), the phone sender beside the browser's under the same switches and quiet hours, a gone token forgotten and never audited; `POST /api/v1/auth/mobile/push-token`; production refuses to start without both `MOBILE_JWT_*`.
  - `apps/field`: the store's version 4 (each photo's place in the upload queue); photos made smaller as they are taken (longest edge 1,600 pixels, JPEG at 0.7) and sent by an uploader beside the sync engine (`src/uploads/uploader.ts`), one at a time, oldest first, one still finding its place waiting for it 60 seconds at most, kept on the photo step by step so it resumes after a kill, a new file when the address ended, the store refused it or the sweep took it, with back-off and Send now in Settings; each photo's state line on its screen; alerts with one Work alerts channel, the permission asked once and the token sent when it changed; Directions from the job screen (`src/navigation/maps.ts`); the update gate's minimum kept on the phone, new work refused below it and what waits on the phone counted on the gate; a newer version named in Settings.
  - Decisions taken by the builder (docs/runs/phase4/f5-uploads-push.md, Report): a file the checks refused is kept by the photo, so its command goes to To check, while one the phone began 12 hours ago or more begins again; the map search ends with the country, since the phone keeps a site's state as its GST code only; a visit moved to another engineer tells only the new one.

### 9.3 G4 Phase 4 exit pack
- **The isolation sweep:** every Phase 4 table, view, definer, route and sync collection read as every role and agent principal: `documents.sensitive.read`, `finance.cost.read` (cost lines), a Field Engineer's `own` scope, and identity digits nowhere.
- **The sync conflict cases** of FLD-02 run as one scripted test: 5 days offline, two devices, a refused transition, and a short stock movement.
- **Runbooks:** a lost or stolen phone (revoke), sync stuck on a device, a gate rejected by the DISCOM, a misfiled customer document, and a visit missed.
- **Alerts in Sentry:** sync failures per device, uploads pending over 24 hours, and the reminders job failing.
- **Measures** in a new record `field.md` in `docs/04-architecture-appendix/`: pull size and time at a realistic working set, push of 500 commands, the board at 30 × 7, and a document's masking and classification time.
- **The final-phase checklist** of §11 written into `exit-gate-actions.md`, and `currentPhase` moved by the exit gate.
- **Built (G4):**
  - The isolation sweep, one table-driven file per suite (`packages/db/tests/security/phase4-sweep.test.ts`, `packages/domain/tests/security/phase4-sweep.test.ts`, `apps/web/tests/phase4-sweep.test.ts`), on helpers shaped for the later exit packs (`packages/db/src/testing/sweep.ts`, `apps/web/tests/support`), with completeness guards on every Phase 4 table, definer naming one, view, route file and sync collection; identity digits nowhere over every Phase 4 path that takes a customer document (`apps/web/tests/phase4-identity.test.ts`). It found three leaks, fixed in G4's own migration from `main`'s latest definitions: `app.project_qc_signed_off()` answered a step's check to a Field Engineer not on the project, `app.file_is_filed()` and `app.file_is_sensitive()` answered for a file of another company, and J7's two intake definers acted for an agent principal holding the grants.
  - The scripted sync test (`apps/web/tests/sync-exit.test.ts`): two phones five days offline through the real routes, played by `apps/web/tests/support/field-phone.ts`. No command the phone may push moves stock yet, so the short stock movement is proved one level down (the ledger's `stock_insufficient` answered `stock_short` by the engine's rule), and its end-to-end case waits in exit-gate-actions §8 for the first pushable stock command.
  - The Phase 4 alerts (`apps/web/src/workers/phase4-alerts.ts`): `field.sync_failing` per phone, `field.uploads_pending` per company from the server's count and per phone from its own report, `projects.reminders_failing`, and `job.problem` `late` for the reminders run after 26 hours, run by the hourly jobs check and counted by `app.field_alert_counts()`, the workers principal's alone. `mobile_devices` keeps each phone's sync record, written by `auth_service` from the mobile routes' front; the app sends what waits on it with each pull (`x-field-status`, `@shakti/contracts` `field-status.ts`), and Admin › Team members › Phones shows when each phone last synced, the failed tries since and what waited on it.
  - Runbooks in INCIDENTS §19 to §23; the measures in [field](../04-architecture-appendix/field.md) (`apps/web/tests/measures/g4.ts`); exit-gate-actions §8 and §9 with the owner's actions 21 to 30; `apps/field/eas.json`'s `preview` and `production` profiles and the internal track for `eas submit`, run in the final phase.

## 10. Workshop defaults
Each lives in `WORKSHOP_DEFAULTS`, is added by the slice that first uses it, and is named under its question in the workshop pack:
- **`projects`:**
  - the standard steps survey, dispatch, install, commission and handover (PROJ-2; `STANDARD_MILESTONES` exists);
  - the requirement lists per step and gate from BLUEPRINT §8.5, as mandatory or optional (PROJ-1): electricity bill, identity proof (masked), property papers, site photos, the sanctioned load letter, the agreement, the commissioning report and the net-meter certificate;
  - CMC 5 years, the General Manager told 30 days ahead (PROJ-5);
  - warranty starting at handover (PROJ-5).
- **`documents`:** the classification threshold 0.85, and every file waiting for a person for the first 14 days of live use (PROJ-3).
- **`schedule`:**
  - a road factor of 1.4;
  - an average speed of 30 km/h;
  - a buffer of 15 minutes between visits;
  - a working day of 09:30 to 18:00 IST (PROJ-4, HR-1's partial answer).
- **`field`:** 5 days offline (PROJ-4); a minimum app version.
- **`attendance`:** a geofence of 200 metres; the selfie kept 90 days (HR-1).

Data with no default stays empty until the client gives it: crews, engineers' areas, lenders, attendance sites, checklists per step, expense limits and each DISCOM's formats.

## 11. Final-phase verification
| Slice | Live step in the final phase | Needs |
|---|---|---|
| J1, J4 | The client's real steps and gate lists entered; one live project per flow taken through | PROJ-1, PROJ-2 |
| J3, J7 | Masking checked on real document photos with the customers' consent; the classifier's threshold set after its trial | client-actions 21, PROJ-3 |
| J5, J9 | The board run with the real engineers and crews; a visit booked over WhatsApp and confirmed | the team list, PROJ-4, approved templates |
| J10 | Each DISCOM's own formats | the client's DISCOM contacts |
| F1–F5 | The app built with EAS, installed on the engineers' phones, push through Firebase, rolled out in stages | an Expo account, a Google Play developer account, a Firebase project |
| G4 | **The pilot: 2–3 engineers on live jobs for two weeks** (the exit gate) | the engineers, live jobs |

## 12. Questions for the client (final phase)
1. PROJ-1: the documents each step and gate needs, and which are mandatory.
2. PROJ-2: the standard steps per segment.
3. PROJ-3: whether a person checks every auto-sorted document for the first weeks.
4. PROJ-4: travel times and the longest time an engineer works without data.
5. The engineers, crews and areas; who books visits.
6. The lenders the group works with, and what a loan holds back (dispatch, milestones).
7. Each DISCOM's pack formats, and who signs the declarations.
8. CMC terms per scheme (PROJ-5, with when a warranty starts).
9. HR-1: the offices and hubs as attendance sites, the geofence, and whether a selfie is wanted.
10. HR-3: the expense categories' limits, ahead of Phase 5's approval.

## 13. Tests per slice
Every slice gets the same base as in Phases 1 to 3:
- unit tests beside the code;
- for each new table, its place in the `*_TABLES` lists, a fixture row per company and a rule in the role × company matrix;
- for each command, the denied, wrong-company and happy-path tests on real Postgres;
- the agent refusal sweep over new commands;
- journeys for the roles it touches with axe checks and light, dark and 400 px snapshots;
- `EXPLAIN` evidence for every list;
- the JavaScript budget;
- `pnpm db:docs` and `machines:docs`.

The app's slices add `jest-expo` tests and the protocol tests against the real API. Beside those:

| Slice | Tests of its own |
|---|---|
| J1 | Drafting from confirmation per segment; template versions; an engineer's own scope; projects in STATUS |
| J2 | The loan machine; gates answered per state |
| J3 | Masking on every customer document path; identity digits nowhere; filing against the sending customer only; the completeness definer |
| F1 | Token rotation and reuse; revocation; the version gate; rate limits; no token in logs |
| J4 | Every gate's path, including rejection and resubmission; the sanctioned-load lock |
| J5 | Conflict detection on generated schedules; the slot finder's order; drag and drop by keyboard |
| J6 | Cost lines per role on every path; QC sign-off by grant |
| F2 | 5 days offline; two devices; every conflict reason; replay after a lost answer |
| J7 | Classification above and below the threshold; another customer's file; the injection set |
| J8 | DCR and loan gates by every path |
| J9 | A proposal changes nothing until confirmed; the confirmation and reminder once each |
| J10 | Packs from records only; the print budget |
| F3, F4 | Every task offline; place and time on photos; arrival by own scope; check-in outside the geofence recorded for review |
| J11 | Warranty dates per serial; the CMC reminder and report |
| F5 | Upload resume; push quiet hours; the gate in the app |
| G4 | The isolation sweep; the scripted sync cases |

## 14. Gaps and conflicts in the governing documents
- **The order's segment:** `sales_orders` has no segment. J1 reads it from the opportunity's pipeline and snapshots it on the project (question 1).
- **Who records arrival:** the dispatch machine's note leaves it to the workshop. Phase 3 gave it to `inventory.dispatch.write` (question 7 there), and F3 adds `inventory.dispatch.arrive` for the engineer's own job.
- **Crews and material issues:** DATABASE names `crew_id` and the `material_issues` sync collection but plans no tables. J5 adds `crews` and `crew_members`, and F3 makes `material_issues` a view over the ledger's issues to the engineer's dispatches.
- **Leave before Phase 5:** the board's conflict check needs leave. J5's `unavailability` serves it and Phase 5's approved leave writes into it (§2).
- **WhatsApp subjects:** the milestone sends allow only `quote` and `sales_order`. J9 widens the check to `project`.
- **Push:** FCM needs a Firebase project in the group's name. F5 builds the adapter off until it exists.
