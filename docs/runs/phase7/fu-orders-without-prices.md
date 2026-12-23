# The Inventory Manager opens every order, without prices

| | |
|---|---|
| Branch | `fix/fu-orders-without-prices` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who reads an order, and what of it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 7, Opus 5.6 at high |
| State | built, reported done 23-12-2026; dealers' orders without prices too, reported 23-12-2026 (seat 7, lane 620); both reviews' findings fixed and the price list closed to the role (seat 7, lane 720) |
| Next step | the prep: take `main` in again, move the two migrations (`0446`, `0447`) after its last, make the pictures |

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

### Dealers' orders without prices too, 23-12-2026, seat 7 (cloud VM, Opus 5.6 at high)

Lane 620, on the owner's answer of 23-12-2026 to question 2 above: a dealer's own order opens for the Inventory Manager without prices, so they have one form for every order. This replaces what the entry above says of a dealer's page opening in full.

**How they read it before.** `sales_orders_read` gave a dealer's own order to whoever sees the dealer's relationship, and `account_entities_read` shows every relationship to a holder of `crm.account.read` for the company. The lines follow the order. Proformas and payments go by `finance.read`, and quotes by the lead; the role reads neither, before or after.

**The rule now, by permission.** Whoever reads a dealer only because they read every customer of the company also needs `crm.lead.read`, at any scope. Reading a dealer at the team's or one's own scope opens its orders as before. `app.order_search_ids()` asks the same.

| Holds `crm.account.read` for the company | Reads leads | Dealers' orders with amounts |
|---|---|---|
| Accounts, Executive, General Manager, Project Manager, the Chief and Sizing agents | yes | as before |
| Inventory Manager | no | none |

**A role an Executive has customised.** The rule asks for permissions and never for the role's name, so a customised role that reads every customer of the company and no lead **loses the dealers' orders with their amounts as well**, whatever it is called.
- With `inventory.dispatch.write` for the company it gets the form without prices, as the Inventory Manager does.
- Without it, it opens no order. Orders is then an empty list, an order's address is not found, and a customer's page says there are no orders for the customer, as it already said to such a role of an order made from a quote.
- With `crm.lead.read` at any scope it loses nothing. An Inventory Manager's role customised with it opens the dealers' orders in full as before, and with it for the company, every order.

No grant, permission or seed changes, so `customised_at` plays no part, and a hosted database would need the migration alone. Before that migration runs on a database with customised roles, look for roles with the first permission and not the second.

**A person with this role in one company and another role in another** keeps all the other role gives when they view that company. Under All companies the model gives only what both roles share, which holds no read of leads, so there they open no dealer's order with its amounts, of either company. Before, they did. Tested with the General Manager and with Accounts as the other role.

**Built**
- Migration `0416_dealer_orders_without_prices_rls`: the policy, the search, and `app.account_orders_without_prices()`, which answers a dispatcher who reads the customer with the ids of the customer's newest orders.
- The customer's page lists the orders for this role with their date and no total (`accountOrdersWithoutPrices()`, `ordersWithoutPrices` on the DTO); it would otherwise have said there are none.
- The order's number stays, for this role, in the report of orders waiting for stock and its download, in notices and in a customer's loans.
- SECURITY §3.2, DATABASE's definer table, `docs/data`.

**No other role loses anything, by data.** Every seeded role, in its own company, another and both, on both pools, over 24 tables and the search by number: 2,850 reads, recorded before the change and again after it on the same rows. The only ones that differ are the Inventory Manager's `sales_orders`, `sales_order_lines` and search, which are now empty; no role gained a row.

**Tests:** `packages/domain/tests/queries/dealer-orders-without-prices.test.ts`, 30 cases: every role and scope; a dealer of one's own, of one's team, with a lead of one's own; customised permissions; the person with two roles; an agent and a voice session holding this role's permissions, who read no order in either form; every table and definer that holds an order's money; and the role's work on a dealer's order: holds, the report and its download, picking, ready, Send off with the delivery's value on its sheet, and a return. **Seen to fail before the change:** 10 of the 30, and the Inventory Manager's 4 cases in `role-entity-matrix`.

**Expectations changed because they are no longer true,** none removed: the Inventory Manager's in `orders-without-prices`, `sales-lists-across` and `dcr-loan-gates` (who now learns what an order waits for from their own form of it), and two steps of the `dispatch-gates` journey: the "Open the order's loan" link is not offered to this role, whose form of the order has no Loan section, and a payment due is read under "What this order waits for".

**Plans** (`spike:orders`, 20,000 orders, one run each with the old and the new policy): the difference is within what one run varies. `/orders` for an Executive in one company 6.3 ms before and 5.7 after, every company 4.5 and 7.3, the General Manager 3.2 and 2.7, a Lead Converter 4.5 and 4.6, an order typed whole in the search 23.9 and 20.9; `/orders` still reads along `sales_orders_entity_created_idx`. The new definer's read takes 0.3 ms.

**The first full run on an empty database found a fault of this slice** (`5e3c6fd5c`): db 3,560 passed; domain 2,821 passed and 1 failed; the web suite did not start. The first form of the rule asked for a read of leads that covers the dealer, and `commands/orders.test.ts` holds a role that reads every customer and its own leads, which then lost a dealer's order. The rule now asks for a read of leads at any scope, which takes less away; that test is unchanged and passes, and the data comparison above was made again with the new rule.

