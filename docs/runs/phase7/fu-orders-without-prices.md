# The Inventory Manager opens every order, without prices

| | |
|---|---|
| Branch | `fix/fu-orders-without-prices` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who reads an order, and what of it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 7, Opus 5.6 at high |
| State | point 3 built; the whole security suite and the seven journeys beside this one passed on empty databases, 23-12-2026 (seat 7); this slice's own journey waits for one clean run |
| Next step | a fresh database on 54331 for `e2e/orders-without-prices.spec.ts`, then the done report |

## Brief
The Inventory Manager packs and sends every order, but can open only dealers' orders: one made from a quote is read through its lead, which the role does not read. The lead's advice, told to the owner on 23-12-2026, is that they open every order of their companies, without a price they may not see. Read ADR 0008, SECURITY §3, the policies of `sales_orders` and its lines, and fu-sales-truth's report (`git show origin/fix/fu-sales-truth:docs/runs/phase7/fu-sales-truth.md`) first. **Needs:** nothing unmerged; fu-sales-truth merges first.

1. **What they read:** the order's number, state, customer's name and site as a dispatch already shows them, its items, quantities, holds, dispatches, returns, and the reasons it waits, in words with no amount. **Never:** a rate, an amount, a tax, a total, a margin, a payment's sum, the lead, the quote, the customer's other records.
2. **How:** a narrow read of its own, by a definer or a policy that no other table's policy leans on, with a DTO that has no field for money; the full read of an order does not widen. Who gets it follows a permission the role holds today for dispatching, not the role's name; name it, and say which other roles then have it too.
3. **The list and the page:** Orders lists them, the page opens in this form, the links from a dispatch, a hold and a stock card work, and the search finds the order. No layout changes: parts the person may not see are not there.

**Early check:** points 1 and 2 with the tests.

**Files owned:** the read, its migration, DTO and tests; the order's page and list only where they choose the form; SECURITY's lines.

**Do not touch:** what any other role reads; the price rules; `dispatch-gates.tsx`.

**Review checklist:** every role by company, by data; no amount in the answer, the page, the page's source, an error or the search; a customer shared by two companies; an order of a lead that moved.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-orders-without-prices <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-orders-without-prices blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026, seat 7 (cloud VM, Opus 5.6 at high)

Points 1 and 2 are built with their tests. No screen is touched; point 3 waits for the lane with `continue`.

**What was true first.** The follow-up stands on `main`: `sales_orders_read` reads a quote's order through its lead, and the Inventory Manager holds no `crm.lead.read`, so they opened the dealers' orders only.

**The permission: `inventory.dispatch.write` for the company, people only.** The Executive, the General Manager and the Project Manager hold it too. A test shows that each of them already read every one of these orders in full, so only the Inventory Manager gains. No agent holds it; agents, the platform and voice sessions are refused in the definers as well as in the query. No table, policy or permission changed.

**Built**
- Migration `0414_orders_without_prices_rls` (custom): `app.orders_without_prices()`, `app.order_lines_without_prices()`, `app.order_page_without_prices()`, `app.order_search_without_prices()`, and the check they share, `app.order_dispatcher_entities()`, which no request role may run. None selects a money column, the lead, the quote or the customer's id or phone.
- `packages/contracts/src/dto/order-without-prices.ts`: strict DTOs with no field for money, and the waits as `confirmation`, `credit`, `payment`, `loan`, `loan_rejected`, `stock`.
- `packages/domain/src/queries/sales/orders-without-prices.ts`: `getOrderWithoutPrices()`, `listOrdersWithoutPrices()`, `searchOrdersWithoutPrices()`.
- `queries/inventory/dispatch.ts`: the site's place and address lines became two shared functions; the dispatch reads answer as before. `dispatch-gates.ts`: `loanGateOf` is exported and `dispatchPaymentGate()` added; `commands/inventory/dispatch-shared.ts` uses it.
- DATABASE's definer table, SECURITY §3.2 and `docs/data`.

**Holds, dispatches and returns** need no new read: `readLineAvailability()`, `listReservations()`, `listOrderDispatches()` and `listReturns()` already answer this role for a quote's order, and the money walk covers them. `listReservations()` gives no order number for such an order (`soNo` null), for the screens' lane to fill.

**Tests added: 32**
- `packages/domain/tests/queries/orders-without-prices.test.ts` (27): each of the 11 staff roles in one company, the other and both; agents, platform and voice; a request of no company; each definer called directly across companies; a customer of both companies; a lead that changed owner and was archived; the whole answer walked for money, with a control that finds it in the full read; direct selects as `app_user` and `app_reader` of orders, lines, quotes, quote lines, leads, milestones, proformas and payments; both pools alike; every wait; paging, filters and search.
- `packages/db/tests/security/orders-without-prices.test.ts` (5): callers, the exact columns answered, grants, the limit of 500, no request.
- Entries in `grants.test.ts` and `reader-parity.test.ts`.

