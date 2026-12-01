# G7 The go-live pack (Phase 7)

| | |
|---|---|
| Branch | `feat/g7-go-live` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304), the brief only. **Built last, once every other engineering slice of Phases 3 to 7 has merged, the exit packs G3 to G6 included** (point 0): the lead merges `main` into this branch by a merge commit before the build lane opens |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): one counts-only definer and its page, a script that makes anonymised copies of the client's files, the cutover and go-live documents |
| Usage | brief drafted by seat 3 (brief lane 301), Opus 5.5 at high, 01-12-2026 15:10 UTC |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens last, once every other slice of the push has merged |

## Brief
Build G7 of [phase7 §3](../../03-roadmap-appendix/phase7.md#3-slices) and the G7 line of [§4](../../03-roadmap-appendix/phase7.md#4-slices-in-detail): a cutover rehearsal from the client's export, the count reconciliation, the go/no-go checklist with each live item of Phases 1 to 6, and `currentPhase` closed. It closes the engineering items of [ROADMAP §9](../../03-roadmap.md#9-phase-7--hardening--rollout-45-weeks)'s exit gate ("go-live sign-off by the Executives; open findings closed or accepted in writing"). It also prepares the three Phase 1 gate items the owner moved to Phase 7 on 13-11-2026 ([ROADMAP §3](../../03-roadmap.md#3-phase-1--mvp-1214-weeks)): the two-week parallel run, the migration counts reconciled and UAT sign-off per role.

**Engineering items only.** Everything the client's people, the CA, the legal adviser, the vendor accounts and the owner's production steps must do is the rollout of [§5](../../03-roadmap-appendix/phase7.md#5-the-rollout). G7 lists those as numbered steps against [exit-gate-actions](../../13-client-packs/exit-gate-actions.md) and [client-actions](../../13-client-packs/client-actions.md) (point 12) and runs none of them.

Sources:
- phase7 §1, the decisions of §2 (questions 1 to 5, each as recommended), §4's G7 line, §5 and §6;
- [BLUEPRINT §12](../../01-blueprint.md#12-reliability--operations) (the runbooks, the recovery targets, the onboarding guide), [§15](../../01-blueprint.md#15-rollout--change-management) (pilots, training, UAT, the feedback triage), [§17](../../01-blueprint.md#17-verification-strategy) ("Before go-live: restore drill and Tally connector catch-up test") and [§18](../../01-blueprint.md#18-risk-register) risks 7, 8 and 10;
- PRD IMP-02, NFR-03 and NFR-13;
- [cutover](../../runbooks/cutover.md), [parallel-run](../../13-client-packs/parallel-run.md), the UAT packs in `docs/13-client-packs/uat/`, [INCIDENTS](../../runbooks/incidents.md), [DEPLOY §1 and §2](../../runbooks/deploy.md);
- the run files of every slice on `main`.

Follow [AGENTS §5](../../../AGENTS.md#5-domain-commands) for the query and [AGENTS §6](../../../AGENTS.md#6-database-changes) for the definer's migration.

**Needs, and what G7 reads from each.** Read each run file on `main` once it has merged. Where a merged slice named a thing differently from its brief, use the merged name and say so in the report.
- **G3, G4, G5 and G6** (`feat/g3-phase3-exit` to `feat/g6-phase6-exit`, briefed, each built last in its phase): their sections of exit-gate-actions (each phase's exit gate and final-phase checklist), their owner rows in exit-gate-actions §2, their INCIDENTS sections, and their Sentry rules in DEPLOY §1 step 8. G7's checklist links to their rows and copies none of them.
- **SR1 part two** (`feat/sr1-hardening`, in the merge queue) and **SR1-M1 and M3** (`feat/sr1-sessions-lockout`, briefed): the state of every SR1 finding, for the register of point 7; `asvs-l2.md`'s *After the queue*.
- **DP1** (`feat/dp1-privacy-rights`, in the merge queue): `privacy_incidents` and Admin › Privacy, the grievance contact per company, `/privacy`, and the four periods in `WORKSHOP_DEFAULTS.privacy`. The breach runbook of point 6 is built on these.
- **HP1** (`feat/hp1-help`, in the merge queue): the help registry (point 1's page gets a help file if the registry covers pages outside the menu), the role guides and the feedback button (points 5 and 12).
- **The rest of Phases 3 to 6** (the queue of 01-12-2026 and the slices briefed in the push): the files the cutover now carries (point 4), and the screens the UAT sheets name (point 5).
- **On `main` already:**
  - M1: `getImportReconciliation` and the job page's "What happened to each row" with its CSV, `cutover.md`, `parallel-run.md` and the seven UAT sheets;
  - G1: `qstashSchedules()` and the production configuration checks;
  - LT1: `load-test.md`, whose staging run waits for the owner;
  - DR1: `tools/ops/restore-drill.sh` and exit-gate action 20;
  - SR1 part one: `pentest-scope.md`;
  - the import kinds of `ImportKindSchema`: `leads`, `accounts`, `pin_codes`, `items`, `tally_masters`, `vendors`, `opening_stock` and `installed_base`;
  - `ALERT_NAMES`.

0. **What G7 waits for.** G7 sweeps the whole system, so it is built last (DECISIONS, 01-12-2026: the exit packs are built once their phase's features have merged; the gates are closed later by the owner's decision).
   - **CL1** waits for the client's answers. It is not waited for: the checklist lists CL1's row as waiting.
   - **A slice the push moves to the follow-on push (08 to 10-12-2026):** the lead may open G7's build without it. G7 then lists that slice's live steps from its run file as waiting, and the lead adds them at the slice's merge.

   (lead to confirm)

1. **The cutover counts (the count reconciliation).** Today the restore point of [cutover §2.2](../../runbooks/cutover.md#22-production-before-go-live-with-the-real-files) steps 2 and 8 reads its counts off Customers, Leads and Imports by eye, and those screens show only what the viewer may read. One page gives the whole count of a company, before and after.
   - **The definer:** `app.cutover_counts(p_entity_id uuid)` (`security definer`, `search_path = ''`, revoked from `public` and `readonly_reporter`). It returns one row per line, each a key and a number, for the company (for a table the group shares, such as the vendor master, the group's count, marked so):
     - customers known to it (`account_entities`);
     - leads, in total and per pipeline;
     - import jobs, by state;
     - dealer terms and dealer outstanding rows;
     - items, price lists and price list lines;
     - vendors;
     - bins, stock balance lines and serials by state;
     - employees;
     - projects, by state;
     - team members with a role in the company.

     It returns counts only: never an amount, a quantity, a name, a phone, a cost or a rate.
   - **Who may call it:** only a principal holding `imports.write` for that company: the Executive, and the General Manager of that company. These are the importer and the data owner of the cutover. The definer checks this in its body against the request context, as the other definers do, so every agent principal, `system:workers`, the voice session and `app_reader` are refused. The company setting being null also refuses.
   - **Why a definer:** a restore check must count every row of the company, whatever else the viewer may read. That is the whole reason for the definer and for counts only. **(lead to confirm: the alternative is a query under the viewer's own row security, which undercounts for a General Manager without `hr.*` or `finance.*`)**
   - **The query and the page:**
     - `getCutoverCounts` through `executeQuery`;
     - the page `/imports/counts`, with no menu entry and a link "Counts for the cutover" on Imports for holders;
     - one company at a time, from the viewer's companies;
     - the time it was read, in IST;
     - **Download as CSV**, written as `screens/import-reconciliation.ts` writes its CSV (a field never read as a formula);
     - a print of the sheet from a template in the print registry, always light, for the data owner to sign.

     `screenAccess()` guards the page. Every word goes in `en.json`.
   - **The runbook:** cutover §2.2 steps 2 and 8, the weekend's checkpoints of §3 and the go/no-go of §5 read this page and its CSV.
   - **Tests:**
     - in `packages/db/tests/security`: the role × company matrix (holders in their company only, another company refused), every agent principal, `system:workers` and the reader refused, a null company refused, and each count equal to a direct count on the fixtures;
     - in `packages/domain/tests`: the query's denied, wrong-company and happy-path tests, and a check of the DTO's keys against the list of lines, so no field holding money or a person can join it unseen;
     - `EXPLAIN (ANALYZE)` at LT1's seed volume, under NFR-01's 300 ms, in the report.
   - Add the definer to DATABASE §4.1's table of definers, with its `imports.write:entity` check, beside the import definers.
2. **Anonymised copies for the staging rehearsal** ([cutover §2.1](../../runbooks/cutover.md#21-staging-with-anonymised-copies) step 1, which today is done by hand).
   - **How it runs:** `packages/domain/scripts/anonymise-export.ts`, with `pnpm --filter @shakti/domain exec tsx scripts/anonymise-export.ts --map <map file> <file> … --out <folder>`. `exec` adds no `scripts` key, so this is not a checks change.
   - **Reading and writing:** it reads CSV or XLSX with the import's own parser (`packages/domain/src/imports/parse.ts`), and writes a CSV per file. The header, the column order and the row count are unchanged.
   - **The map:** every column of every file must be classified in the map file: keep, name, mobile, email, address, village, free text or drop. An unclassified column stops the run, and the message lists those columns.
   - **Replacement:**
     - **One key per run:** the replacement is deterministic within one run, across every file given to it, from a random key made at the start, held in memory and never written. So a number repeated in a file, or shared between the customers file and a leads file, stays repeated.
     - **A mobile:** becomes 10 digits starting 6 to 9. A value the import would refuse becomes a value it refuses for the same reason, so the refusals behave as the real file's do.
     - **A name:** becomes two words from a fixed list. An email becomes an address of the same shape at a domain under `.invalid`. A village comes from a fixed list.
     - **Kept as they are:** PIN codes and the pipeline, source and company columns, because the import's matching needs them and a PIN alone names no one.

     **(lead to confirm the kept columns)**
   - **Aadhaar never:** a column holding Aadhaar numbers is dropped whole, and a number inside another cell keeps only its last four digits, as `withoutIdentityNumbers` does for an import.
   - **Safety:** it runs offline, prints counts only and never a value, and refuses to write over a file it reads.
   - **Tests:**
     - the row and column counts are equal;
     - no original value of a replaced column appears anywhere in the output (a substring search);
     - repeats are kept across two files;
     - a refused mobile stays refused;
     - an unclassified column stops the run;
     - an Aadhaar column is dropped;
     - an XLSX file is read.
   - cutover §2.1 step 1 names the script and the map file. The cutover lead runs it from the group's folder and keeps no copy afterwards.
3. **The rehearsal, the engineering part.** The design's rehearsal on staging "from the client's export" needs the export, and the client has not sent it ([client-actions](../../13-client-packs/client-actions.md) 8). So G7 proves the runbook end to end on synthetic files, locally. The staging and production rehearsals stay the cutover lead's and the owner's (point 12).
   - **The journey,** `apps/web/e2e/cutover.spec.ts`, with a General Manager as the importer and the Executive as the data owner, in one company:
     - read the counts page before;
     - import a small customers file and two callers' leads files, made in the spec with the anonymised shapes, through the four steps;
     - each import's "What happened to each row" adds up to its file's rows (cutover §4);
     - **Move all leads** to each caller, until none is left with the importer;
     - read the counts page after: it shows exactly the rows added.

     With axe, and light, dark and phone pictures of the counts page.
   - **The volume:** no new measure. The time plan of cutover §1 and §3 cites `import-scale.md` and LT1's import scenario. **(lead to confirm)**
   - **The record:** a new page `cutover-rehearsal.md` in `docs/04-architecture-appendix/`, with a row in that folder's readme, holding:
     - the local run (the journey's steps and counts);
     - a section for the staging rehearsal and one for the production rehearsal, each with the columns the cutover lead fills in: file, rows, added, not added by reason, time, and the counts before and after.
4. **The cutover for the whole system.** `cutover.md` was written for Phase 1's files. Extend it by hand, in targeted lines and rows:
   - **§1's file list and §3's weekend order** gain the files Phases 3 to 5 brought, in the order their dependencies need:
     1. items (`items`), then vendors (`vendors`);
     2. the Tally masters (`tally_masters`) where used;
     3. customers (`accounts`), then leads;
     4. each hub's bins, then its opening stock from the client's count (`opening_stock`, one batch per company);
     5. the installed base (`installed_base`);
     6. employees, shifts, leave and holidays, on their screens;
     7. dealer credit: entered by hand, or from Tally once TC3's dealer outstanding takes over (say which applies at go-live);
     8. the Tally connector's first sync and its catch-up (BLUEPRINT §17);
     9. the engineers' phones (G4's rollout).

     Each step gets its count check, its sample of 20 and who checks it: the Inventory Manager for stock, HR for employees, Accounts for Tally.
   - **§1's "Two days before"** gains these checks:
     - point-in-time recovery bought, and the last restore drill passed (exit-gate action 20);
     - the connector's catch-up test passed on the office PC (G5's row);
     - production's schedules complete (point 9);
     - the Sentry rules of Phases 2 to 6 made;
     - each agent in the mode the Executive chose (Shadow at go-live unless promoted).
   - **§5's go/no-go** gains the new files' checkpoints.
   - **Where the BOS has no import a cutover needs** (projects already running, open quotes and orders), say plainly what staff do: enter them on the screen in the first days of the parallel run. List each one in the report as a gap for the lead. Never build an import here. **(lead to confirm)**
   - **`parallel-run.md` §1** gains rows for:
     - stock: a sample of bins against the count sheet;
     - purchase orders and dispatches;
     - payments matched with Tally (TC3);
     - attendance.

     **(lead to confirm)**
5. **UAT sheets for every role** (the Phase 1 gate's "UAT sign-off per role", moved to Phase 7; BLUEPRINT §15). Written in the form of `docs/13-client-packs/uat/*.md`:
   - **New sheets** for the Inventory Manager, the Project Manager, the Field Engineer (the field app and the web) and the HR Admin.
   - **The seven existing sheets** gain the steps Phases 2 to 6 gave that role. For example: click-to-dial and WhatsApp threads for callers; the Agent Inbox; dispatch and stock counts for the Store Manager; payments and the reconciliation queue for Accounts; reports, promotions and Voice for the Executive.
   - **Every step must exist on `main` at the build:** each names a screen or button that exists there (read `nav.ts` and `en.json`). Each uses test data. A feature that is off at go-live is left out, or marked so.
   - **The test:** every staff role of `ROLE_SEED` has a sheet. Put it beside HP1's help registry test. **(lead to confirm)**
   - **The training videos' script** (question 5: "the Hinglish training videos are the client's with the developer's script"). This is one script per role in `docs/13-client-packs/training/`, following the steps of the role's UAT sheet and guide, in Roman-script Hinglish as ADR 0014 allows for training videos, with no Devanagari. **(lead to confirm: in G7, or a slice of its own once the screens are final)**
6. **Runbooks** (BLUEPRINT §12):
   - **"A personal data breach"** is the last runbook BLUEPRINT §12 names. SECURITY §5's breach line names a runbook that nobody wrote. Write it in the form of INCIDENTS §13 to §18:
     - how it shows, and who acts (the Executive, the developer on call, the grievance officer);
     - contain the breach (with §5, "A secret leaked", where a key is involved);
     - assess it, and record it in DP1's register (Admin › Privacy);
     - tell the Board and the people affected within DP1's named periods. Write those periods as pending legal advice, never as the law's numbers;
     - what staff and customers see meanwhile;
     - how to check it is closed.

     Number it after the last section on `main` at the build, and update the contents line.
   - **The map of BLUEPRINT §12's runbooks:** in the go-live checklist of point 8, each runbook BLUEPRINT §12 names, with its INCIDENTS section on `main`: Tally connector offline (G5), the e-way bill portal (G3), and the others. A runbook with no section is a finding in the report.
7. **The register of open findings** (the gate's "open findings closed or accepted in writing"). Write `open-findings.md` (new, in `docs/14-reviews/`) as a living page, with a row in the reviews readme marked "Living". It has one row per finding not closed on `main` at the build:
   - SR1's M and L findings and part two's;
   - the items each slice review left open (each run file's Review section, and STATUS's open follow-ups that are defects, such as `app.file_is_sensitive()` without a company filter);
   - the 2026-10 audit's open items;
   - the accepted advisories and Dependabot's alerts;
   - LT1's misses against NFR-01;
   - the pentest's findings, a section that stays empty until the auditor reports.

   **Columns:** id, source (a link), severity, what it is, state (fixed in #n; open, with the slice that fixes it; or proposed for acceptance, with the reason) and "accepted in writing". That last column is filled only from an owner's DECISIONS row, and G7 fills none.

   **A high finding open at the build:** stop and push `report: g7-go-live blocked`.

   **(lead to confirm the place: this page, or a section of exit-gate-actions)**
8. **The go-live checklist in [exit-gate-actions](../../13-client-packs/exit-gate-actions.md):** sections after the last one on `main` (G3 to G6's), and the contents line and opening paragraph updated.
   - **"Phase 7 exit gate":** each item in two parts, an engineering part met only with evidence on `main` (test files and counts) and a people's part, which is what waits. The items are:
     - ROADMAP §9's two items;
     - Phase 1's three moved items;
     - phase7 §1's "Needs the client's people" list.
   - **"Go-live checklist":** one row per live item, in four stages:
     - **(A)** before the cutover weekend;
     - **(B)** the weekend's go/no-go (cutover §5);
     - **(C)** the parallel run's exit (parallel-run §4);
     - **(D)** the Executives' sign-off, which is the gate.

     Items that need not come before go-live are a fifth group, "after go-live": each Automatic promotion, Voice Command and the shadow reviews.
   - **Each row:** the item, the phase and slice, the stage, what it needs, who acts, its state, and where its result is recorded. Each row links to its phase section's row, or to its §2 or client-actions number, and copies no text.
   - **The rows:**
     - Phase 1: the parallel run, the counts, UAT per role, and ⌘K on real data;
     - Phase 2: §7;
     - Phases 3 to 6: G3 to G6's final-phase sections;
     - Phase 7: LT1's staging run, DR1's scratch drill and point-in-time recovery, the pentest and its findings, DP1's periods, privacy notice and grievance officer, HP1's guides handed out and the training videos, CL1's answers applied, the two rehearsals, the weekend, the parallel run and the sign-off.

     G7 proposes each row's stage. The owner decides it. **(lead to confirm)**
   - **Client-actions §4, the sign-off record,** gains rows for: UAT per role, the weekend's go/no-go, the parallel run's exit, the open findings accepted, and the go-live sign-off.
9. **Go-live guards:** tests, so that production's steps cannot fall behind the code. Put them in `apps/web/src/go-live-docs.test.ts`, reading the Markdown. A failure names the missing entry. **(lead to confirm)**
   - Every schedule id of `qstashSchedules('production', …)` is named in DEPLOY §2 step 6. Correct the step's list: today it lacks `reservation-scan`, `payment-reminders`, `procurement-reorder` and the later slices' schedules.
   - Every `ALERT_NAMES` entry is in the filter of one rule of DEPLOY §1 step 8.
10. **The developer's onboarding guide** (PRD NFR-13, BLUEPRINT §12 and risk 10, ROADMAP §9's scope). No slice of phase7 §3 holds it, and the traceability row of NFR-13 is empty. Write `onboarding.md` (new, in `docs/runbooks/`): a new developer's first week. It covers the accounts to be invited to (`accounts.md`), the PC set-up (`tools/pc-setup`), the local database, the read order of `00-start-here.md`, a first slice from a run file, and how a release reaches production. Link to each document, and repeat none. Add a row in `00-start-here.md`. The lead adds the line in CLAUDE.md's documentation map. **(lead to confirm: in G7, or the gap reported)**
11. **`currentPhase` and the documents:**
    - **`currentPhase`:** G7 does not edit `.claude/`. The lead moves `currentPhase` as each phase closes. At Phase 7's gate the owner's sign-off closes the roadmap, recorded in DECISIONS, and `currentPhase` stays 7: there is no Phase 8, and the hook reads a number. Write this in the "Phase 7 exit gate" section. **(lead to confirm: the alternative is a one-line change to the hook so it prints that the roadmap is complete, which the lead makes)**
    - **PRD §8:** IMP-02's row gains G7's evidence, and NFR-13's names the guide.
    - **phase7:** a "Built (G7)" record in §4, and §6's gaps updated in single lines.
    - **Not yours to change:** ROADMAP, STATUS, CHANGELOG, DECISIONS, the workshop pack and checklist answers. The client's questions go in your report for the lead.
12. **The people's steps, numbered** (the lead's note). G7 runs none of them. Write each into exit-gate-actions §2 (the owner, the CA, the legal adviser, the vendors) or into client-actions (the group's people, in business words, by role and never by name), with its state:
    - reuse the existing row where there is one, and cite its number;
    - add a row where there is not.

    The lead adds them to STATUS.

    **A. The owner's production steps** (exit-gate-actions §2):
    1. Action 19: the backup stack updated and one build started. Before it, AWS's answer on the CodeBuild limit (STATUS, *Production's last steps*).
    2. Buy point-in-time recovery for production (question 2, decided (a)). This is a new row.
    3. Action 20: the restore drill on a scratch project, then on a project restored to a time.
    4. Each production release by *Release to production* ([DEPLOY §2](../../runbooks/deploy.md#2-every-deploy) step 10). Before each, #339's three indexes and any other concurrent index, built by hand ([DEPLOY §3](../../runbooks/deploy.md#3-a-migration-that-builds-an-index-concurrently)).
    5. Production's QStash schedules, every id of point 9.
    6. The Sentry rules: Phase 2's (STATUS), and Phases 3 to 6's (G3 to G6's rows), with each set of thresholds confirmed.
    7. Production's values for the live features:
       - the webhook receiver's password, `DATABASE_URL_WEBHOOKS` and each vendor's secret (P5, phase 2 question 13);
       - the field app's key pair (F5), and Firebase and the map tiles (G4's steps);
       - the connector's release signing environment and tag ruleset (TC4);
       - the repository secrets `ANTHROPIC_API_KEY` and `SENTRY_DSN` (G6);
       - the agents' daily limits on production.
    8. SR1-M4 on a PC day: production's direct database port closed, the pooler only, SSL required.
    9. Action 18's six checks validated on dev and staging, then on production after the release that carries them.
    10. The three files stacks' change sets (#236).
    11. LT1's staging run: the go-ahead, the load-test environment and its secret, and staging's compute raised for the run and lowered after (question 1).
    12. The external pentest (question 3): a CERT-In empanelled auditor, chosen and paid by the owner after SR1's fixes merge, given `pentest-scope.md` and the staging accounts; the findings go to point 7's register.
    13. GitHub's secret scanning with push protection; the repository public or private, decided with the group (STATUS), with what a private repository changes in the build gate.
    14. The settings left off until a decision: `WHATSAPP_MEDIA_ORPHAN_SWEEP` and `WHATSAPP_MEDIA_RETENTION`, `CALL_TRANSCRIBE`, `KNOWLEDGE_TRANSCRIBE` and `schedule_map`, each as STATUS gives it.
    15. Each open finding of point 7, accepted in writing or sent to a slice (a DECISIONS row).
    16. The rehearsals' hosted steps:
        - the go-ahead for the anonymised rows on staging;
        - for the production rehearsal (cutover §2.2): the QStash schedules paused and started again, the copy started by hand, and the restore.
    17. Each company's people invited (Admin › Team members), with an importer per company, and the Executives' authenticators enrolled.

    **B. Vendor accounts**, with their existing rows: exit-gate-actions 3, 4, 12, 14 and 15; client-actions 13 to 18 and 22.
    1. DLT registration and the 140- and 160-series numbers in Exotel, and the do-not-disturb scrub service.
    2. Meta business verification, a WhatsApp number per company and the templates; Meta's App Review for Lead Ads; Google's lead forms.
    3. LiveKit Cloud in India, and the speech vendor's data terms.
    4. An Expo organisation, a Google Play developer account and a Firebase project (G4's steps 3 to 6); the map tiles vendor.
    5. The vendor quote letters.
    6. The label printer, its label stock and the scanners.
    7. The pentest auditor (A12).

    **C. The CA** (exit-gate-actions 13, client-actions 2), and **the legal adviser**:
    1. The CA:
       - ADR 0007's golden set with the past invoices, and the rounding and 70:30 questions;
       - the retention periods: FIN-2 and FIN-3, the 24 months for unqualified leads, `voice_sessions`, and three years for WhatsApp media;
       - STOCK-2's cost method, and FN4's first month-end valuation;
       - the tax on a purchase from an unregistered vendor;
       - one month of HR4's export.
    2. The legal adviser:
       - DP1's four periods and the privacy notice;
       - LAW-1 to LAW-3 (the consent wording and the recording notice);
       - E1's finding 7: a verbal consent and the do-not-disturb list.

    **D. The group's people** (client-actions). The existing rows are 1, 1a, 3 to 9, 11, 12, 19, 20 and 21. New rows:
    1. The questions of [phase3 §12](../../03-roadmap-appendix/phase3.md#12-questions-for-the-client-final-phase), [phase4 §12](../../03-roadmap-appendix/phase4.md#12-questions-for-the-client-final-phase) and [phase5 §12](../../03-roadmap-appendix/phase5.md#12-questions-for-the-client-final-phase). Those designs say they "join client-actions when the final phase is planned", and G7 is that plan.
    2. The open questions STATUS holds for the client's list.
    3. The physical stock audit at both sites (Phase 3's gate).
    4. The pilot with 2 to 3 engineers for two weeks (Phase 4's gate).
    5. One month reconciled with Tally by Accounts for all four companies (Phase 5's gate).
    6. Phase 6:
       - the shadow reviews and each promotion's sign-off;
       - the SLA days;
       - the cash floor per company;
       - Voice Command tried by the Executives.
    7. A grievance officer named for each company (DP1).
    8. The cutover's people named by role: the data owner, the sales head, Accounts, each company's General Manager and an importer. Then the weekend's date, and the files four weeks before it.
    9. The UAT testers per role, and their signed sheets.
    10. The pilots per role (BLUEPRINT §15: 2 callers, then the whole team; 2 to 3 engineers, then every engineer).
    11. The training videos, recorded from the script of point 5.
    12. The weekly triage of feedback for the first 8 weeks (HP1's button).
    13. The parallel run's run owner and a checker per company.
    14. The Executives' go-live sign-off.

**Early check (Tier B):** once these are committed, write a short report, push `report: g7-go-live early check` and stop:
- point 1's migration, definer, query and DTO, with their tests;
- point 2's script and its tests;
- point 9's tests.

The tests to commit first:
- **The counts:** the counts are callable only with `imports.write` in that company. Every agent, `system:workers`, the reader and a null company are refused. Each count equals a direct count. No line holds an amount, a quantity, a name or a phone.
- **The anonymised copies:** no original value survives in the copy, repeats are kept across files, a refused mobile stays refused, and an unclassified column stops the run.
- **The guards:** each fails on a schedule or alert missing from DEPLOY.

The lead reads the definer's diff before the page, the journey and the documents.

Files owned:
- the migration with `app.cutover_counts()`; `getCutoverCounts` and its DTO and tests; `apps/web/src/app/(bos)/imports/counts/` and its link on Imports; the counts sheet's print template; their `en.json` keys;
- `packages/domain/scripts/anonymise-export.ts` and its test;
- `apps/web/e2e/cutover.spec.ts`; `apps/web/src/go-live-docs.test.ts`; the UAT sheets' test, if confirmed;
- `docs/runbooks/cutover.md`, `docs/13-client-packs/parallel-run.md`, `docs/13-client-packs/uat/`, `docs/13-client-packs/training/` (if confirmed);
- `cutover-rehearsal.md` (new, in `docs/04-architecture-appendix/`) and its readme row; `open-findings.md` (new, in `docs/14-reviews/`) and its readme row;
- the breach section of INCIDENTS; the new sections and rows of exit-gate-actions; the new rows of client-actions; DEPLOY §2 step 6's list;
- `onboarding.md` (new, in `docs/runbooks/`; if confirmed) and its row in `00-start-here.md`;
- the lines of point 11 in the PRD and phase7, and the definer's row in DATABASE §4.1.

Do not touch:
- the import commands, the import kinds and the import wizard (G7 adds no import);
- G3 to G6's sections of INCIDENTS and exit-gate-actions, and their DEPLOY rules (link to them);
- DP1's register and commands, HP1's registry and guides, and DR1's and LT1's scripts (name them);
- any hosted setting, and the GitHub workflows;
- `.claude/`, CLAUDE.md, ROADMAP, STATUS, CHANGELOG, DECISIONS, the workshop pack and checklist answers.

Review checklist:
- **The counts:** complete for the company whatever the viewer reads; counts only; `imports.write` in that company only; fail closed; `EXPLAIN (ANALYZE)` in the report.
- **The anonymised copies:** no original value of a replaced column survives; shapes, repeats and refusals kept; Aadhaar never; offline; no value printed.
- **The runbooks and sheets:** every step of `cutover.md`, the UAT sheets and the breach runbook names a screen, button, command or setting that exists on `main`; the journey walks the cutover's steps.
- **The go-live checklist:** every live item of Phases 1 to 7 appears once, linked to its source row, with who acts and its stage; no item claims evidence that is not on `main`.
- **The open findings:** every open finding is listed; G7 accepts none.
- **The people's steps:** client-actions is in business words, with roles and not names; no invented client data (no date, name, period, price or target).
- **The guards:** each fails on a missing schedule or alert.
- **Nothing hosted:** no hosted setting changed; `currentPhase` unchanged.

**For the owner (the lead forwards):** point 12's steps A and B, the stage proposed for each row of point 8, and the open findings of point 7, each to be accepted or sent to a slice.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`), or the lead's session. Your lane gives you a worktree of this branch with its own Postgres and app port, and its prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `python3 tools/integration/check-doc-links.py` when you touched a document;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: g7-go-live <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: g7-go-live blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; every slice ahead of you moves it on). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:**
  - a live vendor or hosted call in a test;
  - a run of the anonymising script on a real file;
  - a `package.json` script change, a new package or a lockfile edit;
  - an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order; every one must merge before G7's build):**
- `f4-attendance-expenses`: attendance and expenses;
- `j6-qc-costs`: QC and labour cost lines;
- `tc3-reconciliation`: payment reconciliation and dealer outstanding from Tally;
- `d2-dispatch`: dispatch and the e-way bill gate;
- `tc4-connector-updates`: connector updates and the outage rehearsal;
- `j9-visit-booking`: visit booking;
- `hp1-help`: help, feedback and the role guides (point 1's page needs its help file if the registry covers it);
- `au1-autonomy`: promotion, Automatic, demotion, evals and traces;
- `dp1-privacy-rights`: privacy rights, incidents and the grievance contact, **which point 6 builds on**;
- `j4-subsidy`: subsidy;
- `j7-whatsapp-documents`: WhatsApp documents;
- `sr1-hardening`: SR1 part two, **whose findings point 7 lists**;
- `chore/chromium-158`: `@sparticuz/chromium` 158 (no run file).

The slices briefed in the same push are built before G7 too: Phase 3's H4 and R2; Phase 4's J8, J10, J11, F3 and F5; Phase 5's FN5, FN6, HR2, HR3 and HR4; Phase 6's RP1a, RP1b, AG1, AG2, AG3 and VC1; Phase 7's `sr1-sessions-lockout`; the menu-budget slice (`fix/shell-menu-budget`); and the exit packs G3 to G6, **whose sections G7's checklist links to**. Number your INCIDENTS and exit-gate-actions sections after whatever they add; the lead renumbers at the merge. CL1 waits for the client's answers and is not waited for (point 0).

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `WORKSHOP_DEFAULTS` and `ALERT_NAMES`;
- the permission catalogue and seed, the event catalogue and worker registry;
- `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list;
- `nav.ts`, the help registry, `tools/copy-lint/copy-lint.config.json`'s button keys, `turbo.json` and `.env.example`.

## Report

## Review
