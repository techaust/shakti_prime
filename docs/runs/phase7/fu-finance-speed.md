# Finance reads at volume, and the 00:30 lock order (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-finance-speed` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): row-level security on payments, proformas and reconciliation, and two money jobs' locks |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 10, Opus 5.6 at high |
| State | early check reported |
| Next step | the lead's reading of the early check, then a new lane |

## Brief
Two finance reads miss NFR-01's 300 ms, and two nightly jobs can deadlock. Read [finance](../../04-architecture-appendix/finance.md) and the FN1, FN3, TC3 and HR3 run files first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **Which orders a person may read, worked out once per statement.** `app.order_finance_readable()` (defined in `0264_fn1_proformas_rls.sql`) is called per row by the policies of `payment_milestones` and `proformas` (`0264`) and `reconciliation_links` and `payments` (`0325_tc3_reconciliation_rls.sql`). Replace the per-row call with a set-based check that Postgres evaluates once (an initplan or a hashed subplan), with **exactly** the same rows for every role, company and scope. Check `main`'s latest definition of each policy and function before redefining it.
2. **Prove it is the same.** Before changing a policy, write a test that compares, for every role of the matrix fixture in every company, the ids each of the four tables shows with the ids `order_finance_readable()` allows; it passes before and after. Fail closed: with no context set, and with an unknown permission scope, every table shows nothing.
3. **Measure again** with `packages/domain/tests/spike/finance-explain.ts` and `job-costs-explain.ts` at 30,000 orders, on a fresh slot database with nothing else running: ageing (426 to 501 ms p95 before) and the Executive's job-cost summary (356 ms before), each under 300 ms p95. Record the plans and numbers in `finance.md`. If one still misses, say what is left in the plan; do not cache or loosen a policy to get there.
4. **One lock order at 00:30 IST.** TC3's batch match (`packages/domain/src/commands/finance/reconciliation.ts`) locks orders voucher by voucher, and HR3's close (`0357_hr3_incentives_rls.sql`) in id order. `recon_waiting` takes a per-company advisory lock (`0325`); have the close take the same lock first. A test runs both at once on real Postgres and sees no `40P01`.

**Early check:** points 1, 2 and 4 with their tests, and the first measurement.

**Files owned:** the slice's migrations; `packages/domain/src/queries/finance/ageing.ts` and `job-costs.ts`; the two spikes; their suites; `docs/04-architecture-appendix/finance.md`.

**Do not touch:** what any role may read; the tables' grants; the other finance queries; `reconciliation.ts` beyond a comment.

**Review checklist:** no role sees one row more or fewer than before, proven by the comparison test and not by reading; every redefined function and policy starts from `main`'s latest; definers keep their pinned `search_path` and their revoked public execute; the measures were made on a fresh database at the stated volume; the lock test really overlaps the two jobs.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-finance-speed <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-finance-speed blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check: 23-12-2026 (IST), seat 10

Points 1, 2 and 4 are built with their tests, and point 3 is measured. Both misses are now under 300 ms p95, the job-cost summary with little to spare. **The full security suite was not green in one run:** one domain test failed, a known race of J9's (below). **The "after" was not measured on a fresh database.**

**For the lead to decide or check**
1. **The order check is not always "evaluated once", as point 1 words it.** The caller's settings are read once per statement. The orders are then worked out once (a hashed subplan) or found by key, as the planner chooses, and at 30,000 orders it chose by key: about 3 µs a row in place of 26 µs, with no function call. I kept that choice because forcing one set would make the read of a single order's money work out every order.
2. **`app.finance_readable_orders` is a view that runs with its owner's rights,** a first here (the public views are `security_invoker`). It has to be: `sales_orders` is read with `crm.lead.read`, an order's money with `finance.read`. Its own conditions are therefore the whole check, so please review them closely. It shows an id only, has `security_barrier`, and only `app_user` and `app_reader` are granted it; `app_backup` reads it through its default privileges, as it reads every table.
3. **A fresh database** for a clean "after", if wanted: the lead makes it.