**They fail without the change.** With the functions dropped, 15 of the then 26 domain tests and all 5 database tests fail. Each of these also fails at least one test: a line's total put in its description, no person check, no permission check, paging by time alone, a wider policy on `sales_orders`, and the company check taken out of each of the four definers. The first try at that last one passed everything, because the query names the company too; the direct definer test was added for it. All functions were restored from the migration and pass.

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, run 1, on the empty database | failed: db 3,556 passed, 3 failed, all in the new database test (its principals had no row). It stopped there: domain and web did not run |
| Run 2, same database | failed: db 3,558 passed, 1 failed (`fail-closed.test.ts` counts agents; the new test had left two agent rows). Test fixed, the two rows deleted |
| Run 3, same database | passed: db 3,559, domain 2,768, web 750 with 3 skipped (no skip is this slice's) |
| After run 3 | one domain test, the plan script, a migration comment and `docs/data` changed; the two new files were run again: 27 and 5 passed |
| `pnpm typecheck` | 12 of 12 tasks, before the last edits (the plan script's label, the comment) |
| `eslint --max-warnings 0` on contracts, domain, db | clean |
| `pnpm format:check` | clean |
| Unit tests | contracts 377, domain 4,252, db 208 (one failed until `pnpm db:docs` was run) |
| `machines:docs` | no change |
| `check-doc-links.py` | 1 orphan: this run file, which no document links; not from this change |

**No full suite has passed on an empty database**: the only run on one is run 1. The prep lane or CI gives that.

**Plans** (`spike:orders`, 20,000 made-up orders in company 2, as the definers' owner with the values written in)

| Read | Time | How |
|---|---|---|
| The list's whole statement, 50 rows, Inventory Manager | 4.8 ms | the page, then its rows |
| The page, four companies | 0.6 ms | index only scan, `sales_orders_entity_created_idx` |
| The page, deep in the list | 0.3 ms | the same index, on `(created_at, id)` |
| Held for credit | 14 ms | sequential scan once a company |
| A part of a number, four companies | 81 ms | sequential scan once a company |
| Search, a number typed whole | 22 ms | sequential scan; the full search (`app.order_search_ids()`) took 22 ms in the first run of the script |

The two filtered lists grow with the table. They are fine at this size; an index would be a change of its own.

**At the merge with fu-sales-truth.** A trial `git merge-tree` on this branch before its last commits had no conflict; typecheck and tests of the merged tree were not run.
- `dispatchPaymentGate()` and its use in `dispatch-shared.ts` are that branch's own text, copied here so there is one read of the gate. Take its version of both files, plus the `export` on `loanGateOf`.
- `ListOrdersWithoutPricesInput` adds `heldForCredit`, which that branch puts on `ListSalesOrdersInput`: drop the extension then.
- Its `readOrderDispatchGates()` still answers this role `not_found` for a quote's order, since it reads `sales_orders`. This form uses `waits`, from the same two definers.

**Assumptions**
- "Held for credit" is a reason the order waits, so it is said, without the limit, the exposure or the hold's reason.
- A gate that gives no answer counts as waiting, as at the dispatch.
- The cancel reason is left out, being free text that could hold a figure.
- The e-way bill and the panels stay with each dispatch.

**Questions for the owner**
1. `docs/11-decisions.md` on `main` holds no decision for this wider read; the brief calls it the lead's advice, told to the owner. Is it agreed?
2. The Inventory Manager still opens a dealer's own order in full, with its prices, as before. Should those open without prices too? It would narrow a read they have, so nothing was changed.
3. The dispatch sheet already shows this role a delivery's value and each line's value, which come from the order's prices with GST. Is that to stay? It is outside this brief.

**Unfinished:** point 3 (list, page, links, search, journeys). Skills loaded: none, as no table or command was added.

### Point 3, 23-12-2026, seat 7 (cloud VM, Opus 5.6 at high)

**`pnpm test:security` in full, on an empty database, at `686110eac` (`origin/fix/fu-sales-truth` taken in at `90e2b00dc`): passed on its first run**, 29 min 7 s, no suite answered from the cache.

| Suite | Files | Tests |
|---|---|---|
| db | 111 passed | 3,560 passed |
| domain | 182 passed | 2,792 passed |
| web | 71 passed | 786 passed, 3 skipped (none this slice's) |

**Journeys on an empty database, at `0fee1f249`**, one project after another (desktop-light, desktop-dark, phone), pictures not compared: `loans`, `dispatch`, `dispatch-gates`, `leads`, `projects`, `orders` and `reservations` passed in all three projects, 35 tests in each, with no retry. This slice's own journey failed in all three: its check for the order's whole rupees, 7531, met the same digits inside a stock bin's random id. No amount was in the page.

**The journey, corrected in `68d5ef733`** (only the spec file changed):
- the whole rupees count only as a number standing alone, and the General Manager's control must find them so;
- it waits for every answer in flight before it judges, since one test in one run ended while an answer was being read;
- it looks for the dispatch it made, by its number, so an earlier cancelled one does not stop it.

It then passed twice in each project with no retry, but on records already used, after three draft dispatches left by its own failed runs were cancelled through the app. **That is not counted as the clean run.**

**`/leads`** passed its 55 kB limit in all three projects. It weighs 50.3 kB with the tele-caller's 19 leads and 46.4 kB for a caller with 3, about 0.24 kB a lead, and holds none of this slice's words. A full page of 50 would be about 58 kB by that sum, near the 58.6 kB seen once on a database the suites had filled. `js-budget.json` says the limit leaves room for a full page; it no longer seems to. Not from this slice, and the limit is not touched.

## Review
