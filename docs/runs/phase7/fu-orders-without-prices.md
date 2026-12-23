# The Inventory Manager opens every order, without prices

| | |
|---|---|
| Branch | `fix/fu-orders-without-prices` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who reads an order, and what of it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 7, Opus 5.6 at high |
| State | built, reported done 23-12-2026; dealers' orders without prices too, reported 23-12-2026 (seat 7, lane 620) |
| Next step | the review, then the prep: take `fix/fu-sales-truth` in again, renumber the two migrations, make the pictures |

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

## Review
