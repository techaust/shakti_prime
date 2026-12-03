# J10 DISCOM packs (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/j10-discom-packs` on GitHub, from `main` `31e56c06` (the brief only); the lead takes `main` into it once J4 has merged, before the build lane opens |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a worker, a machine effect, a new file purpose and definers over customer and site data |
| Usage | brief drafted 01-12-2026 14:20 UTC in the lead's cloud VM (a brief lane, worktree on Postgres 54334), Opus 5.5 at high; build lane to the early check 02-12-2026 09:50 to 11:25 UTC and lane 350 to done 11:40 to 13:20 UTC in the lead's cloud VM (worktree on Postgres 54333, app 3033), Opus 5.5 at high |
| State | done (02-12-2026): built with its screen, journeys and documents; waits for review |
| Next step | the build lane opens once D2 and J4 have merged; the builder takes main in by a merge commit first |

## Brief
Build [phase4 §8.3](../../03-roadmap-appendix/phase4.md#83-j10-discom-packs) as written, with question 4 (a): generic single-line diagram, earthing and structural-declaration templates, filled from the project's records with no field typed again (PRD PRJ-03's second criterion), until the client sends each DISCOM's format (§11, §12 question 7). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands), and the render worker's pattern in `apps/web/src/print/documents.ts` (ADR 0009). Points the design leaves to you, settled here:

**What it needs on `main` before the build:** J3 (merged, #329); J4 (queued, `feat/j4-subsidy`: the subsidy tables, the `subsidy-gate` machine with its `build_pack` effect marked for J10, the Subsidy tab); D2 (queued ahead of J4, `feat/d2-dispatch`: `dispatch_serials`, the installed serials). J8 (the serial's DCR certificate number) is not needed: print it if J8 is on `main` when you build, else leave a named follow-up for J8.

1. **Where a pack lives: a table of its own, `discom_packs`** (lead to confirm), not a J3 `documents` row. J3's documents are the customer's own papers through the masking path, with `filed_by_kind` person or classifier. Filing a generated PDF there would widen J3's kind and `filed_by_kind` checks, and put the company's own document among the customer's masked papers.
   - Columns: `id`, `entity_id`, `project_id`, `gate_id`, `gate` (the gate's key), `reason` (`submitted`, `resubmitted` or `prepared`), `state` (`preparing` or `ready`), `file_id` (null until ready), `requested_by`, `requested_at`, `ready_at`.
   - Keys: a composite foreign key to J4's gate with its project and company (`subsidy_gates`), and one to `files` with the company. An index on `(project_id, gate_id, requested_at desc)` serves the tab's list.
   - Each request is a new row, and earlier packs stay. A row changes only once, from `preparing` to `ready` with its file.
   - Row security forced. Read on `app_user` and `app_reader` exactly as J4's `subsidy_applications` is read (`projects.read` for the company, or `own` through `app.project_is_mine()`), so an engineer on the project opens the pack they sent.
   - No request role inserts or updates. Two definers write it, each checking its permission in the body, with `search_path = ''`, revoked from `public` and `readonly_reporter`, and listed in DATABASE §4.1:
     - `app.request_discom_pack(gate, reason)`: a person who writes the project (`projects.write`, `own` or wider), for a gate of a PM Surya Ghar flow that has not ended. It refuses an agent, the platform, a standard project, an ended flow (`discom_pack_flow_ended`) and another company.
     - `app.attach_discom_pack(entity, pack, file)`: the worker (`files.process:entity`). It takes only a ready `discom_pack_pdf` file of the pack's company, once; the same file again changes nothing.
   - The testing lists, a fixture row per company, a matrix rule, `NARROWER`, `enum-sync` for `reason` and `state`, and the retention list beside J1's projects (kept as the project is, `WORKSHOP_DEFAULTS.retention.projectYears`).
2. **The file:** a new rendered purpose, `discom_pack_pdf`, in:
   - `RENDERED_FILE_PURPOSES` and `files_purpose_check`;
   - `app.file_purpose_grant()`: write `files.process:entity`, no generic read.

   Both redefinitions carry every purpose of `main`'s latest when you build: D2, J6, F4 and HP1 each add or redefine one ahead of you in the queue. A policy `files_discom_pack_read` lets a caller read a ready file named by a pack they can read, so `openFile` (`apps/web/src/actions/files.ts`) opens it for the project's readers and nobody else (lead to confirm who reads).
3. **When a pack is built** (the machine's `build_pack`):
   - **On submit and resubmit:** `projects.subsidy.gate.submit` and `.resubmit` (J4's) each call J10's helper `requestDiscomPack(ctx, gate, reason)` in the same transaction, one line each in J4's `subsidy-gates.ts`. The helper calls the request definer and emits `print.document.requested` (`documentType` `discom_pack`, the pack's id, version 1).
     - Mark `build_pack` in use in `subsidy-gate.ts`, and add it to `resubmit` (lead to confirm): a returned gate goes again with corrected records, so it gets a fresh pack.
     - Run `machines:docs`. `print.document.requested` names the three commands in `emittedBy`.
   - **By hand:** `projects.subsidy.pack.prepare` (`projects.write`, `minScope` own, people only, input `{ entityId, gateId }` and nothing else, strict) prepares a pack for a gate at its project's stage, in any gate state (lead to confirm). This covers three cases:
     - a pack to send before the gate is recorded as sent;
     - a render that failed;
     - records corrected after the gate was sent.

     Audited with the gate and the reason; no value.
   - A failed render never undoes a gate's move: the gate's transaction only requests the pack.
4. **The render** (`DOCUMENT_TYPES.discom_pack` in `apps/web/src/print/documents.ts`):
   - `fileId` is the pack's id, so a repeated delivery records one file.
   - `load` reads `loadDiscomPackForPrint()`, which calls a new definer, `app.discom_pack_for_print(pack)`. The definer requires `files.process:entity`, reads the pack's company only, and returns strict JSON parsed by its contract, as `app.proforma_for_print()` does. The letterhead comes from `loadCompanyLetterhead()` (U2), never the bank account.
   - `attach` runs `projects.subsidy.pack.attach` (`files.process`, `minScope` entity, audited with no value), which calls the attach definer.
   - Expand kits in the definer the way J4's `app.subsidy_module_lines()` does; do not call or redefine J4's definer, which is for the project's readers, not the worker.
5. **What the pack prints, from records only.** Nothing comes from the command's input but ids.

   | What | From |
   |---|---|
   | The installer | the company's legal name, address, GSTIN, letterhead and logo |
   | The project | its number; the gate and when the pack was requested |
   | The customer and site | `accounts.name`; the project's `customer_sites` row (address, village, tehsil, district, PIN, state, and the coordinates where recorded) |
   | The connection | J4's application: DISCOM, consumer number, portal application number, sanctioned load (and whether it is locked) |
   | The system supplied | the order's lines with kits expanded, by category and `specs_json`. Solar modules: count, Wp, total kWp, make (item name), DCR flag, ALMM reference. Inverters: kW, phase. Structure: material, kWp. Cables: cores, size, conductor. Batteries. |
   | The system sized | the rooftop sizing the order's quote names (`quotes.sizing_id`): recommended kWp and module count, printed beside what was supplied (lead to confirm) |
   | The installed serials | the serials of the order's delivered dispatches (D2's `dispatch_serials`), by item. Before any delivery, the section says none are delivered yet. J8's DCR certificate number per serial once J8 is on `main`. |
   | The documents | the gate's stage's requirements (J3), each filed or missing, with the day it was filed |

   - **A fact the records lack** prints "Not recorded yet", as the proof page does. The cover lists every missing fact, so the person corrects the record and prepares again. A pack is never refused for a missing fact; J4's documents rule decides the submission (lead to confirm).
   - **Documents** are printed by their requirement's label only: never a document's content, image, number or last four digits, and a sensitive kind by label only. The pack is read by the project's readers, who may lack `documents.sensitive.read`. So no identity digit, not even the last four, appears on the pack, in its loader's output or in a log (lead to confirm).
   - **No money:** no price, rate, cost or value of any kind.
6. **The templates** (`apps/web/src/print/discom-pack-template.ts`, with a pure `apps/web/src/print/sld.ts`). One A4 PDF per pack, light, on the company's letterhead, in four parts, each starting a new page (lead to confirm one PDF rather than three):
   1. **The cover:** the facts above, what is not recorded yet, and the stage's documents.
   2. **The single-line diagram:** inline SVG drawn by a pure `singleLineDiagram(facts)`, unit-tested.
      - It runs from the array through the DC side, the inverter and the AC side to the net meter and the DISCOM's grid, with the earthing marks.
      - It draws only components and ratings the records name; no fuse, isolator or surge-protector rating is invented.
      - Colours come from the light print tokens only.
   3. **The earthing declaration:** the recorded facts, and no measured values, since none are recorded. A checklist item that records them comes with the client's format (§11).
   4. **The structural declaration:** the structure's material and capacity, and the array it carries.

   Every printed word is a `print.discomPack.*` key in `en.json` under the copy lint. The declarations state the recorded facts and one generic declaration sentence each; the lead reads their wording at review. The signatory block prints the company's name and "Authorised signatory" with lines for a signature, a name and a date in ink. No person is named, since who signs is the client's answer (§12 question 7).
7. **The screen:** in J4's Subsidy tab, each gate's card lists its packs, newest first.
   - Each pack shows when and why it was requested, by whom, and either Being prepared or Open the pack (`openFile`).
   - Prepare the pack is offered to whoever writes the project, at the gate's stage.
   - It is one line in J4's `subsidy-panel.tsx`, rendering J10's `components/projects/discom-packs.tsx`, loaded on demand so the project page stays within its JavaScript budget.
   - A pack being prepared is waited for as Q1's labels dialog waits for its sheet, with a time limit. After it, the tab says the pack is taking longer than usual and offers Prepare again.
   - No new page and no menu entry (lead to confirm).
8. **The read:** `listDiscomPacks(entityId, projectId)`, a strict DTO with the pack's id, gate, reason, state, request time, requester's name, ready time and file id. It runs through `executeQuery()` on both pools, with its `reader-parity` entry. `EXPLAIN (ANALYZE)` evidence under the policies is in `packages/domain/tests/spike/discom-packs-explain.ts`.
9. **Journeys:** `apps/web/e2e/discom-packs.spec.ts`, with J4's journey fixtures or its own projects (numbers no other seed uses), axe and snapshots, every time and date masked:
   - a Project Manager prepares a pack before sending the gate, sends it (a second pack is requested) and opens the ready pack;
   - a General Manager returns the gate and the Project Manager sends it again, which adds a third pack;
   - an engineer on another project sees no pack.

   A light pixel snapshot of the pack's four pages from a fixture joins `apps/web/e2e/print.spec.ts` (lead to confirm).
10. **The print budget:** the budget is the render route's 60 s (`maxDuration`, ADR 0009), as Q1 measured its labels against it.
    - With real Chromium, render a pack for a 10 kWp project with 25 modules, 25 serials and every document listed: three warm runs and one cold, with the page count and size.
    - Record the numbers in the report and in `docs/04-architecture-appendix/print.md`'s Numbers (lead to confirm the document edit).
    - Structure tests go in `templates.test.ts`: escaping, light only, the letterhead, "Not recorded yet", and no identity digits.
11. **Acceptance:** PRJ-03's second criterion through every path: submit, resubmit and prepare from the screen, each command called directly, and the agent refusal sweep. §13's J10 row covers packs from records only and the print budget.

**Early check (Tier B):** once the table, the definers, the file purpose, the three paths that request a pack, the attach and the loader are committed with their tests, write a short report and push `report: j10-discom-packs early check`, then stop. The tests to commit first:
- `packages/db/tests/security/discom-packs.test.ts`:
  - **Reads**, on both pools: the manager, the engineer on the project, an engineer on no project, a role without `projects.read`, another company's manager, and no context.
  - **Writes:** no request role inserts or updates.
  - **The request definer** refuses an agent, the platform, a standard project, an ended flow and another company.
  - **The attach definer** takes only `files.process` with a ready `discom_pack_pdf` file of the same company, once.
  - **The file** is read only through its pack.
  - **The print definer** refuses without `files.process` and for another company. Its JSON carries no identity digit, for a customer whose identity document holds a last four, and no price, rate or cost.
- `packages/domain/tests/commands/discom-packs.test.ts`:
  - submit, resubmit and prepare each request one pack and emit `print.document.requested` of type `discom_pack`; the denied, wrong-company and happy-path cases for each;
  - **No field typed again:** prepare's input with an extra key is refused. A changed consumer number and site village show in the next pack's loader output, while the earlier pack's file stays as it was.
- `apps/web/tests/discom-pack-render.test.ts`, as `purchase-order-render.test.ts`: the worker renders a pack, records the file and attaches it; a repeated delivery records one file.

Files owned: `discom_packs` and its migrations; `packages/contracts/src/projects/discom-packs.ts`; `packages/domain/src/commands/projects/discom-pack*.ts`, `packages/domain/src/queries/projects/discom-packs.ts` and `discom-pack-print.ts`; `apps/web/src/print/discom-pack-template.ts`, `sld.ts` and their tests; `apps/web/src/components/projects/discom-packs.tsx`; `apps/web/src/actions/discom-packs.ts`; `apps/web/e2e/discom-packs.spec.ts`. One line or block each, under a comment naming J10, in J4's `subsidy-gates.ts` (the two calls), `subsidy-gate.ts` (`build_pack` in use, and on `resubmit`) and `subsidy-panel.tsx` (the render line).

Do not touch:
- **J4's subsidy rules:** the guards, the gate rules, the sanctioned-load lock, `app.subsidy_module_lines()`, the queue page.
- **J3's records:** the masking path, `documents`, `identity_documents` and their checks.
- **Other slices' work:** the serial's DCR certificate number (J8); the `handover_kit` document type (J11); D2's dispatch tables and challan (read only); the quote, proforma, purchase order and challan templates.
- **The shared print styles:** `apps/web/src/print/styles.ts` only by addition.

Review checklist:
- every printed value traces to a record, and no command input but ids;
- no identity digit, price, rate or cost on the pack, in its loader's output or in a log;
- the pack and its file are read only by the project's readers, on both pools;
- the print definer refuses without `files.process` and for another company;
- submit and resubmit each make one pack, and a repeated delivery makes one file;
- a failed render leaves the gate's move intact;
- light, A4 and the letterhead, inside the print budget;
- `app.file_purpose_grant()` and `files_purpose_check` carry every purpose of `main`'s latest.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead.
  - Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules.
  - This file is your brief. [The Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) is its source.
  - `CLAUDE.md` calls every session the lead; that does not apply to you.
  - Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`).
  - Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there.
  - Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Run your journeys after `pnpm --filter web e2e:seed`. If sign-in fails on your seat, run them up to the sign-in and say in the report which were not run. The seat's integration prep makes the Linux baselines.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: j10-discom-packs <stage>` and push.
  - The stages are `early check`, `done`, `fixes` and `blocked`.
  - The lead reads only the branch.
- **Questions:** nobody answers in the session.
  - For a minor gap, take the reasonable call, record it under "Assumptions" and continue.
  - When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: j10-discom-packs blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last when your build lane opens (0304 on 01-12-2026; the slices queued ahead of J4 add more). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, STATUS's In progress, in merge order):** F4 attendance and expenses, J6 QC and labour cost lines, TC3 payment reconciliation, D2 dispatch, TC4 connector updates, J9 visit booking, HP1 help and guides, AU1 agent autonomy, DP1 privacy rights, J4 subsidy, J7 WhatsApp documents and SR1 part two, with the `@sparticuz/chromium` 158 pull request.
- They merge while you build, so `main` moves under you. J8 and F3 of wave 3 may be built beside you too.
- Touch no file those slices own, and keep to your own files and the shared registration points.
- D2, J6, F4 and HP1 each redefine `app.file_purpose_grant()` and `files_purpose_check`, and D2 and HP1 add to the print registry: build on `main`'s latest definitions.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `WORKSHOP_DEFAULTS` and `nav.ts`;
- the permission catalogue and seed;
- the event catalogue and worker registry, and `MACHINES_IN_USE`;
- the file purposes and the print registry;
- the testing lists and the retention list;
- `turbo.json` and `.env.example`.

## Report

### 02-12-2026, early check, cloud VM worktree (Postgres 54333)
`main` (dc34ceeb5, J4 and D2 in) taken in by a merge commit first (56a6e734f), no conflicts. Skills loaded: `add-table`, `add-command`.

**Built (files):**
- **Schema and migrations:** `packages/db/src/schema/discom-packs.ts` (`discom_packs`); `0341_j10_discom_packs.sql` (the table, its keys and two indexes, `files_purpose_check` with `discom_pack_pdf` added `NOT VALID`, and a unique key `subsidy_gates (id, project_id, entity_id)` for the composite foreign key); `0342_j10_discom_packs_rls.sql` (row security, `app.discom_packs_guard()`, `app.file_purpose_grant()` redefined from J6's 0337 with `discom_pack_pdf`, the policy `files_discom_pack_read`, and the definers `app.request_discom_pack(gate, reason)`, `app.attach_discom_pack(entity, pack, file)` and `app.discom_pack_for_print(pack)`).
- **Contracts:** `packages/contracts/src/projects/discom-packs.ts` (reasons, states, inputs, DTOs, `DiscomPackForPrintSchema`); `discom_pack_pdf` in `FILE_PURPOSES` and `RENDERED_FILE_PURPOSES`; `discom_pack` in `PDF_DOCUMENT_TYPES`; the three commands in `print.document.requested`'s `emittedBy`.
- **Domain:** `projects/discom-packs.ts` (`requestDiscomPack()`), `commands/projects/discom-packs.ts` (`projects.subsidy.pack.prepare`, `.attach`), `queries/projects/discom-packs.ts` (`listDiscomPacks`), `queries/projects/discom-pack-print.ts` (`loadDiscomPackForPrint`); the two calls in J4's `subsidy-gates.ts`; `build_pack` in use on `submit` and added on `resubmit` in `subsidy-gate.ts`; the file purpose rule and limit; registry and index.
- **Web (print):** `print/discom-pack-template.ts`, `print/sld.ts`, `print/fixtures/discom-pack.ts`, `DOCUMENT_TYPES.discom_pack` in `print/documents.ts`; `print.discomPack.*`, three `errors.*` and two Activity log labels in `en.json`.
- **Lists:** `ENTITY_TABLES`, a fixture row per company (a ready pack with its file), the matrix rules for the table and the file, `NARROWER`, `enum-sync`, the `app_reader` definer list, the agent sweep's input, the reader-parity entries.
- **Documents:** DATABASE §4.1 (the three definers and the guard), the file purpose list, §6.6 `discom_packs`, §7's indexes and retention; `db:docs` and `machines:docs` regenerated.

**Tests added:** `packages/db/tests/security/discom-packs.test.ts` (7: reads on both pools for the six callers and no context, writes, the request definer's two cases, the attach definer, the print definer's two); `packages/domain/tests/commands/discom-packs.test.ts` (6: submit, resubmit and prepare each one pack with its event; the attach once; no field typed again, two cases; denied, wrong company and no pack for each path; stage and ended flow); `apps/web/tests/discom-pack-render.test.ts` (2: the render, file and attach once, a repeated delivery one file; a failed render leaves the gate sent); `apps/web/src/print/sld.test.ts` (5); `templates.test.ts` (+4: four parts on A4 with the letterhead and light only, escaping, "Not recorded yet" with the cover's list, no identity digit or price).

**Checks:**
- `pnpm db:generate`: no schema changes. `pnpm db:docs`, `machines:docs`: written.
- typecheck of `@shakti/contracts`, `@shakti/db`, `@shakti/domain`, `web`: clean.
- eslint `--max-warnings 0` on `packages/contracts/src`, `packages/db/src`, `packages/db/tests`, `packages/domain/src`, `packages/domain/tests`, `apps/web/src/print`, `apps/web/src/screens`, `apps/web/tests`: clean.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean.
- Unit: domain 138 files, 3,522 tests passed; web `src/print` 8 files, 83 passed; contracts 27 files, 349 passed.
- `pnpm test:security`: db 88 files, 2,776 passed; domain 141 of 142 files passed, the one failure the reader-parity coverage (entries added since); then `reader-parity.test.ts` alone 8 passed and the web suite 53 files, 597 passed, 2 skipped.
- `EXPLAIN (ANALYZE)` (`tests/spike/discom-packs-explain.ts`, 10,053 packs, 1,043 PDFs): the busy project's 40 packs by `discom_packs_project_gate_idx`, 0.27 ms as the Project Manager and 1.6 ms as the engineer on it; a pack's PDF read through its pack by `discom_packs_file_idx` inside `files_discom_pack_read`, 5.9 ms and 3.0 ms; `listDiscomPacks()` 7, 3 and 3 ms.
- Not run yet: `pnpm build`, `js-budget`, the journeys (no screen yet).

**Decisions the brief did not settle:**
1. A unique key `(id, project_id, entity_id)` on J4's `subsidy_gates` (one line in its schema under a J10 comment), so the pack's composite foreign key to the gate with its project and company has a key to point at.
2. `requestDiscomPack()` is in `packages/domain/src/projects/discom-packs.ts`, not under `commands/`: `event-emitters.test.ts` reads an emitting helper only outside `commands/`.
3. The request definer also refuses a gate the flow is not at (`subsidy_gate_not_at_stage`), and `submitted` or `resubmitted` unless the gate is sent; it takes `(gate, reason)` and answers the new pack's id.
4. A pack's audit row names the gate (`gateId`, `subsidyGate`, already in J4's `auditFields`); the reason is the command that asked. Prepare's `auditFields` is `['subsidyGate']`.
5. `app.discom_packs_guard()` keeps every pack and allows its one change; the attach definer also refuses a file another pack names.
6. The pack prints the order's solar panels, inverters, structures, cables and batteries only; other lines (a pump, a service) are left out.
7. The diagram draws a missing array or inverter as a dashed box marked "Not recorded yet", the net meter and the grid always (the scheme's own), and three earthing marks (array, inverter, AC side).
8. The catalogue never says "DISCOM" (J4 says "electricity company"): the document is "Pack for the electricity company".
9. `app.discom_pack_for_print()` is granted to `app_reader` too, as D2's `app.challan_for_print()` is, since `executeQuery()` reads on the reader pool by default.
10. The documents section lists every active requirement of the gate's stage, mandatory and optional.

**Unfinished or open:** J8 is not on `main`: the serial's DCR certificate number is left for J8 (a follow-up). The server action, the tab's list (`discom-packs.tsx` and the line in `subsidy-panel.tsx`), the journeys and the print snapshot, the print budget with real Chromium and its numbers in `print.md`, the design's Built record, `pnpm build` and `js-budget` come in the next lane.

### 02-12-2026, done, cloud VM worktree (Postgres 54333, app 3033)
The lead accepted the early check (decisions 1 to 10). `main` (c23c630e4, the lint in parts) taken in by a merge commit (bd1a16db6), no conflicts.

**Built in this lane (files):**
- `apps/web/src/actions/discom-packs.ts`: `listDiscomPacks` (`executeQuery`, both pools) and `prepareDiscomPack` (`executeCommand`, one idempotency key per form).
- `apps/web/src/components/projects/discom-packs.tsx`: each gate card's packs, newest first, with who asked for them and when, Being prepared or Open the pack (`useOpenFile`, so `openFile` and the pack's row security decide). Prepare the pack is offered to whoever writes the project at the gate's stage. A pack being prepared is waited for with `waitForFile()` (the labels' wait, 90 s); after that the card says the pack is taking longer than usual and offers Prepare again. A pack older than the limit is not waited for again.
- J4's `subsidy-panel.tsx`, one block under a J10 comment: the component loaded on demand (`next/dynamic`), and the gate card given the project's id (two lines). `discomPacks` in the `/projects` client namespaces; the three button keys in `copy-lint.config.json`.
- Journeys: `apps/web/e2e/discom-packs.spec.ts` and `e2e/setup/discom-packs.ts` (its own projects `JRN/PRJ/2098-99/0151` to `0153`), `DISCOM_PACK_JOURNEY`, the seed's call. The pack's pages in `print.spec.ts` (`print-discom-pack`, from `e2e/setup/print-pages.ts`). One J10 line in J4's `e2e/setup/subsidy.ts` removes the packs its sendings ask for before it writes its gates again.
- The print budget: `apps/web/scripts/spike/discom-pack-print.ts`, run with `pnpm exec tsx` from `apps/web` (no `package.json` script).
- Documents: SECURITY (the packs' paragraph beside PM Surya Ghar's), the design's Built (J10) record, `print.md`'s Numbers. DATABASE was done at the early check.

**The print budget** (real Chromium headless shell, playwright-core 1.64, Linux VM, other builders running): the 10 kWp pack with 25 panels, 25 serials and every document listed prints on 5 A4 pages, 35 KB. Cold run (the browser launched for it) 344 ms; warm 169, 176 and 195 ms; the render route allows 60 s.

**Checks (all through the lock):**
- Typecheck of `web`: clean. eslint `--max-warnings 0` on the folders touched: clean. The final whole-repository `pnpm lint`: exit 0.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean.
- Web unit tests: 194 files, 1,422 passed, 1 skipped.
- The whole domain security suite again, as asked: 142 files, 2,082 passed. The db suite (88 files, 2,776) and the web suite (53 files, 597 passed, 2 skipped) passed at the early check; no schema or definer changed since.
- `pnpm --filter web build`: exit 0. `js-budget`: every page within its budget, no raise; `/projects/[entityId]/[projectId]` 229.1 of 242 kB.
- Journeys after `e2e:seed`, with `--ignore-snapshots` (this VM is not the Playwright image): `discom-packs.spec.ts`, `subsidy.spec.ts` and `print.spec.ts` on the three projects, 54 passed, 16 skipped (the print pages run on the light project only). The last run, after the last change, of `discom-packs.spec.ts` and `subsidy.spec.ts`: 43 passed.
- A run comparing screenshots here failed only on pictures: every print baseline (this VM draws them differently from the image), J4's `subsidy-tab` (now taller: each gate card lists its packs), and `proof-dialog` on the phone. None of these baselines was written or committed here.

**For the integration prep:**
- New Linux baselines: `discom-packs-card` (three projects) and `print-discom-pack` (light).
- J4's `subsidy-tab` baselines change on every project, because each gate card now shows its packs.

**Decisions in this lane:**
1. The gate card passes the project's id to the packs (two more lines in J4's panel than the one render line), since J4's gate DTO names no project. The list reads the project's packs once per card and keeps its gate's.
2. A pack's line masks only its time in the pictures (`<time>`), not who asked for it or why.
3. The diagram's last box is called "Electricity grid"; "Electricity company grid" was wider than its box.

**Review checklist (checked):** every printed value comes from a record, and the commands take ids only. No identity digit, price, rate or cost appears on the pack, in its loader's output or in a log. The pack and its file are read only by the project's readers, on both pools. The print definer refuses without `files.process` and for another company. Submit and resubmit each make one pack, and a repeated delivery makes one file. A failed render leaves the gate's move intact. The pack is light, A4, on the letterhead, and well inside the print budget. `app.file_purpose_grant()` and `files_purpose_check` carry every purpose of `main`'s latest (J6's 0337; `main` has added none since).

**Open:** J8's DCR certificate number per serial waits for J8 (a follow-up, or J8 adds it if it merges first).

### 02-12-2026, fix round, cloud VM worktree (Postgres 54333, app 3033)
The five findings of the review of 5c2085dc7, all marked to fix by the lead. `main` not taken in, as asked. Commits a19eb900d and the two after it.

**Fixed (files):**
1. **Declarations only after the installation.** `declaresInstalled(gate)` in `apps/web/src/print/discom-pack-template.ts` (a gate whose stage comes after `installation` in `SUBSIDY_STAGES`: the net meter only). The portal registration's and the feasibility's packs print the cover and the diagram; the net meter's adds the earthing and structural declarations. The fixture takes a gate, the net meter by default (`fixtures/discom-pack.ts`), so the print page and the print budget still measure the full pack.
2. **Who reads a pack and its PDF.** A new migration `0343_j10_review_fixes.sql` redefines `discom_packs_read` and `files_discom_pack_read` (0342's lines, with `(select app.request_is_person())` and `(select app.has_perm('crm.account.read:own'))` added) and grants `app.request_is_person()` to `app_reader`, which could not execute it (the reader pool's pack read failed with "permission denied" before the grant). The matrix's rule for the table and the file is `DISCOM_PACK_READ` (projects read, customer read, a person).
3. **Plain inverter copy.** `print.discomPack.inverterValue` and `sld.inverter`: `{count, plural, one {{kw} kW} other {# inverters of {kw} kW each}}, <phase>`, so two 5 kW three-phase inverters print "2 inverters of 5 kW each, three phase", one prints "5 kW, three phase".
4. **The diagram's inverter box.** `sld.ts`: `linesHeld(h)` (4 lines in a 100 px box, 2 in the battery's 70 px box) and `fitLines(details, summary)`; when the order's inverter lines need more lines than the box holds, the box says "4 inverters, 21 kW in all" and "Each one is listed on the cover" (two new keys, `sld.invertersInAll` and `sld.invertersOnCover`). `box()` also never draws more lines than its height holds.
5. **One read for the tab, capped per gate.** `discomPacksQuery()` ranks each gate's packs (`row_number() over (partition by gate_id ...)`) and keeps at most `DISCOM_PACK_LIST_LIMIT` (100) of each gate; `DiscomPackListDto` allows the limit times the three gates and refines each gate to the limit. The new client hook `apps/web/src/components/projects/use-discom-packs.ts` reads once for J4's `Flow` (again when any gate moves, or when a card's waited pack is ready) and splits by gate; `discom-packs.tsx` takes its gate's `packs`, `onPrepared` and `onReady`. J4's `subsidy-panel.tsx` (J10 lines): the hook in `Flow`, one `FailureMessage` for the read under the gate list, and the gate card passes `packs.ofGate(gate.id)` (the `projectId` prop replaced by `packs`).
- Documents: phase4 §8.3's Built (J10) record (parts by gate, the readers, the per-gate read), DATABASE (`discom_packs` and `discom_pack_pdf` readers, `app.request_is_person()` on `app_reader`), SECURITY (the packs' readers), `print.md` (the measured pack is the net meter's).

**Tests added or changed:**
- `packages/db/tests/security/discom-packs.test.ts` (7, the reads case widened): on both pools `agent:orchestrator`, `agent:chief`, a voice session of the project's own manager and a project reader without `crm.account.read` each read `[0, 0]`.
- `role-entity-matrix.test.ts`: `discom_packs` and `discom_pack_pdf` under `DISCOM_PACK_READ`.
- `packages/domain/tests/commands/discom-packs.test.ts` (6 to 7): one read lists every gate's packs, at most 100 of each gate (101 portal registration packs and an older feasibility pack: 100 and 1).
- `apps/web/src/print/sld.test.ts` (5 to 8): two inverters in plain words; three inverters with no phase recorded keep every line inside the box, summarised, at or above y 164; `fitLines` and `linesHeld`.
- `templates.test.ts` (+2): the parts per gate (portal registration and feasibility one new page, no declaration; net meter three, both declarations); the inverter copy on the cover.
- `apps/web/tests/discom-pack-render.test.ts` (2, assertions): the portal registration's pack prints the cover and diagram, neither declaration.

**Checks (all through the lock):**
- `pnpm db:migrate`: applied (0343). Typecheck of `@shakti/db`, `@shakti/contracts`, `@shakti/domain`, `web`: clean. eslint `--max-warnings 0` on every folder touched: clean. The final whole-repository `pnpm lint`: exit 0. `pnpm copy-lint`: clean. `pnpm format:check`: clean after formatting two files.
- Web print unit tests: 8 files, 88 passed.
- `pnpm test:security`: db 88 files, 2,776 passed; domain 141 of 142 files passed, the failure this round's new case (a `union all` of untyped parameters, then ids not v7); fixed, and `discom-packs.test.ts` alone 7 passed. The web suite, which turbo then skipped, run alone: 53 files, 597 passed, 2 skipped. The pack, matrix, files and grants suites together: 4 files, 508 passed.
- `pnpm --filter web build`: exit 0. Journeys after `e2e:seed`, `--ignore-snapshots`: `discom-packs.spec.ts` and `subsidy.spec.ts`, 43 passed; `print.spec.ts -g "electricity company"`, 20 passed, 2 skipped.
- `EXPLAIN (ANALYZE)` (`tests/spike/discom-packs-explain.ts`, 10,041 packs, 1,070 PDFs): the busy project's 40 packs, ranked by gate, by `discom_packs_project_gate_idx` with an incremental sort, 1.4 ms as the Project Manager and 2.4 ms as the engineer on it; a pack's PDF through its pack by `discom_packs_file_idx`, 5.2 and 3.6 ms; `listDiscomPacks()` 8, 4 and 4 ms.

**Decisions this round:**
1. "The customer read" is `crm.account.read` at any scope, held: every seeded role with `projects.read` holds it, so no seeded person loses a pack; a customised role without it, every agent and a voice session do.
2. The grant of `app.request_is_person()` to `app_reader` (an invoker function reading `principals`, which `app_reader` selects). It also lets D2's `files_dispatch_people` evaluate on the reader pool for a challan's PDF, which would have failed the same way.
3. For one inverter the copy prints only "{kw} kW" (the row's label already says Inverter); for more, numerals through the ICU plural, as the catalogue's other counts do.
4. The tab's read lives in J4's `Flow`, not in the card, through a hook in its own small module, so `discom-packs.tsx` stays loaded on demand.

**For the integration prep:** `print-discom-pack` is now the net meter's pack (four parts, "Net meter" in its heading). No baseline was made here.

## Review

### 02-12-2026, slice reviewer (Tier A checklist), commit 5c2085dc7
Read: the brief, phase4 §8.3, `git diff origin/main...feat/j10-discom-packs` (70 files), the two migrations end to end, the contracts, commands, queries, the template and diagram, the screen, the action, the three suites and the journeys. `main` has moved since the build (#342 `@sparticuz/chromium` 158 and the lint parts, no migration and no file of this slice): the lead takes it in at integration.

**Findings** (none critical or high; nothing blocks the merge):

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `apps/web/src/print/discom-pack-template.ts` 482-576 (`earthingPart`, `structuralPart`), `apps/web/messages/en.json` 3967 and 3971 | Every pack prints both declarations, and their sentences say the system and the structure "installed at this site" are earthed and fixed to the roof. Packs are made for all three gates, and two of them (`portal_registration`, `feasibility`) come before `material` and `installation` in `SUBSIDY_STAGES`. | The Project Manager sends the portal registration. The pack it asks for carries a signatory block under "We declare that ... the system installed at this site are earthed" for a site where nothing is installed. Signed in ink, the company has declared something untrue to the electricity company. | The lead's call (the brief left "one PDF" to the lead to confirm): print the two declarations only on the `net_metering` gate's pack (cover and diagram for the earlier gates), or give each stage its own wording ("to be installed"). Add a `templates.test.ts` case for each gate. | confirmed |
| 2 | Low | `packages/db/migrations/0342_j10_discom_packs_rls.sql` 107-111 (`files_discom_pack_read`) with `discom_packs_read` | A pack's PDF is read by every holder of `projects.read`, and `agent:orchestrator` holds `projects.read:entity` with no customer grant (`agent-principals.ts`). A voice session of a person with `projects.read` reads it as well. The PDF names the customer, the site address, the coordinates and the consumer number. D2 removed this exact access for `challan_pdf` (0314 `files_dispatch_people`, "an agent and a voice session never read a challan's PDF, which names the customer and the site"). | No agent tool or voice tool opens a file today, so only the file's row is reachable (its name holds the project number and the gate). The first agent or voice tool that opens a readable file would hand the orchestrator a customer's address that it cannot read in `customer_sites`. | Add `discom_pack_pdf` to a restrictive select policy of J10's own, in the same form as `files_dispatch_people`: the worker, or `app.role` not `agent:%` or `system:%` and no voice session. Add a line to `discom-packs.test.ts` showing that `agent:orchestrator` reads `[n, 0]`. | confirmed (read path); impact plausible |
| 3 | Low | `apps/web/messages/en.json` 3920 and 3953 (`discomPack.inverterValue`, `discomPack.sld.inverter`) | Two inverters of 5 kW print as "2 of 5 kW, three phase". That reads as "two out of five kW", which is not plain copy (`docs/08-design-system.md` §11). | An order with two 5 kW inverters prints "2 of 5 kW" on the cover, the earthing declaration and the diagram, and the electricity company reads the inverter capacity wrongly. | Use "{count} inverters of {kw} kW each" (and "{kw} kW" for one). | confirmed |
| 4 | Low | `apps/web/src/print/sld.ts` 35 and 80 (`BOX_H = 100`, one line every 16 px from `y + 42`) | Each inverter line wraps to up to four lines (`wrapLines`), and the box holds four lines in all. | An order with three inverter items whose phase is not recorded makes six lines of about 33 characters each. The last lines run below the box and over the inverter's earthing mark. | Cap the box at four lines in all (for example "3 inverters, see the cover"), or grow the box with its lines and move the earthing marks down. | confirmed (by the geometry; not rendered) |
| 5 | Low | `apps/web/src/components/projects/discom-packs.tsx` 58-63 | Each gate card reads every pack of the project and keeps only its own gate's. The tab therefore makes three identical reads on load and three more on every move of a gate, and the read's 100-row cap (`DISCOM_PACK_LIST_LIMIT`) covers all the gates together. | A gate prepared many times (more than 100 packs on the project) pushes the other gates' packs out of their cards. Every load costs three times the read it needs. | Either the panel reads once and passes each card its packs, or `ListDiscomPacksInput` takes the `gateId`, which the index's second column already serves. | plausible |

**Checked and sound:**
- **Data isolation:**
  - `discom_packs` is in `ENTITY_TABLES`, with a fixture row per company, the matrix rules (table and file purpose), `NARROWER` `{ i: false, u: false }` and `enum-sync` for the gate, reason, state and ready checks.
  - Row security is forced, and the policy fails closed: it uses `app.entity_ids()` and `has_perm`, which is false with no settings (the test reads 0 with no context).
  - `app_reader` is on the select policies and on `app.project_is_mine()` and `app.discom_pack_for_print()`.
  - Grants are select only. The composite foreign keys tie a pack to its gate, its project and its company, and its file to the company.
  - The guard keeps each pack and allows its one change. The pack's PDF is read only through its pack, and the J4 project readers are the only readers on both pools (`discom-packs.test.ts` reads).
- **Definers:**
  - All three check their permission in the body, set `search_path = ''`, and revoke execute from `public` and `readonly_reporter`. Request and attach run on `app_user` only; print runs on `app_user` and `app_reader`, as documented in DATABASE §4.1.
  - Request refuses an agent, the platform and a voice session (`app.request_is_person()`), another company, another project for an `own` caller, a standard project, an ended flow and a gate the flow is not at.
  - Attach takes only a ready `discom_pack_pdf` of the pack's company that no other pack names. It holds the pack `for update`, and the same file again is a no-op.
  - Print reads only through `files.process:entity` and the request's company. It expands kits as `app.subsidy_module_lines()` does, without calling it. Its documents rule is J3's `app.documents_missing()` rule.
  - The definer selects no price, rate, cost or last four, and the strict contract would reject an added field.
- **Commands:**
  - Prepare: `projects.write` own, people only, strict ids-only input, `auditFields ['subsidyGate']`. Attach: `files.process` entity.
  - `requestDiscomPack()` audits each pack and emits only the catalogued `print.document.requested` (ids and a code; `emittedBy` lists the three commands).
  - Submit and resubmit ask for the pack in their own transaction (a failed render leaves the gate sent, as `discom-pack-render.test.ts` shows). J4's submit and resubmit already hold the same permission and are people only, so the definer refuses no one they used to accept.
  - The denied, wrong-company and happy-path cases exist for all three paths and assert the code and the reason. Prepare is in the agent refusal sweep (`INPUTS`). One idempotency key per form (`useCommand`). Cost permissions are untouched.
- **Races and money:** each request is a new row (no lost update). Attach locks the pack. A repeated delivery records one file under the pack's id (render test). The slice has no money.
- **Web layer:** reads go through `executeQuery()` with names (`listDiscomPacks`, `print.discom_pack.load`), the write goes through `executeCommand()`, and there is no new page or menu entry. The component imports only types from `@shakti/contracts` and is loaded with `next/dynamic`. Nothing connects at import.
- **Copy:**
  - Every printed and screen word is in `en.json`, with the three button keys added to the copy lint. Error reasons map to `errors.*`. The copy never says "DISCOM".
  - The signatory block names no person. The pack invents no form, number or format the client or the electricity company must give (question 4 (a), generic templates).
- **Masking:** a document is printed by its requirement's label and the day it was filed only. No identity digit or price appears in the loader's JSON (db test with a real `last4` and a priced line) or on the page (render and template tests). The letterhead comes from `loadCompanyLetterhead()`, never the bank.
- **Print:**
  - The PDF is light only (light tokens, `color-scheme:light`, no `prefers-color-scheme`), A4, with each part on a new page and nothing loaded from outside the page (CSP `default-src 'none'`). Record values are escaped (template test).
  - Dates print in IST through `formatDate()`. The sizing path `result_json -> 'rooftop'` and the spec keys match `sizeRooftop()` and `catalogue/specs.ts`.
  - Print budget: 5 pages, 344 ms cold and under 200 ms warm, against 60 s.
- **Performance:** the EXPLAIN spike runs under the policies (10,053 packs), with indexes on `(project_id, gate_id, requested_at desc)` and `file_id`. The page's script is 229.1 of 242 kB (builder's run).
- **Migrations:**
  - `app.file_purpose_grant()` is J6's 0337 plus one line, and `files_purpose_check` carries every purpose of `main` plus `discom_pack_pdf` (`NOT VALID`, as D2 and F4 did). `main` has added no migration since.
  - The new unique key on `subsidy_gates (id, project_id, entity_id)` is one line under a J10 comment.
  - The e2e reset of J4 removes its packs under `session_replication_role = replica`, so the guard and the foreign key do not block it.
- **Documents:** DATABASE §4.1, §6.6, §7 (indexes and retention beside J1's projects), SECURITY, the Built (J10) record, `print.md`'s Numbers, `db:docs` and `machines:docs` (`build_pack` in use on submit and resubmit) match the code.

**Security suite, run through the lock on this slot's database** (Postgres 54331; the suite migrated and seeded it, and the migration records did not block it):
- db: 88 files, 2,776 passed, `discom-packs.test.ts` 7;
- domain: 142 files, 2,082 passed, `commands/discom-packs.test.ts` 6, the reader-parity and agent-sweep entries included;
- web: 53 files, 597 passed and 2 skipped, `discom-pack-render.test.ts` 2;
- the web print unit tests: 8 files, 83 passed.

The `audit.write_failed` lines in the domain log come from the suites' own denied-command cases and are not J10's.

**Not checked:**
- The journeys and the print snapshot: this session cannot sign in. I read `discom-packs.spec.ts` and the `print.spec.ts` case, and I did not run either.
- The Linux baselines (`discom-packs-card` on three projects, `print-discom-pack`) and J4's changed `subsidy-tab` baselines are not on the branch. The integration prep makes them and the lead looks at them for layout.
- `pnpm build` and `js-budget` were not run again.

**Notes (not findings):** `packages/db/tests/security/files.test.ts` 59 carries the J10 comment on the `challan_pdf` line instead of above `discom_pack_pdf`. `app.attach_discom_pack()` could also require `p_file = p_pack`, since the worker names the file after the pack (defence in depth; only the worker calls it). The design's "files it as the gate's document" and "the customer's masked documents" are replaced by the brief's own table and labels-only documents, and the Built record says so. J8's DCR certificate number is a named follow-up.

## Integration

### Integration prep, 02-12-2026, seat prep lane (cloud VM, worktree `/home/user/shakti-wt/j10-discom-packs`, Postgres 54331, app 3031; integrate.sh on 54340)
Took `main` `e8073244f` (#342 `@sparticuz/chromium` 158, #359 J7 document collection on WhatsApp, #360 the domain source's lint part, #361 RP1a the report library) into the branch from `04c7eec3d` (saved in `../j10-discom-packs-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `868733c50`, pushed.
- **Install:** `pnpm install --offline --frozen-lockfile` worked; the lockfile is `main`'s.
- **Migrations:** `renumber-migrations.mjs origin/main 04c7eec3d` moved `0341_j10_discom_packs` to `0345`, `0342_j10_discom_packs_rls` to `0346` and `0343_j10_review_fixes` to `0347`, after `main`'s last (`0344_j7_review_fixes_rls`). Each file's SQL is as on the branch; no stale file of an earlier renumbering was left. The journal times (`1796204449676`, `1796204464444`, `1796218358184`) come after `main`'s last (`1796170590880`), the snapshots 0341 to 0344 are `main`'s, and the chain runs on from 0344's id (`5db25cd9`) through 0345, 0346 and 0347. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` run twice, the second time after the document edit below.
- **Conflicts and how they were settled:**
  - `tools/copy-lint/copy-lint.config.json`: `merge-copylint.py` (J10's `preparePack`, `openPack`, `prepareAgain` and RP1a's `reportsLink`, `openAgeing`, `fileSubmit` all kept; no key twice).
  - `apps/web/messages/en.json`: `merge-json.py`, no key changed on both sides.
  - `packages/domain/src/command/registry.ts`: `merge-union.py`, two hunks, J10's imports and entries then RP1a's.
  - `apps/web/src/i18n/client-namespaces.ts`, by hand: `/projects` keeps J7's comment and list with J10's `discomPacks` added.
  - `docs/data/*` and `packages/db/migrations/meta/*`: `main`'s side, then the renumbering and `db:docs` rewrote them.
- **Documents:** `docs/05-database.md` cites 0346 for `app.request_discom_pack()`, `app.attach_discom_pack()`, `app.discom_pack_for_print()` and `app.discom_packs_guard()`, and 0345 for the `discom_packs` row (were 0342 and 0341). No other document cites J10's migration numbers.
- **Redefinitions checked against `main`'s latest:**
  - `files_purpose_check` (0345): `main`'s latest is F4's 0317 (FN5's 0333 leaves it as it is, and J7 does not touch it). J10's list is that list, every purpose kept, plus `discom_pack_pdf` (`NOT VALID`).
  - `app.file_purpose_grant()` (0346): `main`'s latest is J6's 0337 (J7 does not redefine it). J10's body is 0337's with the one line `when 'discom_pack_pdf' then 'files.process:entity'` under `write`; `diff` shows nothing else.
  - `app.platform_only_permissions()`: J10 does not redefine it (`main`'s latest, J7's 0342, stays).
  - Policies on `files`: J10 adds only `files_discom_pack_read` (0346, redefined in 0347 for `discom_pack_pdf`). J7's `files_document_intake_read` (0342, `customer_document` only) and every other policy on `files` stay; the restrictive ones (`files_opening_cost`, `files_customer_document_insert`, `files_dispatch_people`) are untouched by either side.
  - `discom_packs_read` and `files_discom_pack_read` (0347): J10's own (0346's lines plus the person and customer-read lines); `main` defines neither.
  - `grant execute on function app.request_is_person() to app_reader` (0347): `main`'s latest definition is 0190 (revoked from `public` and `readonly_reporter`), and no migration on `main` grants it to `app_reader`; J7 does not redefine it. The grant only adds.
  - Keys: `subsidy_gates_id_project_entity_unique` (0345) on J4's table, which J7 does not touch; J10's foreign keys are on its own `discom_packs`. No J10 function shares a name with one of J7 or RP1a.
- **Keys used twice:** none in the copy-lint buttons, `en.json`, the registry, `ENTITY_TABLES`, `enum-sync`, `grants`, reader parity or the agent refusal inputs. The matrix fixture's J10 offsets `0xdc` and `0xdd` are used nowhere on `main`; the five dispatch tables listed twice in the fixture are `main`'s own, as on `main`.
- **Typecheck right after the merge** (`turbo run typecheck`, through `heavy.sh`): `Tasks: 12 successful, 12 total`.
- **Nothing broke in the merge**; no fix and no Prettier commit were needed.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, rc=0:
  - contracts 349 passed (27 files);
  - db 199 passed (16 files);
  - domain 3,560 passed (141 files);
  - web 1,442 passed, 1 skipped (196 files);
  - ui 107 passed (11 files); tokens 146 passed (3); copy-lint 17 passed (1); voice 49 passed (5); voice-agent 23 passed (5); tally-connector 68 passed, 1 skipped (11).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, rc=0:
  - db 2,797 passed (89 files);
  - domain 2,170 passed (146 files);
  - web 597 passed, 2 skipped (53 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, rc=0: audit "5 ignored: 5 moderate" (all already accepted); build `Tasks: 2 successful, 2 total`; js-budget "Every page is within its budget (107 pages)", `js-budget.json` unchanged; gitleaks "18 commits scanned ... no leaks found".
- **Journeys and Linux baselines** (owner, 28-11-2026, "seats baselines: yes"): each project on its own fresh database (`fresh-db.sh shakti-pg-j10-discom-packs 54331` before every run), through `heavy.sh`, `e2e:snap -- --project=<project>` first with `--update-snapshots=changed`, then again without it. No journey failed.

  | Project | Update run | Pictures written | Verify run (fresh database) |
  |---|---|---|---|
  | desktop-light | 328 passed, 1 skipped | 4 (2 new, 2 changed) | 328 passed, 1 skipped, nothing written |
  | desktop-dark | 311 passed, 18 skipped | 3 (1 new, 2 changed) | 311 passed, 18 skipped, nothing written |
  | phone | 311 passed, 18 skipped | 3 (1 new, 2 changed) | 311 passed, 18 skipped, nothing written |

  Each picture opened and looked at (the dark and phone projects skip the print journeys, which are light only):
  - `discom-packs.spec.ts/discom-packs-card.png` (new, all three projects): the slice's own gate card, Feasibility, with "Packs for the electricity company", one pack "Prepared by hand by Deepak Bhardwaj" (its time masked) with Open the pack, and Prepare the pack. On phone the Open button sits under the line, inside the row.
  - `print.spec.ts/print-discom-pack.png` (new, desktop-light): the net meter's pack, four parts (the cover, the single-line diagram, the earthing and the structural declarations), "Net meter" in each heading, as the fix round said.
  - `subsidy.spec.ts/subsidy-tab.png` (changed, all three projects): J4's Subsidy tab with the slice's "Packs for the electricity company" section in each of the three gate cards ("No pack has been prepared for this approval yet", and Prepare the pack on the Feasibility gate the flow is at); the page is taller (desktop 1922 to 2146 px). Nothing else moved.
  - `subsidy.spec.ts/subsidy-return-dialog.png` (changed, all three projects): the dialog itself is as before; only the masks of the page behind it fall in other places, because the gate cards under the dialog grew by the packs section.
  - No menu entry, home card or seed row changed any other picture; `main`'s J7 and RP1a pictures verified unchanged.
- **Commits:** the merge `868733c50`; this entry's first part `aefcfea0f`; the baselines `365bb53f5` (desktop-light), `8505fd144` (desktop-dark) and `a27c25b82` (phone, "test(e2e): j10-discom-packs's Linux baselines").
- **Verdict:** prepped. Nothing left for the lead from the merge; `js-budget.json` unchanged.

### Integration prep (ahead-prep on VC1), 02-12 to 03-12-2026, seat prep lane (cloud VM, scratch branch `prep/j10-discom-packs`, worktree `/home/user/shakti-wt/j10-discom-packs`, Postgres 54331, app 3031; integrate.sh on 54340)
Ahead-prep (slice-integration §5, D4): the scratch branch `prep/j10-discom-packs` was made from `feat/j10-discom-packs` at `9ddc10329` (the premerge sha, saved in `../j10-discom-packs-premerge.sha`), and took in by two merge commits, with the merge helpers, first `main` `19776343d` (#362 the expense cursor's microseconds, #352 the shell menu and page budgets, #363 the expense cursor's tie-break, #364 HR2 attendance review) as `e40d623e7`, then VC1's head `origin/feat/vc1-voice-command` `0f99737d0` (VC1 voice commands, migrations 0349 to 0352) as `5455b54f5`. Both pushed; `feat/j10-discom-packs` is untouched.
- **Install:** `pnpm install --offline --frozen-lockfile` worked after each merge; the lockfile is `main`'s (VC1 changes none).
- **Migrations:** after `main`, `renumber-migrations.mjs origin/main 9ddc10329` moved J10's three to 0349 to 0351 (after HR2's `0348_hr2_regularisation_decided_at`); after VC1, `renumber-migrations.mjs origin/feat/vc1-voice-command 9ddc10329` moved them to `0353_j10_discom_packs`, `0354_j10_discom_packs_rls` and `0355_j10_review_fixes`, after VC1's last (`0352_vc1_voice_command_group_lock`). The script left the first renumbering's `0349_j10_*`, `0350_j10_*` and `0351_j10_*` SQL files behind beside VC1's; they were removed by hand (`git rm`). Each moved file's SQL is byte for byte the premerge's (`cmp`); snapshots 0349 to 0352 are VC1's (`cmp`), and the chain runs on from 0352's id (`d1f4a0d8`) through 0353 (`4697e9f1`), 0354 (`e6bdb7e9`) and 0355 (`1b01f7f5`). The journal's 356 entries are in index order with rising times; J10's are `1796215105589`, `1796215106589` and `1796218358184`, after VC1's last (`1796215104589`). `pnpm db:generate`: "No schema changes, nothing to migrate" after each renumbering; `pnpm db:docs` run after each, the last after the document edit below.
- **Conflicts and how they were settled:**
  - Merge with `main`: `tools/copy-lint/copy-lint.config.json` with `merge-copylint.py` (408 button keys after both merges, none twice; J10's `preparePack`, `openPack`, `prepareAgain` and HR2's `askToCorrect`, `acceptOne`, `acceptAll`, `turnDown`, `turnDownSubmit`, `restore` kept); `apps/web/messages/en.json` with `merge-json.py` (no key changed on both sides; every key of both sides present with its value); `packages/db/tests/security/enum-sync.test.ts` with `merge-union.py` (J10's two schemas, then HR2's two lists); `docs/data/*`, `packages/db/migrations/meta/*` and the two desktop `subsidy.spec.ts/subsidy-tab.png` baselines `main`'s side, then the renumbering, `db:docs` and the baselines below rewrote them.
  - Merge with VC1: `copy-lint.config.json` (VC1's marker relabelled `>>>>>>> origin/main` so that `merge-copylint.py` takes it) and `en.json` (`merge-json.py`, nothing changed on both sides) with the helpers; `docs/data/*` and `packages/db/migrations/meta/*` VC1's side, then the renumbering and `db:docs`.
- **Documents:** `docs/05-database.md` cites 0354 for `app.request_discom_pack()`, `app.attach_discom_pack()`, `app.discom_pack_for_print()` and `app.discom_packs_guard()`, and 0353 for the `discom_packs` row (were 0346 and 0345). No other document cites J10's migration numbers.
- **Redefinitions checked against `main`'s latest and VC1's:** neither HR2 (0345 to 0348) nor VC1 (0349 to 0352) redefines any of them.
  - `files_purpose_check` (0353): the latest before it is F4's 0317 (FN5's 0333 leaves it as it is). J10's list is 0317's 26 purposes, every one kept, plus `discom_pack_pdf` (`diff` of the two lists).
  - `app.file_purpose_grant()` (0354): the latest before it is J6's 0337; `diff` of the two bodies shows only `when 'discom_pack_pdf' then 'files.process:entity'`.
  - `app.platform_only_permissions()`: J10 does not redefine it (J7's 0342 stays the latest).
  - Policies on `files`: J10 adds `files_discom_pack_read` (0354) and drops and makes again only that one and its own `discom_packs_read` (0355); J7's `files_document_intake_read` (0342, 0343, 0344) and every other policy on `files` stay.
  - `app.request_is_person()`: its definition is still 0190's; VC1's 0350 and 0352 only call it. J10's `grant execute on function app.request_is_person() to app_reader` (0355) stays as the fix made it, and only adds.
  - Keys: `subsidy_gates_id_project_entity_unique` (0353) on J4's table, which neither HR2 nor VC1 touches; J10's foreign keys are on its own `discom_packs`.
- **Keys used twice:** none in the copy-lint buttons, `en.json`, the registry (179 entries), the testing lists, `enum-sync` or `grants`. The matrix fixture's J10 offsets `0xdc` and `0xdd` are used by neither HR2 (`0xcb` to `0xce`, `0xd8`, `0xdb`) nor VC1.
- **Typecheck right after the merges** (`turbo run typecheck`, through `heavy.sh`): `Tasks: 12 successful, 12 total`.
- **Nothing broke in the merges** so far; no fix and no Prettier commit were needed.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`; Prettier "All matched files use Prettier code style".
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, rc=0, `Tasks: 12 successful, 12 total`:
  - contracts 355 passed (29 files); db 200 passed (16 files);
  - domain 3,659 passed (143 files);
  - web 1,482 passed, 1 skipped (200 files);
  - ui 107 passed (11 files); tokens 146 passed (3); copy-lint 17 passed (1); voice 51 passed (5); voice-agent 36 passed (6); tally-connector 68 passed, 1 skipped (11); field 68 passed (15 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, rc=0, `Tasks: 4 successful, 4 total`:
  - db 2,835 passed (91 files);
  - domain 2,218 passed (149 files);
  - web 597 passed, 2 skipped (53 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, rc=0: audit "5 ignored: 5 moderate" (all already accepted); build `Tasks: 2 successful, 2 total`; js-budget "Every page is within its budget (110 pages)", `js-budget.json` unchanged; gitleaks "54 commits scanned ... no leaks found".
- **Journeys and Linux baselines** (owner, 28-11-2026, "seats baselines: yes"): each project on its own fresh database (`fresh-db.sh shakti-pg-j10-discom-packs 54331` before every run), through `heavy.sh`, `e2e:snap -- --project=<project>` first with `--update-snapshots=changed`, then again without it.
  - desktop-light: update 334 passed, 1 skipped, one picture written (`subsidy.spec.ts/subsidy-tab.png`); verify 334 passed, 1 skipped, nothing written. The VM restarted during the next project's run; desktop-light's verify was run once more on a fresh database after it, with the same result (334 passed, 1 skipped, nothing written).
  - desktop-dark: update 317 passed, 18 skipped, one picture written (`subsidy.spec.ts/subsidy-tab.png`); verify 317 passed, 18 skipped, nothing written.
  - phone: update 317 passed, 18 skipped, nothing written (`main` never changed the phone `subsidy-tab.png`, so J10's own picture stands).
  - phone: verify 317 passed, 18 skipped, nothing written.

  | Project | Update run | Pictures written | Verify run (fresh database) |
  |---|---|---|---|
  | desktop-light | 334 passed, 1 skipped | 1 changed | 334 passed, 1 skipped, nothing written (twice) |
  | desktop-dark | 317 passed, 18 skipped | 1 changed | 317 passed, 18 skipped, nothing written |
  | phone | 317 passed, 18 skipped | none | 317 passed, 18 skipped, nothing written |

  No journey failed. Each picture opened and looked at:
  - `subsidy.spec.ts/subsidy-tab.png` (changed, desktop-light and desktop-dark): `main`'s picture of J4's Subsidy tab (as #352's menu and HR2 left it; it was the merge's one conflicting picture, taken from `main`'s side) with J10's "Packs for the electricity company" section in each of the three gate cards ("No pack has been prepared for this approval yet", and Prepare the pack on the Feasibility gate the flow is at). The page is 1922 px tall on `main` and 2146 px now, as on J10's branch; nothing else moved, the menu's mask included.
  - `subsidy.spec.ts/subsidy-return-dialog.png` and every J10 picture (`discom-packs-card.png`, `print-discom-pack.png`): J10's side, which `main` and VC1 did not change; all verified unchanged.
  - No menu entry, home card or seed row of `main` or VC1 changed any other picture; HR2's and VC1's own pictures verified unchanged.
- **Since the merges:** `origin/main` is still `19776343d`. `origin/feat/vc1-voice-command` moved to `fba3bb18b` ("report: vc1-voice-command prepped after HR2"), which changes only VC1's run file (`docs/runs/phase6/vc1-voice-command.md`) and no migration, so it was not taken in; the lead's merge of `main` after VC1 brings it.
- **Interruption:** the VM restarted during desktop-dark's first update run (nothing from it was committed); the slot's database was made fresh again before every later run, and the build and `node_modules` survived.
- **Commits:** the merges `e40d623e7` (`main` `19776343d`) and `5455b54f5` (VC1 `0f99737d0`); this entry in `d92e94202`, `f89434b1f`, `97a63c525`, `b175a4f16`, `f891b2db7`, `f903949e8`, `0b97ea199` and the report commit; the pictures `b6f82b9b9` (desktop-light) and `8d248e517` (desktop-dark), each before its verify run (the phone wrote none, so there was no separate "Linux baselines" commit to make).
- **Tree:** the scratch branch's final tree is the report commit's `HEAD^{tree}` (the lead compares it after taking this resolution); before this entry's last part it was `570cb85fa`.
- **Verdict:** ahead-prepped on VC1's head. Nothing broke in the merges; no fix and no Prettier commit; `js-budget.json` unchanged. Once VC1 merges, the lead merges `main` into `feat/j10-discom-packs`, takes this resolution (`git checkout prep/j10-discom-packs -- .`) and compares the trees.