**Built**
- Migration `fu_finance_speed_rls` (0414): the view; the four read policies asking it; `app.incentive_orders_paid` and `app.incentive_close_record`, from their only definition (0357), each with one added line that takes `app.recon_waiting()`'s per-company advisory lock before any order. `app.order_finance_readable()` is unchanged.
- `ageing.ts`: one statement for the rows and totals in place of two. `job-costs.ts`: `r.reverses_id is not null` in an anti-join, which changes no row and gives the planner a better estimate.
- The spikes at 30,000 orders, with `finance-volume.ts` for what they share. Four orders in five now come from a lead, so their figures do not compare with G5's.
- Documents: `finance.md` and its line in the appendix's readme, DATABASE §4, SECURITY (FN1's and TC3's lines), `docs/data/`.

**Tests added**
- `packages/db/tests/security/finance-readable-orders.test.ts`, 29 tests. The comparison: every row of the four tables against the function and against the rule written out separately, for 19 roles, 4 companies, 4 actors and both pools; 26 tests passed before the migration and the same 26 after it. Then 3 on the view: equal to the function, its readers and no writer, and the policies no longer calling the function. Fail-closed cases: no context, an unknown scope, no permission, no person, no company.
- `incentives.test.ts`, 2 tests: a match and a close of one company overlapping in each order, each seen waiting on a lock before the other goes on. On the old functions the close was refused with `40P01`; now neither is.

**Measured** (p95 of 20 runs, `app_user` / `app_reader`; the plans and every figure are in [finance.md](../../04-architecture-appendix/finance.md#measured-again-fu-finance-speed))

| Read | Before (fresh database) | After 1 | After 2 |
|---|---|---|---|
| Ageing, as Accounts | 700 / 656 ms | 89 / 94 ms | 88 / 73 ms |
| Ageing, as the Executive | 773 / 727 ms | 86 / 107 ms | 70 / 76 ms |
| The Executive's job-cost summary | 558 / 575 ms | 257 / 250 ms | 278 / 290 ms |

Load average 2.17 falling to 1.38 (before), 2.57 to 1.74 (after 1), 1.92 to 1.68 (after 2), with the heavy lock held each time. The "after" database had been used by the "before" run, two trial runs and the suites. The logs of the "before" and of "after 1" are lost (the scratch folder is shared, and its logs were cleared); their figures were copied first.

**Checks**
- `pnpm test:security`: db 111 files, 3,583 passed; domain 180 files, **2,743 passed and 1 failed**; that failure stopped the run before web, which I then ran by itself: 70 files, 750 passed, 3 skipped.
  - The failure is `visits.test.ts`, "takes one of two picks of different places made at once" (`visit_project_missing` in place of `visit_offer_taken`). The HR3, HR4 and R2 run files record the same one. It passed 4 of 4 times outside the full run. I did not look for its cause or change it.
  - Two test files changed after that run started: the view's readers test, run again (29 passed), and two type casts in `incentives.test.ts`, run again with `collections` and `visits` (89 passed).
- `pnpm typecheck`: 12 of 12 (`@shakti/domain` again after the casts). `pnpm format:check`: clean. ESLint: clean on `packages/db`, `packages/domain/src/queries` and `packages/domain/tests`. Unit tests: `@shakti/db` 208, `@shakti/domain` 4,252 passed. `pnpm db:docs` was run.
- `check-doc-links.py`: one finding, this run file linked from no document; the list of slices in `docs/runs/phase7/readme.md` is left to the lead.
- Not run: `pnpm build` and the journeys (no application or screen file touched), and the whole-repository lint.

**Assumptions**
- `payment_reminders_read` (FN3) still calls the function per row: the brief names four tables.
- The close now waits for a running match of its company even when they share no order, up to the 10 s `lock_timeout`; it is then refused and retried as before.

**Skills loaded:** none; the brief names none.

## Review
