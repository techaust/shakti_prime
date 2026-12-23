# A right that cannot be decided is refused

| | |
|---|---|
| Branch | `fix/fu-scope-null` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the function every right on a row goes through |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
The review of fu-sales-truth found (its finding 6, reproduced) that a team lead who views All companies can merge away a customer whose lead belongs to another team. `app.scope_ok()` answers null, not false, when the caller holds a permission for a team and the request carries no team; a definer that asks `if not app.scope_ok(...)` then refuses nothing. Row policies are not affected: null denies there. Read that finding first (`git show origin/fix/fu-sales-truth:docs/runs/phase7/fu-sales-truth.md`), SECURITY §3 and the function's latest text. **Needs:** nothing unmerged.

1. **Prove it,** one test for each live definer the finding names (`merge_customers`, `unmerge_customers`, `merge_leads`, `customer_held_by`, `enquiry_holder`, `lead_phone_status`): a team-scoped caller with no team in the request, on a row of another team. Each is seen to fail first, or the report says why it cannot.
2. **Mend it at the root:** `app.scope_ok()` never answers null. No definer is redefined for it.
3. **The whole class.** From the catalogue, every function of `app` that answers a boolean and decides a right, and every place a definer, a check or a trigger negates one or compares with something that may be null (`not f(...)`, `<>`, `not in`). A table in the report: the function, whether it can answer null, who negates it, what happens then. What lets somebody through is mended here, with its test; what only refuses too much is listed. A test over the catalogue then holds that every right-deciding boolean of `app` answers true or false for a request with no team, no person, no company and no role.
4. **The cost.** `scope_ok()` is inlined into the policies. Show the plans of the board, the lead list, the orders and the customers before and after, for a tele-caller, a team lead and an Executive: the same indexes, no slower at p95 beyond the noise. If it stops being inlined, find the form that is.

**Early check:** all four points; there is no screen.

**Files owned:** one migration with `scope_ok()` and what point 3 finds, their tests, SECURITY's line.

**Do not touch:** who holds a right; `app.merge_customers()` itself (fu-joined-customers redefines it), `app.request_covers_group()` (fu-test-suites, fu-group-writes): name a line they need instead.

**Review checklist:** every role by company, narrowed and under All companies: nothing a person may do today for their own rows is refused; an agent and the workers keep their writes; the plans; the catalogue's test fails when the old text is put back.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-scope-null <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-scope-null blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
