# Backend and product design: Phase 7 (Hardening and rollout)

Date: 27-11-2026. Status: approved by the owner on 27-11-2026, with every question of §2 decided as the recommended option. In the push's scope (DECISIONS, 27-11-2026) its engineering is built in the second push; its rollout needs the client's people. Governing documents: BLUEPRINT §7.5, §12, §15, §17, §18; ROADMAP §9 and §11; PRD NFR-01 to NFR-03; DATABASE §7 and §10; SECURITY §5, §9 and §11; `docs/runbooks/cutover.md`, `incidents.md`; `docs/13-client-packs/parallel-run.md`, `exit-gate-actions.md`.

**Contents:** [1. Scope](#1-scope) · [2. Decisions for the owner](#2-decisions-for-the-owner) · [3. Slices](#3-slices) · [4. Slices in detail](#4-slices-in-detail) · [5. The rollout](#5-the-rollout) · [6. Gaps and conflicts](#6-gaps-and-conflicts-in-the-governing-documents)

## 1. Scope
**What exists:** single-process spikes for lists, imports and hot reads (`docs/04-architecture-appendix/lists.md`, `hot-reads.md`), with the hosted stack and concurrent users still to measure; the audits of September and October in `docs/14-reviews/`; 6-hourly `pg_dump` copies to an object-locked bucket by CodeBuild (no copy yet: the CodeBuild limit is 0) and Supabase's daily backups, with a seven-step restore drill never run; consent recording and withdrawal, the retention anonymisation and Aadhaar masking; the cutover runbook and the parallel-run pack; UAT checklists per role.

**In Phase 7:** a load test at 10,000 leads a day and 100 concurrent users (5× the expected volume) on staging; an internal security review to OWASP ASVS level 2 with its fixes, and the scope pack for an external pentest; the restore drill as a tested script; the DPDP rights requests (access, correction, erasure), the privacy incident register and the grievance contact; in-app help, a feedback button and a one-page guide per role; the go-live pack (cutover rehearsal, go/no-go).

**Needs the client's people or the owner:** the external pentest; the training videos; the cutover weekend; the two-week parallel run; UAT sign-off per role; the go-live sign-off (the exit gate); every live item earlier phases moved here.

## 2. Decisions for the owner
1. **Load testing** (LT1). **Decided: (a)** k6 (open source) in a workflow started by hand against staging, with a seeded staging copy at the target volume; staging's Supabase compute raised to production's size for the run and lowered after (a cost for the hours it runs: the owner's yes before each run). (b) Locally only.
2. **The recovery point** (DR1). The PRD (NFR-03) and BLUEPRINT §12 promise RPO ≤ 5 minutes; DATABASE §10 records production without point-in-time recovery, about 6 hours. **Decided: (a)** buy Supabase's point-in-time recovery for production before go-live (a monthly cost, the owner's), and the drill covers both paths. (b) Accept about 6 hours, and amend NFR-03 and BLUEPRINT §12 by the owner's decision.
3. **The external pentest** (SR1). **Decided: (a)** a CERT-In empanelled auditor, chosen and paid by the owner, after SR1's fixes merge; the lead writes the scope pack and answers findings in a slice of their own.
4. **DPDP rights** (DP1). **Decided: (a)** a rights request register (kind, person, received, due by a named default pending legal advice, state); access answered by an export of the person's data, correction through the existing commands, erasure by the anonymisation path where no law requires keeping the record; the grievance officer named by the client and shown on the privacy notice and the landing page.
5. **Help** (HP1). **Decided: (a)** a help panel per screen from Markdown in the repository (English, the §11 copy rules, linted), a feedback button filing to the Executive's inbox, and a printable one-page guide per role; the Hinglish training videos are the client's with the developer's script.

## 3. Slices
| Slice | Needs | Tier | Requirements |
|---|---|---|---|
| LT1 Load test harness and the staging run | — | B | NFR-01, NFR-02 |
| SR1 Internal security review (ASVS L2) and fixes, pentest scope pack | — | A | BLUEPRINT §17, SECURITY §9, §11 |
| DR1 The restore drill as a script, and its first run | the CodeBuild limit, question 2 | A | NFR-03, DATABASE §10 |
| DP1 DPDP rights requests, incidents and the grievance contact | — | A | BLUEPRINT §7.5, SECURITY §5 |
| HP1 In-app help, feedback and the guides per role | — | C | BLUEPRINT §15 |
| CL1 The client's answers applied | the answers | A | the checklist answers' slice (DECISIONS, 02-11-2026) |
| G7 The go-live pack | all | B | ROADMAP §9's exit gate |
| ND1 to ND6 The new deployment on stack A | the owner's choice of stack, 19-12-2026 | A | [new-deployment](new-deployment.md) |

## 4. Slices in detail
- **LT1:** scenarios for ingestion (10,000 leads a day with bursts), callers working queues (100 users), quote and order creation, imports, ⌘K; thresholds from NFR-01 as k6 checks; results recorded in `docs/04-architecture-appendix/` per run; regressions found become fixes in this slice or follow-ups.
- **SR1:** the ASVS L2 checklist walked over every route, command and worker with evidence; the deferred items of SECURITY §9 and §11; dependency and secret scans; findings fixed by severity; the pentest scope pack (environments, roles, test accounts on staging, out-of-scope, rules of engagement).
- **DR1:** a script `restore-drill.sh` in `tools/ops/` restoring the newest copy into a scratch Supabase project or a local Postgres, verifying row counts and `db:verify`, timing it against RTO; run once per quarter by a scheduled reminder; INCIDENTS §6 updated from the first run.
- **DP1:** `privacy_requests` and `privacy_incidents` (planned in DATABASE §7), commands to log, export, correct and erase, each audited, with due dates; the data export as a ZIP of the person's records masked as the screens mask; the grievance contact in Settings, the privacy notice and the landing page. **Built (DP1):** the tables `privacy_requests`, `privacy_incidents` and `privacy_contacts`; the `privacy_request` machine and its commands (log, start, answer, refuse, export, erase), the incident commands and the grievance contact; the export worker and the hourly removal of expired copies; Admin › Privacy (the register, a case's page, the incidents, the grievance officer); the public privacy notice linked from the landing and sign-in pages. The four periods are named defaults pending legal advice (`WORKSHOP_DEFAULTS.privacy`), and the notice's text awaits the client's legal review. **Built (DP1b):** the privacy register (`PRIVACY_COVERAGE`), one entry per table and file purpose, and its guard; the erasure and the copy extended to the records of the modules merged after DP1 (field jobs, job costs, papers, visits, subsidy, dispatch, reconciliation, attendance, expenses and incentives), through four helper definers; the copy's new parts (site surveys, site photos, signatures, papers, visits, subsidy, deliveries; a staff member's attendance, expense claims and incentives); the privacy notice's lines on field photos, signatures and check-in places, awaiting the same legal review.
- **HP1:** a help registry per route; the panel; the feedback command; the guides rendered by the print templates.
- **CL1:** each answered checklist question applied as its own change to the workshop defaults or data, with its record.
- **G7:** a cutover rehearsal on staging from the client's export (`cutover.md` §2), the count reconciliation, the go/no-go checklist with each live item of Phases 1 to 6, and `currentPhase` closed.

