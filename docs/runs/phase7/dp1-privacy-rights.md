# DP1 DPDP rights requests, incidents and the grievance contact (Phase 7)

| | |
|---|---|
| Branch | `feat/dp1-privacy-rights` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): personal data leaves the system as an export, and erasure |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account) |
| State | briefed |
| Next step | the builder, to its early check |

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
