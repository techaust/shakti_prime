# TC3 Reconciliation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/tc3-reconciliation` on GitHub, from `main` `4a0309a3` (TC2 #314 and FN1 #309 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money: payments from Tally receipts applied to milestones, reversible |
| Usage | briefed 28-11-2026; started at lead 5h 15 %, 29-11-2026 14:25 UTC |
| State | briefed |
| Next step | the builder |

## Brief
Build [phase5 §7.1](../../03-roadmap-appendix/phase5.md#71-tc3-reconciliation) as written, with questions 4 (a), 5 (a) and 11 (a). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables** (the money model, phase5 §5): `reconciliation_links` (a voucher to a proforma, order or project; linked by a person or by the matcher; reversible by a new row, never an update) and `payments` (append-only, from a receipt voucher, applied to milestones in order). The review queue `unlinked_vouchers` is a view under the viewer's own permissions.
2. **The matcher:** the platform-only `finance.recon.match` (add it as ADR 0020 says, redefining `app.platform_only_permissions()` with every key of `main`'s latest) runs on each ingested voucher (TC2's outbox event) and links only by question 5's unique-match rule. A receipt also needs an amount at or below the open balance.
   - A receipt creates a `payment` applied to the order's milestones in sequence (FN1's machine: `part_paid`, `paid`).
   - A sales voucher marks the order `invoiced` (the sales-order machine's `invoice`); fully paid and invoiced orders `close`.
   - A credit note reduces the order's balance.
   - A tombstone or an altered voucher reverses its effects (payments by reversal rows, milestones and the order back by the machines' events) and returns the voucher to the queue.
   - Idempotent: a voucher sent twice is applied once (FIN-02).
3. **The review queue:** `/finance/reconciliation`, the unlinked vouchers with their candidates; Link and Unlink through `finance.recon.write`, audited. Purchase vouchers stay behind `procurement.rate.read`.
4. **Dealer outstanding** (question 11): once a company's connector has synced, `tally_ledgers`' balance replaces the manual entry for that company; the manual command is refused there with a reason naming the sync. The credit check reads the synced figure.
5. **Commission accruals:** if `commission_accruals` exists on `main`, release them on full payment; otherwise record this as HR3's hook.
6. **Journeys:** Accounts links an unlinked receipt and sees the milestone paid; unlinks it and sees it back. With axe and snapshots.

**Early check (Tier A):** once the tables, the matcher, its reversal on a tombstone and their tests are committed, write a short report and push `report: tc3-reconciliation early check`, then stop.

Files owned: `reconciliation_links`, `payments` and the view, and their migrations; the matcher; `/finance/reconciliation`; the dealer-outstanding switch.

Do not touch: TC2's ingest (subscribe to its event); FN1's milestones beyond their machine's events; the connector (TC1, TC4).

Review checklist: links only on a unique match; a receipt never over the open balance; a voucher applied once; every effect of a tombstone or alteration reversed; payments append-only; purchase vouchers behind `procurement.rate.read`.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: tc3-reconciliation <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: tc3-reconciliation blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0284 on 29-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (29-11-2026):** on `main` already: FN1 (proformas and payment milestones), TC1 (`apps/tally-connector`), TC2 (the connector's routes and the `tally_*` tables), HR1 (employees, shifts, holidays and leave), H2, U2, F2. Being built or integrated beside you: `fn3-collections` (reminders and the ageing view; a platform-only key), `tc3-reconciliation` and `fn4-stock-valuation` (each other's neighbours: TC3 owns matching and the receipts, FN4 the valuation comparison), `d2-dispatch`, `f4-attendance-expenses`, `j5-scheduling`, `j6-qc-costs`, `h3-stock-counts`, `r3-warranty`, `j3-documents`.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report