**Built (HP1):**
- Help in Markdown in the repository, one file per screen of the menu under `apps/web/help/` (`<menu id>.md`) and `general.md` for a screen outside it; the registry (`apps/web/src/help/registry.ts`) maps a path to the longest matching menu item, and a test fails when a menu item has no file or a file falls outside the subset. Screens added later bring their help file in their own slice.
- A fixed Markdown subset (`#` to `###` headings, paragraphs, `-` and `1.` lists, `**bold**`, links only to screens of the menu) read on the server into blocks (`apps/web/src/help/markdown.ts`) and drawn as React elements, never an HTML string; anything outside the subset is plain text and fails the test. The copy lint checks every help file (`markdownDirs` in `tools/copy-lint/copy-lint.config.json`).
- Help in the top bar and the `?` key open a panel from the right with the screen's help, the role's one-page guide and a feedback form; a screen whose own `?` does something else keeps it (`SCREENS_WITH_OWN_HELP_KEY` in `apps/web/src/screens/help.ts`: Converting's list of keys), and Help stays on its button there.
- `help.feedback.submit` (`profile.write`, people only, at most `WORKSHOP_DEFAULTS.help.feedbackPerDay` (10) a person a day, else `feedback_daily_limit`): the table `help_feedback` (DATABASE §6.10), read only with the new `help.feedback.read` (the Executive's); its audit row, input included (`auditInput`), records the screen and the length, never the words; the event `help.feedback.submitted` brings the notify worker, which tells the company's Executives with the notice `feedback_received` (`app.notice_feedback_people()`), whose words, screen and sender show in the notification centre.
- Seven one-page guides (tele-caller, sales, store, accounts, project, General Manager, Executive) under `apps/web/help/guides/` (`GUIDES` and `ROLE_GUIDES` in the contracts), each linking only to screens every role it serves can open, or naming the role a line is for. A person asks for their own role's guide from the panel (`help.guide.request`, HR Admin has none): the render worker prints it light through the guide template, as it prints a quotation (ADR 0009, the document type `role_guide` whose version names the guide), and stores it as a `role_guide` file, read by anyone of the company, which the panel waits for and opens. The journeys print each and count one page.

## 5. The rollout
As BLUEPRINT §15 and ROADMAP §11: pilots per role, training, UAT per role, the cutover weekend, the two-week parallel run with the legacy sheets (`parallel-run.md`), go-live sign-off by the Executives, and production releases only by the owner (`release.yml`).

## 6. Gaps and conflicts in the governing documents
The recovery point (question 2); the grievance officer is named nowhere; NFR-02 has no test in the traceability table; the training plan exists only as BLUEPRINT §15's lines.
