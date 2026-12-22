# Finance reads at volume, and the 00:30 lock order (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-finance-speed` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): row-level security on payments, proformas and reconciliation, and two money jobs' locks |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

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

## Review