**`apps/web/tests/orchestrator-scan.test.ts` needs the suites before it, and always did.** "Hands on from the start when its time is spent before any project" expects the scan to stop in company 1. `scanCompany()` asks whether time is up only when a company has a project in progress, so a company with none is passed over. The test's own project is in company 4: on a database where only some domain files had run, company 1 had none and the scan stopped in company 2. After the whole db and domain suites company 1 has 12 projects in progress, and the test passes. Neither the scan nor the test is this slice's, so nothing was changed; giving the test a project of its own in company 1 would end the dependence.

**Checks**

| Check | Commit | Result |
|---|---|---|
| `pnpm test:security` in full, on an empty database | `5e3c6fd5c` | failed: 1 domain test, the fault above |
| `pnpm test:security` in full, on an empty database, the corrected rule | `172ba2a9e` | passed: db 3,560, domain 2,822, web 786 with 3 skipped (none this slice's); `orchestrator-scan` among them |
| Typecheck, whole `pnpm lint` (Node's heap at 9,000 MB), `format:check` | `14192ffca` | 12 of 12 tasks; clean; clean |
| Unit tests | `14192ffca` | web 1,915 with 1 skipped, db 208, domain 4,273 |
| `pnpm build`, `js-budget` | `14192ffca` | passed; 137 pages within budget |
| `orders-without-prices`, `orders`, `dispatch`, `dispatch-gates`, `loans`, `customers`, `reservations`, `returns`, `leads`, on an empty database, one project after another, no retries | `8d777a80e` | failed, for the reasons below |
| The same nine files, on an empty database, seeded once, no retries, pictures not compared | `a3a77d4b1` | passed on that database's first run: 74 of 74 in each of 3 projects, 19 of them sign-ins |
| eslint on `apps/web/e2e`, web typecheck, `format:check` | `a3a77d4b1` | clean |
| `copy-lint`; `check-doc-links.py` | `a3a77d4b1` | clean; 2 orphans, this run file and fu-sales-truth's |

After `172ba2a9e` only this file and this journey's spec, seed and fixtures changed, so the suite and the build stand.

**The first journey run** had 43 passed, 14 failed and 17 not run in each project. No product code was at fault.
- 13 of the 14 were pictures, compared on a machine that does not draw them as the Linux image does: `--ignore-snapshots` was left out. The 17 were later steps of journeys that stopped at a picture.
- One was this journey's check for money, which took the hint for a GST number, a sentence that begins with a digit, for an amount. It now counts a figure only when it stands alone, and still finds the amounts on the General Manager's page.
- The journey's seed had three faults: the dealer was made after the transaction had taken on a user who may not make one; the order's number was the dispatch journey's; and the order had no payment plan, which the dispatch reads as a payment not in. The order is now paid, and the page is checked to name nothing it waits for.

**The journey now** has 6 tests: beside the four of the entry above, the Inventory Manager opens a dealer's order from the dealer's page, reads no price on either page, in their source or in any answer, and takes it to Send off, where the delivery's value shows; and the General Manager reads the same order and the dealer's page with the total.

**Questions for the owner**
1. The Inventory Manager reads some amounts that are not an order's, by the policies as they were, since they are read with the customer: a customer's loan amounts (on the customer's page), a dealer's credit limit and outstanding, and WhatsApp messages: a payment reminder writes the amount due, and the answer to a customer who asks for the status writes the total, so an order's figure can be read there. Should any of these close? Nothing was changed.
2. A dispatch keeps each line's value beside its total. A line's value divided by its quantity is the unit price with GST. Is that to stay, or is the delivery's total enough for the e-way bill?

**For the prep**
- The migration is `0416` here and moves after `0415`, both after `main`'s last. It redefines `sales_orders_read` and `app.order_search_ids()`. No migration new on `main` (`0bbcc1b48`) or on `fix/fu-sales-truth` (`94164a7a4`) touches either; check again at the merge.
- A trial `git merge-tree` with `fix/fu-sales-truth` at `94164a7a4` conflicts in the migration journal, the `0415` and `0416` snapshots, `data-dictionary.md` and `erd.md` only. The merged tree was not tested.
- **Pictures:** `dispatch-gates-loan` changes, as it loses the link. The journey's seed adds three dealers with an order each to company 1, and their dispatches stay on the road there.

**Unfinished:** nothing of the lane. Skills loaded: none, as no table or command was added.

### 23-12-2026, the lead's answers to the first review (seat 15)

- **1, 2, 4 and 5:** fix here (5: the empty list says to pick one company, and SECURITY says why).
- **3, here, since the owner's rule is about what this person sees and not about which slice made it:**
  - the loan's amounts on the customer's page: the loan's state stays, its amounts do not reach the browser for whoever reads no order's amounts;
  - WhatsApp messages sent by itself: every money field of every template (order, quote, reminder, status answer) reads "an amount" for them, from the server, as in the answer to seat 6's finding 2. What a person typed is not changed, and SECURITY says so;
  - Mark ready and the dispatch show the delivery's total alone; the printed challan keeps its values, which the law asks for;
  - `dealer_terms.credit_limit` and `dealer_outstanding.outstanding`: refuse the role by policy if no page of theirs needs it; else name the page.
- **The price list** (`pricing.read`, a seeded grant) waits for the owner, who is asked today. Leave the grant as it is, and write the test so that one line changes if it goes.
- **6:** the owner's row is on the branch docs/status-23-12 and reaches `main` tonight.

### 23-12-2026, the owner's answer on the price list

**The Inventory Manager loses `pricing.read`.** Build it here: the seeded grant goes (`packages/db/seeds/role-permissions.ts`), SECURITY §3.2's matrix, the role matrix's test and the menu follow, and a role an Executive has customised is not touched. Then look at every page and answer that role uses for one that leaned on the grant: items, stock, dispatch, returns, purchase orders, labels, search and Ask still work and show no price; what cannot work without it says so in a plain sentence, and is named in the report.

### Fixes, 23-12-2026, seat 7, lane 720 (cloud VM, Opus 5.6 at high)

**Merged:** `main` twice, `1d9eade01` (`a2fce8e54`) and `809114a64`, with fu-group-writes and fu-shell-search (`a72129601`). The slice's migrations are `0446_orders_without_prices_rls` and `0447_dealer_orders_without_prices_rls`. No migration new on `main` names `sales_orders_read`, `app.order_search_ids()`, `dealer_terms_read` or `dealer_outstanding_read`. `0447` was changed in this lane, so a database that ran an earlier copy of it needs to be made fresh; none is hosted.

**Seat 15's findings**

| # | Answer | Test, seen to fail without the change |
|---|---|---|
| 1 | `orderNamesForDispatcher()` asks 500 orders at a time | the download of 501 backorders, each with its number (`domain/tests/queries/no-order-amounts.test.ts`) |
| 2 | `app.account_orders_without_prices()` no longer asks how the customer is read: its caller lists every order of the company already | a Store Manager given `inventory.dispatch.write`, reading a customer by a lead |
| 3, loans | the state, the lender and the order's number; both amounts null from the query. The policy of `customer_loans` is as it was | `listAccountLoans()` in the same file; `account-screen.test.tsx` |
| 3, chats | seat 6's 2 below | |
| 3, line values | seat 6's 3 below | |
| 3, dealer's credit | the policies of `dealer_terms` and `dealer_outstanding` refuse the role; no page of theirs reads either | each role on both pools; `role-entity-matrix.test.ts` |
| 3, price list | closed, below | |
| 4 | goes with the loan's amounts: the number stays, with no amount beside it | as 3, loans |
| 5 | the empty list says to choose one company; SECURITY §3.2 says why | `orders/pages.test.tsx` |
| 6 | the lines my script cut from the report in `14192ffca` are back (`d34ba5c07`) | |

**Seat 6's findings**

| # | Answer | Test, seen to fail without the change |
|---|---|---|
| 1 | seat 15's 1 | |
| 2 | In a message no person sent, `readWhatsAppThread()` puts a private mark in place of every amount, and the page's server puts the words "an amount" there. It covers the order's and the quote's message, the reminder (its payment link loses the amount), the answer to STATUS and any later template. What the customer got and the stored row do not change | `web/tests/no-order-amounts.test.ts` fills every live milestone's template, the reminder and the status answer with the workers' own functions; `hidden-amounts.test.ts` (15) |
| 3 | the sheet and Mark ready give the total alone; the lines' values are null from the query; the challan is as it was | `dealer-orders-without-prices.test.ts`, the journey |
| 4 | SECURITY §3.2, "Whoever reads no order's amounts", names what is closed and what remains | |
| 5 | no Leads and no Quotes sections, and a sentence that names no leads, for whoever reads none | `account-screen.test.tsx`, the journey |
| 6 | a cancelled order passes no availability, so the column goes | `orders/pages.test.tsx` |
| 7 | a follow-up, below | |
| 8 | the text takes the row, the buttons go under it on a phone | no test; still to be looked at on a phone, with the journeys |

**The price list.** `inventory_manager` leaves `pricing.read` in the seed, SECURITY's matrix and the tests; Price lists leaves the menu and `/price-master` is the not-found screen.
- **A database already seeded:** `db:seed` replaces the grants of a role no Executive has customised as a set, so the grant goes at the next `db:seed`, which every migrate run ends with. A customised role keeps it. `seeds.test.ts` proves both. There is no migration.
- **What leaned on the grant:** only the catalogue (`/catalogue`, `/catalogue/kits` and their four reads, which also feed the item pickers of stock counts, purchase orders and vendors). It carries no selling price and opens now with `pricing.read` or `catalogue.write`, which the role holds. The end of an import of items leads there by the same rule.
- **Works as before, with no price:** stock, dispatch, returns, purchase orders (supplier rates, by `procurement.rate.read`), labels, the search, Ask (its item lookup has no price; its order, sales and credit lookups are not offered to the role).
- **What cannot work without it:** the price lists' page, and the price tier's name on a customer's page, which is left out.

**The merge with fu-shell-search**, two clashes no conflict showed:
- the box's one statement now searches orders through `orderSearchWithoutPricesQuery()` for this role, and only for whoever may open an order's page;
- the page that says a record belongs to another of your companies asked row security, which shows this role no order: it now asks the slice's own read.

Five tests fail without the two: three of `main`'s as they stood, and two new ones.

**Seen to fail:** with the code and policies of `a2fce8e54` put back, 9 of 39 domain tests, 2 of 11 web tests, 6 of 22 unit tests and 5 of 101 database tests failed; without the search's part, 5 of 63. All pass with the change.

**Tests of `main` I changed:** `record-place.test.ts` (an order is found where row security shows it, or by the slice's read), `role-entity-matrix.test.ts` (the two credit tables), `list-actions.test.ts` (the catalogue's grant), `apps/web/tests/orders-without-prices.test.ts` (the box's new answer; the customer's own id is allowed in the customer hit alone).

**Checks**
@@CHECKS@@

**Decisions the brief did not settle**
- Who "reads no order's amounts" is one function, `readsNoOrderAmounts()`: no `crm.lead.read`, and customers read for the whole company or not at all. Of the seeded roles it is the Inventory Manager and HR, who opens none of these pages.
- An amount is found by how it is written (a rupee sign, Rs, INR, rupees, lakh, crore), so a later template needs no list. A figure written with none of these is not found.
- A message a person sent, an assistant's draft a person sent among them, stays as typed.
- The rows of `whatsapp_messages` and `customer_loans` are not narrowed: the query leaves the amounts out.
- A delivery of one line tells that line's value by its total, which the lead's answer accepts.

**Follow-ups**
- `app.line_availability()` counts goods on the road as held and not yet dispatched (seat 6's 7). It needs a figure for goods sent and not delivered, a migration of that function and a word on the order's page.

**For the prep:** the Inventory Manager's pictures change (the menu loses Price lists; the dispatch sheet its values column; the customer's page two sections). None was made here.

### Pictures, 23-12-2026, seat 7, lane 775 (cloud VM, Opus 5.6 at high)

**Code pictured:** `a7b950f7c`, built after removing a `.next` older than it. `84a143c20`, taken in by a fast-forward, adds pictures and one line of the data dictionary, no code. Only `orders-without-prices`, `dispatch-gates` and `dispatch` were run, in the Linux image, each run on a fresh database.

| Project | Update (`changed`), at `a7b950f7c` | Verify with the lead's pictures of `84a143c20` and the new one | Verify as committed (`b1a7d7dc3`) |
|---|---|---|---|
| desktop-light | 37 passed | 1 failed, 1 flaky, 2 not run, 33 passed | 37 passed |
| desktop-dark | 37 passed | 1 failed, 1 flaky, 2 not run, 33 passed | 37 passed |
| phone | 37 passed | 1 failed, 1 flaky, 2 not run, 33 passed | 37 passed |

37 is the project's 18 journeys and 19 sign-ins. The one failure in each project is `dispatch-gates-panels`, still the old picture (10,716 and 10,784 pixels; on the phone 1,793 against 1,737 pixels high). The flaky one is the loan's journey: it passed first, then the retry of the file could not make its dispatch a second time.

| Picture, in the 3 projects | Whose stands | What changed and why |
|---|---|---|
| `order-without-prices` | this lane's, new | the order opened by the Inventory Manager: state, customer, site, what it waits for, items, holds, Dispatch; no amount |
| `dispatch-gates-panels` | this lane's | the order's number is a link; the lines lose "Value with GST"; on desktop the menu's mask is one entry shorter (Price lists) |
| `dispatch-gates-loan` | the lead's; this lane's came out the same, pixel for pixel | the same three, and "Open the order's loan" is gone |
| `dispatch-sheet` | the lead's; this lane's came out the same, pixel for pixel | the same three |
| `dispatch-list`, `dispatch-picking`, `serial-dcr` | the old ones | nothing changed |

Each new or changed picture was opened beside its old one. The three dispatch sheets still show the delivery's total, "Value with GST", as the lead's answer to finding 3 keeps it.

**Seen, not changed:** in `order-without-prices` on desktop, the buttons of a hold (Extend, Move, Release) take two lines and touch the row's edges. The panel is `main`'s and the slice did not touch its layout. The picture lays a table with a masked date out in equal columns (`e2e/support/snap.css`), which makes the buttons wrap; by their widths they fit on one line in the browser at this size, which I did not look at. A cell of the shared grid has no space above and below, so on a narrower screen they could touch there too.

## Review

### Review 1 (seat 15, lane 709)

Reviewed at `4d7f3ea08`, 23-12-2026, Opus 5.6 at high. "Before" is `90e2b00dc`, the branch's merge base with `main` (it holds `fu-sales-truth`), with migrations up to `0414`. The policy and `app.order_search_ids()` were compared with `origin/main` at `1d9eade01`.

**Verdict: no critical or high finding in what this slice changes. Findings 1 and 2 are medium with small fixes, best made before the merge.** By data, the slice's own reads give the Inventory Manager no price, total or payment of an order, and no other seeded role reads anything different. The owner's rule is still broken in four places that were so on `main` (finding 3).

| # | Severity | Where | What is wrong, and for whom | Smallest fix |
|---|---|---|---|---|
| 1 | medium, confirmed, added by this slice | `packages/domain/src/queries/sales/orders-without-prices.ts:257-267`, called from `queries/inventory/reports.ts:566` | `orderNamesForDispatcher()` passes every order id at once to `app.orders_without_prices()`, which refuses more than 500. The download of orders waiting for stock asks for up to 10,001 rows, so once more than 500 orders of a company wait, the Inventory Manager's download fails. It worked before. | Ask in groups of 500 inside `orderNamesForDispatcher()`, with a test of 501 orders through `readInventoryReportWhole()` |
| 2 | medium, confirmed, added by this slice; no seeded role is affected | `packages/domain/src/queries/crm/customers.ts:583-587`; `0416_dealer_orders_without_prices_rls.sql`, `app.account_orders_without_prices()` | The customer's page swaps the full list for the one without prices for anyone `seesOrdersWithoutPrices()` picks, and that definer asks only for `crm.account.read` over the relationship. A customer is also readable through a live lead. A role customised in Admin, such as a Store Manager given `inventory.dispatch.write`, loses the orders of their own leads' customers from the page. | Drop the `scope_ok` line (this person already lists every order of the company with the customer's name), or repeat the lead rule of `account_entities_read` |
| 3 | against the owner's rule of 23-12-2026; confirmed; **already so on `main`**, so not this slice's to block | see "Where the rule is still broken" | The Inventory Manager reads loan amounts, order and quote totals and payments due in WhatsApp chats, each delivery line's value, and the price list | A slice of its own; the lead decides whether it goes before this merge |
| 4 | low, confirmed, added by this slice | `packages/domain/src/queries/crm/loans.ts:265-268` | The customer's page now names a quote's order beside its loan's amount for the Inventory Manager. Before, the number was empty. It ties an amount to an order. | Goes with the loan amount in finding 3; until then, leave the number out for this role |
| 5 | low, confirmed, added by this slice | `0416`, `sales_orders_read`, with `seesOrdersWithoutPrices()` | A person who is Accounts in company 1 and Inventory Manager in company 2 finds Orders empty under "All companies" (50 on the first page before). Each company alone still answers. The view keeps only the permissions held in both, which leaves customers without leads or dispatching. | Say so in SECURITY §3.2, or have the empty list tell them to pick one company |
| 6 | low, confirmed | this file | `14192ffca` cut the report: "the four of the entry above" points at text no longer here (it is in `51e4f49b1`, 174 lines). The prep notes compare with `main` at `0bbcc1b48`; `main` now ends at `0441`, so the two migrations go after that. DECISIONS on `main` has no row for the owner's answer of 23-12-2026. | The prep restores the entry and renumbers; the lead adds the row |

**Reproductions** (calls as the principal, slice code then "before" code, same rows)
- **1.** 500 orders waiting: 500 rows on both. 501 waiting: slice, `22023 orders_without_prices: at most 500 orders`; before, 501 rows. Accounts gets 501 rows on both.
- **2.** `loadAccount360()` for a customer whose lead the Store Manager owns, one order of 54,321.00. Store Manager as seeded: the order on both. With `inventory.dispatch.write` for the company: slice, `orders: [], ordersWithoutPrices: []`; before, the order with its total.
- **4.** `listAccountLoans()` as the Inventory Manager: slice, `["VOX/f69118","234567.89"]`; before, `[null,"234567.89"]`.
- **5.** `loadUserGrants()` and `resolvePrincipalFromGrants()`, then the list the page picks: company 1, 40 orders with totals; company 2, 40 without; all companies, 0 (before, 50). General Manager or Project Manager with Inventory Manager: 50 without totals under all companies.

**Where the rule is still broken** (all on `main` before this slice)

| Place | Evidence, as the Inventory Manager |
|---|---|
| Loan amounts on the customer's page (`components/loans/account-loans.tsx:50`) | `listAccountLoans()` answered `2100100.88` |
| WhatsApp chats on the customer's page (`account-screen.tsx:285`) | `readWhatsAppThread()` returned a payment reminder with `"Advance","77,123.45"`. By reading only: the order confirmation (`workers/messaging/milestones.ts:39`) and the status answer (`workers/messaging/answers.ts`) write totals into the same chats |
| Each line's value on the dispatch and the printed challan (`dispatch-sheet.tsx:177`, `print/challan-template.ts:201`) | `readDispatchSheet()` gave 8,935.41 for 3 of 4 units; divided by 3 and times 4 that is 11,913.88, the order line's exact total. Only the delivery's total is within the rule, and for a delivery of one item that total gives the same |
| The price list (`pricing.read`, a seeded grant), with the dealer's tier named on the customer's page | `listPrices()` answered an item at `1717.17` on the Dealer price list. Tier price times quantity is the order's price before tax |
| By database select only, on no page found | `dealer_terms.credit_limit` and `dealer_outstanding.outstanding` answer on both pools. `listDealerCredit()`, `dealerCreditHistory()` and `homeCredit()` refuse the role |

The order's page also says in words that a payment, a loan or the customer's credit is awaited, with no figure, as the brief asks.

**Checked and sound**
- **Every role, by data.** 19 roles (staff, agents, system), companies 1, 2, both and none, both pools, 204 tables and the order search: 31,008 reads each side. Only `inventory_manager` differs, and only in `sales_orders`, `sales_order_lines` and `app.order_search_ids()`, which now answer nothing. 12,274 answers of the domain's reads each side: again only that role differs. `ordersWithoutPrices: null` is the one new field for others.
- **What the Inventory Manager can select.** Each order had its own planted total, unit price, proforma, milestone and payment. None was found in any table on either pool. 415 definers called with real order ids answered none of them.
- **The definers.** Permission checked in the body, people only, empty `search_path`, executable by `app_user` and `app_reader` only; the shared check is no request role's.
- **Against `main`'s latest text.** Only `0117` and `0135` define the policy and the function there. Each gains the one lead condition and nothing else. Over 25 pairs of lead and customer scopes, only "every customer, no lead" changes (40 orders to 0). Policy and function agree for people; for an agent with customers at own or team scope they differ in 40 of 300 cases, the same 40 before.
- **Other ways in.** The ten library reports, sales, credit and cash on Home, order payments, reminders, ageing, projects, quotes and proformas refuse the role. Notices carry no amount.
- **Tests.** The changed assertions in `dcr-loan-gates`, `sales-lists-across` and the role matrix follow the new rule; none is weakened. DATABASE and SECURITY match the code.

**Plans at volume** (80,091 orders, 60,087 of them dealers', 160,090 lines, 26,093 relationships, 20,048 leads; `explain (analyze, buffers)`, two runs on each pool; 40 s with the seeding). Range in ms:

| Read, company 2 | Before | After |
|---|---|---|
| `/orders`, Executive | 15.6 to 19.2 | 12.5 to 20.9 |
| `/orders`, General Manager | 12.6 to 32.0 | 12.3 to 17.2 |
| `/orders`, Accounts | 12.3 to 13.8 | 12.4 to 27.1 |
| `/orders`, Sales Team Lead | 15.0 to 21.5 | 14.4 to 21.1 |
| `/orders`, Lead Converter | 17.4 to 23.7 | 17.9 to 25.2 |
| Search by number, those five roles | 7.4 to 20.2 | 7.6 to 14.3 |

Once the first run had warmed the cache, the pages read are the same before and after for each of these roles, so the spread is noise. The new reads for the Inventory Manager: the list 0.9 to 3.3 ms, by part of a number 1.8 to 4.0, the search 6.8 to 10.1, a customer's orders 0.6 to 1.5.

**Suites run here,** through the lock: domain 97 passed (5 files), the two database files 425, the role matrix 98 (after my probe rows were cleared; it could not start with them there), web 3, web unit 9. The full suite was not repeated: after `172ba2a9e`, where the builder reports it passing on an empty database, only this file and the journey's spec, seed and fixtures changed.

**Not checked**
- No journey was run: `orders-without-prices.spec.ts` and `dispatch-gates.spec.ts` were read only. No picture was looked at, and the branch has none for the new screen, so layout, dark and phone width wait for the prep.
- The merged tree was not built or tested. A trial merge with `main` at `1d9eade01` conflicts in the journal, the `0415` and `0416` snapshots, `data-dictionary.md` and `erd.md` only.
- `readInventoryHome()` was not compared (my call's input was refused). Three definers could not be called by the sweep: `playbook_check_candidates`, `copilot_brief_started_at`, `tally_cursor_move`.
- Lint, typecheck, build and the JavaScript budget are the builder's results, not run again.

### Second review (seat 6, lane 710), 23-12-2026, Opus 5.6 at high

Reviewed at `939014e38`: `git diff 90e2b00dc..HEAD`. `90e2b00dc` is both the merge base with `main` and the commit of `fix/fu-sales-truth` that `99fcbe561` merged, and `main` holds that branch now, so nothing of it is in the diff.

**Verdict: one high finding blocks the merge.** The order's own page, list, search and answers hold no price. The medium findings 2 and 3 need the owner's answer, because an order's figures are still one click away from it.

| # | Severity | Where | What is wrong, and how a person meets it | Fix |
|---|---|---|---|---|
| 1 | **High**, confirmed | `packages/domain/src/queries/sales/orders-without-prices.ts`, `orderNamesForDispatcher()`; called by `queries/inventory/reports.ts`, `backorderRows()` | The Backorders download reads up to 10,001 rows and passes all their orders to `app.orders_without_prices()`, which refuses more than 500 (`22023`). With 525 orders waiting in the company, the Inventory Manager's *Download file* gives no file and says "Some details don't fit together. Please check them and try again."; the General Manager's works, and the Inventory Manager's works with 15. Before this slice the file came, without order numbers. | Ask in groups of at most 500 ids in `orderNamesForDispatcher()`, with a test of 501 orders through `readInventoryReportWhole()`. The definer's limit stays. |
| 2 | **Medium**, confirmed; the owner's answer | `apps/web/src/workers/messaging/milestones.ts:35-41`; the customer's page | The WhatsApp message sent by itself when an order is confirmed carries the order's total, and the one for a quote carries the quote's. The Inventory Manager reads the chat on the customer's page, just above the list of orders without prices: "Filled in: LANE/SO/CLEAR, ₹65,880.05" (I put that message in by SQL, as the platform queues it). Question 1 above names only the reminder and the answer to a status question; this one goes for every confirmed order of a customer on WhatsApp whose company has the template. The read is older than this slice. | Add it to question 1 before the owner answers. If it is to close: leave the values out of the chat for whoever `seesOrdersWithoutPrices()`, on the server. |
| 3 | **Medium**, confirmed; the owner's answer | `queries/inventory/dispatch.ts:297`, `dispatch-sheet.tsx`, the challan's PDF | *Mark ready* shows each line's value with GST and the total, before anything leaves and even while the payment holds the order: ₹3,765.65 for one pump is its unit price, ₹6,284.37 is the dealer's whole order. *Cancel dispatch* is still offered to take it back, so any order with stock held can be priced this way. *Open challan* prints the same figures, and earlier challans stay open to the role (`challan_pdf`, read with `inventory.stock.read`). Question 2 above names the line's value but not the challan. The read is older than this slice. | Add the challan to question 2. If only the total is needed, drop the lines' values on the server for whoever `seesOrdersWithoutPrices()`; whether the challan must print them is for the CA. |
| 4 | **Medium**, confirmed | `docs/07-security.md:251` | "only that role reads no order's amounts" is untrue while 2 and 3 stand. The next bullet says a delivery keeps its value, but not that each line's is shown, nor the challan or the chat. | Say that the role does not open the order's own amounts, and name the three places where a figure remains. |
| 5 | **Medium**, confirmed | `account-screen.tsx:231`, `:723`, the Leads section; `en.json:5079` | On the customer's page three sentences are false for the Inventory Manager: "You can see this customer through your leads" (they read none), "No leads for this customer in this company." and "No quotes for this customer in this company yet.", above ten orders, every one made from its quotes and leads. The copy is older; the slice made the orders true and left these beside them. | Leave the Leads and Quotes sections out for whoever reads no lead, and give `readOnly` a sentence that names no leads. |
| 6 | **Low**, confirmed | `orders/[entityId]/[orderId]/page.tsx` (`lineStock`), `order-without-prices-screen.tsx` | A cancelled order says "Not kept in stock" beside pumps the godown stocks, because `app.line_availability()` answers no line for a cancelled order. The full page is given the same data. | Pass no availability for a cancelled order; the column then goes. |
| 7 | **Low**, confirmed | `app.line_availability()` (0391) | After Send off the order's page says "In stock, 1 held, 0 dispatched" above "No stock is held." and a dispatch on the road: "held" is the ordered quantity less what waits, and "dispatched" counts only delivered goods. Older than this slice, and now on the page the dispatcher works from. | A follow-up: count goods on the road apart from those held. |
| 8 | **Low**, confirmed | `make-dispatch.tsx:32-33` | At 400 px "Journey godown: 1 line held for this order" is squeezed into a column 27 px wide and 176 px high, touching *Deliver from here*. The file is as on `main`. | `basis-full sm:basis-0` on the text, so the buttons go under it. |

**What I ran**
- **The browser**, on the production build, a fresh seed, and 15 orders I added by SQL: held for the limit and for an overdue invoice, not confirmed, loan applied, loan turned down, no payment plan, partly delivered, delivered, invoiced, closed, cancelled, of quotes and of dealers (510 more for finding 1). As the Inventory Manager, at 1280 px and at 400 px, I opened all 17 with the journey's two; used the list, Load more, the search, the Held filter and the ⌘K search; and took a dealer's order from its page to Send off, and one made from a quote up to its refusal for the payment.
- **The search for figures**, in every page, page part, server action and `/api` answer, before the browser had it: each order's total, and on its own page also its subtotal, unit prices, line totals, loan, limit and exposure (tax by its field's name), raw, with commas, in paise and as whole rupees; also any `₹`, any money field with a number, amounts in words, and the ids of the lead and the quote. **None on any order's page, list, search or refusal.** The same search on the General Manager's 17 pages finds them on every one.
- **The database**, as this person on both pools: every table read whole, and all 79 functions of `app` that take one id, called with the ids of orders, dispatches, challans, customers and loans. Order figures come only from `dispatches` and `dispatch_lines`, and loan amounts from `customer_loans`; the functions gave none. The chat of finding 2 was added after this sweep. With `crm.lead.read` added, the same sweep finds orders, their lines and quotes.
- **Suites**, one file at a time, on the seeded database: the slice's two domain files (59 tests), `reader-parity` (8), its database file (5), its web file (3), and the unit tests of the orders pages, components and menu (25). All passed. I did not run `pnpm test:security` again, nor the slice's own journey.

**Read, and found sound**
- The five new definers: a person, the permission and the company checked in each body through one function that no request role may run, `search_path` empty, no money column, execute revoked from `public` and `readonly_reporter`. The DTOs are strict and have no field for money; no price is fetched and hidden on the page alone. An order of another company, or under the wrong company's address, gives the not-found screen.
- The full page's own reads (order, loans, payments, reminders) run for this person too and come back refused, with no figure in the answer.
- **Assistants:** Ask offers the lookups of orders, quotes and sales only with `crm.lead.read`, and dealer credit only with `sales.credit.write`; a question about an order's total, on the stand-in model, gave no figure. The role holds no `voice.use`, and an agent or a voice session is refused by the definers. The Agent Inbox shows this role every suggestion of the company: a draft quote's lines without prices, and a WhatsApp reply's words, which I did not search for amounts beyond the seed's.
- **Files:** quote, signed quote and proforma PDFs stay closed (`crm.lead.read`, `finance.read`). The challan is finding 3.
- The sentences of "What this order waits for" are true for each case above. With no payment plan the page says a payment is not in, which is how the dispatch treats it.

**For the prep:** `main` is at migration `0440` now, so the two move after it; a trial merge with `454de48a4` conflicts in the journal and the two snapshots only, and no migration new on `main` names `sales_orders_read` or `app.order_search_ids()`.

**Not checked:** the merged tree with `main`; dark theme; a person with several companies in the browser (read in the tests only); kit lines on the page (the seed has no kit); the phone app's sync; a live model; plans on a large table.

### Check of the fixes (seat 6, lane 773), 23-12-2026, Opus 5.6 at high

**Verdict: it may merge once its checks on GitHub are green.** Nothing found has to change first. Every finding of both reviews is mended but the second review's 7, the follow-up named above. Two low points are left, both in this file.

Read at `f00a18b04`: `git diff 24e87d782..HEAD`. `24e87d782` is the head of `fix/fu-visits-end` there, which holds `main` at #474 (`e3b147768`), so the diff holds nothing of either. The commits since, up to `10b324cad`, change pictures, the data dictionary and run files only.

| # | Severity | Where | What | Fix |
|---|---|---|---|---|
| 1 | low, confirmed | this file, "Fixes", under **Checks** | `@@CHECKS@@` stands where the lane's results belong, so no result of the fixed code is written down; the same part names the migrations `0446` and `0447`, now `0453` and `0454` | the results of the pull request's own run, and the two numbers |
| 2 | low, by reading | SECURITY §3.2, "Whoever reads no order's amounts" | A price list put in the Knowledge Vault for all staff is found by this role in the vault's search and in Ask, whose tool names price lists among what it finds (`ai/ask/tools.ts:108`). The seed has none | a line in SECURITY's "still told" list: whoever uploads a price list chooses who may find it |

**Every other role reads exactly what it read.** Compared on the same rows, with this branch's three policies and `app.order_search_ids()`, then with `main`'s text of them. I put that text into this slot's database and took it out again; the policies and functions were compared equal afterwards.
- **Tables and functions:** every seeded role (people, agents, system) and 31 made-up sets of lead and customer scopes, with and without `sales.credit.write`; companies 1, 2, all and none; both pools; every readable column of every table, the order search and, for the seeded roles, each function of `app` that takes one id. 121,123 reads each side.
  - Of the seeded roles only the Inventory Manager differs: `sales_orders`, `sales_order_lines`, `dealer_terms`, `dealer_outstanding` and the order search now give nothing.
  - Of the made-up ones, only a reader of every customer who reads no lead differs. Without `inventory.stock.read` they also lose the dispatches they read through such an order; no seeded role is one.
- **The domain's answers:** this branch's code on its policies, against `24e87d782`'s code on its own, for every seeded role but the Tally connector: customer pages, loans, dispatch sheets and gates, chats, drafts, orders, holds, backorders, notices, the box, the catalogue and the inbox. 13,824 answers each side. Only the Inventory Manager differs, beside the customer page's two new fields.

**The Inventory Manager, in the browser** (production build, 1280 px and 400 px, the 15 orders of the second review and 510 more, every answer searched before the browser had it):

| What | Seen |
|---|---|
| Chats | "an amount" in the order's, the quote's and the reminder's template, the status answer and an assistant's own reply; the payment link without its amount. A colleague's typed figure stays, as decided |
| The chat's search | there is none. The box finds nothing for "65880" or "65,880.05", and the order for its number |
| The draft beside the chat | an undecided reply naming ₹80,551.65 reached neither the chat nor the inbox; the General Manager got it in both |
| Loans, dealer's credit | state, lender and order's number; no row of either credit table on either pool |
| Orders | all 17 opened at both widths; no figure in any answer |
| Dispatch | a dealer's order to Send off on the phone: the total on the sheet, no line's value, and the challan's PDF with its line and total |
| The price list | not in the menu; `/price-master`, `/orders/new`, `/quotes/new`, `/dealer-credit`, `/settings/tax` and a quote's PDF give the not-found screen; `price_lists` and `price_list_items` no row on either pool, and rows again with the grant added |
| Their work | home, catalogue and kits, vendors, purchase orders, receipts, stock, counts, returns, leftovers, warranty and reports open, with no script error and nothing wider than the phone |
| Files | the Backorders download with 525 orders waiting is the same size as the General Manager's |

`customer_loans` and a dispatch line's value still answer this role by a database select alone, as SECURITY says of the first; no page, action or file but the challan carries them.

**The findings.** I planted each fault again and took it out, except where a row says otherwise

| Finding | Mended | The test that failed with the fault |
|---|---|---|
| Second 1, first 1: more than 500 orders | yes | `no-order-amounts.test.ts`, the download (`22023`) |
| Second 2, first 3: chats | yes | web `no-order-amounts.test.ts`; 8 of 15 in `hidden-amounts.test.ts` |
| Second 3, first 3: a line's value | yes | `dealer-orders-without-prices.test.ts`, "holds, picks, readies and sends it" |
| Second 4: SECURITY | yes, read against the code | none |
| Second 5: the customer's page | yes | `account-screen.test.tsx` |
| Second 6: a cancelled order | yes | `orders/pages.test.tsx` |
| Second 7: "1 held · 0 dispatched" after Send off | no, the follow-up | none |
| Second 8: the text beside the buttons on a phone | yes, looked at at 400 px | none; the picture `order-without-prices` holds it |
| First 2: a customer read by a lead | yes | `no-order-amounts.test.ts`, with the definer's old text |
| First 3 and 4: loans; dealer's credit | yes | the same file, two tests; the credit one with `main`'s policies |
| First 3: the price list | yes | `seeds.test.ts` and `list-actions.test.ts`, read only |
| First 5: several companies | yes | `orders/pages.test.tsx`, read only |
| The box and the other company's page | yes | `search-records.test.ts`, `record-place.test.ts`, web `orders-without-prices.test.ts` |

**The buttons of a hold,** which the pictures' lane left open: in the browser at 1280 px Extend, Move and Release stand on one line inside the row, so the two lines are the picture's equal columns.

**The merge:** on `main` and on `fix/fu-visits-end`, `0117` alone defines the three policies and `0135` alone the function. `0453` and `0454` start from that text and add the lead condition alone.

**Suites here,** through the lock: 17 test files, the slice's and those it changed, 619 tests, passed. Journeys on this used database, light desktop, pictures not compared: the 7 of `orders-without-prices` and the 67 of ten other stock, dispatch and report files passed. The run took in more files than I named. `loans` failed on lenders my own suites had left, and `margins`, where my 510 newer orders are the likely cause; I stopped the run there, which ended two of `screen-pop`. Those three are GitHub's to show.

**Not checked:** the full security suite and GitHub's checks, still running at `10b324cad`; dark theme by eye; Ask with a live model (the stand-in gave no figure); a person of several companies in the browser; Realtime's messages; the phone app's sync; a template whose amount is written without a rupee sign, Rs or a word, which the worker does not write.
