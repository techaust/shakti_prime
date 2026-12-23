# The Inventory Manager opens every order, without prices

| | |
|---|---|
| Branch | `fix/fu-orders-without-prices` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who reads an order, and what of it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 7, Opus 5.6 at high |
| State | built, reported done 23-12-2026 (seat 7) |
| Next step | the review, then the prep: take `fix/fu-sales-truth` in again, renumber the migration, make the pictures |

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

### Done, 23-12-2026, seat 7 (cloud VM, Opus 5.6 at high)

Point 3 is built on `origin/fix/fu-sales-truth`, taken in at `90e2b00dc` by one merge commit (`99fcbe561`). The Inventory Manager opens every order of their companies from Orders, the search, a dispatch, a hold and a stock card, and no price reaches them there. No other role's read changes.

**Built**
- **Who:** `seesOrdersWithoutPrices()`, a person with `inventory.dispatch.write` for the company who does not read both its leads and its customers. Of the seeded roles, only the Inventory Manager.
- **The list:** `/orders` reads `listOrdersWithoutPrices()` for them, with no Total and no Made from.
- **The page:** `components/orders/order-without-prices-screen.tsx`: number, state, customer, site, items, quantities, stock, what it waits for in words, holds, dispatches and returns. The page makes the full read first and falls back on this form when that gives nothing.
- **The links:** the order's number on a dispatch's sheet and on an item's waiting orders is a link; holds and waiting orders now carry the number for this role (`queries/inventory/reservations.ts`).
- **The search** finds the order by its number (`actions/search.ts`, `orderSearchWithoutPricesQuery()`).
- SECURITY §3.2, the journey, its seed and its fixtures. The DTO's `place` was dropped, since no screen shows it.
- The migration is `0415_orders_without_prices_rls` here; the early check above calls it 0414.

**Tests:** the domain file has 29 cases (27 at the early check) and the database file 5. New in this lane: 3 on the real actions and search (`apps/web/tests/orders-without-prices.test.ts`), 5 on which read each page makes (`orders/pages.test.tsx`), 4 on the screen, and a journey of 4 tests in 3 projects.

**No amount reaches the role.** The journey reads every page, page part and action answer of `/orders` before the browser has it and finds no figure of the order, no field of money with a number, no quote and no lead; the same check finds them for the General Manager. The actions, the refusals and the search are walked for money on the real database. With the list and the search made to ignore the role, a new test failed for each.

**Checks, with the commit each ran on.** After `9a07c4ac1` only this journey's spec and this file changed.

| Check | Commit | Result |
|---|---|---|
| `pnpm test:security` in full, on an empty database | `686110eac` | passed on its first run: db 3,560, domain 2,792, web 786 with 3 skipped (none this slice's) |
| `loans`, `dispatch`, `dispatch-gates`, `leads`, `projects`, `orders`, `reservations`, on an empty database, one project after another | `0fee1f249` | passed: 35 tests in each of 3 projects, no retry |
| This slice's journey, same run | `0fee1f249` | failed in all 3 projects: a fault of the test, below |
| This slice's journey, on an empty database, no retries | `0c4e1ee4e` | passed: 4 of 4 in each of 3 projects, first run |
| Whole `pnpm lint` | `9a07c4ac1` | clean, with Node's heap at 9,000 MB; one eslint call over several folders ran out at 4,608 |
| eslint on `apps/web/e2e` | `68d5ef733` | clean |
| `pnpm typecheck`, `format:check`, `copy-lint` | `0c4e1ee4e` | 12 of 12 tasks; clean; clean |
| Unit tests | `9a07c4ac1` | contracts 378, domain 4,273, db 208, web 1,915 with 1 skipped |
| `db:docs`, `machines:docs` | `9a07c4ac1` | nothing stale |
| `pnpm build`, `js-budget` | `0fee1f249` | passed; 137 pages within budget |
| `check-doc-links.py` | `9a07c4ac1` | 2 orphans: this run file and fu-sales-truth's |

No journey compared pictures. The journey's fault: it met the order's whole rupees, 7531, inside a stock bin's random id. `68d5ef733` counts them only as a number standing alone, waits for every answer in flight, and looks for the dispatch it made by its number.

**Plans:** the early check's stand; no definer changed since. The order numbers of holds come from `app.orders_without_prices()` for the ids of one list, which was measured there only as part of the orders list, not in the holds' own read.

**For the lead: `/leads` and its 55 kB limit.** It passed in all 3 projects, and holds none of this slice's words.
- 19 leads weigh 50.3 kB and 3 leads 46.4 kB: 3.9 kB for 16 leads, about 0.24 kB a lead.
- A full page of 50 is then about 50.3 + 31 × 0.24 = 57.9 kB. That is a sum, not a measurement; 58.6 kB was seen once, on a database the suites had filled.
- `js-budget.json` says the limit leaves room for a full page. By this sum it does not. The limit is not touched. `fix/fu-page-weight`, now under fu-sales-truth, changes how the words are sent, so measure it again there.

**For the prep**
- **Take `fix/fu-sales-truth` in again.** It has moved from `90e2b00dc` to `1519a9934`, with the queue under it. A trial `git merge-tree` conflicts in the migration journal, the `0415` snapshot, `data-dictionary.md` and `erd.md` only; the merged tree was not typechecked or tested. Its migrations end at 0423, so this slice's moves after it.
- **Budgets:** there the order page's limit is 212 kB, Orders' 193 and the dispatch's 211. This branch measures 230.6, 241.3 and 228.9 without that branch's savings, so run `js-budget` after the merge.
- **New picture:** `order-without-prices`, in the 3 projects.
- **Pictures to make again,** since the order's number is now a link: `dispatch-sheet`, `dispatch-gates-loan`, `dispatch-gates-panels`. `stock-card` shows an item nobody waits for and should not change.
- The seed adds 3 orders, items and customers to company 1. The pictures read there use the snapshot company, a hub of their own or masked figures, so none should show them.
- **`fix/fu-shell-search`** also rewrites `actions/search.ts`. Its `queriesOf()` must use `orderSearchWithoutPricesQuery()` where `seesOrdersWithoutPrices()` is true, or this role's search loses these orders.

**Decisions the brief did not settle**
- A dealer's order has no total in this role's list, though its page still opens in full, by the lead's answer 2.
- The customer's name on the page is plain text, with no link.
- `readOrderDispatchGates()` still answers this role "not found" for a quote's order; the page uses the read's own reasons.

**Seen, not changed:** on a phone, the Dispatch section's "1 line held for this order" is squeezed beside its two buttons. It is the shared section, the same on the full order page.

**Unfinished:** nothing of the brief. The owner's decision has no row in `docs/11-decisions.md` yet; the lead writes it. Skills loaded: none, as no table or command was added.

## Review
