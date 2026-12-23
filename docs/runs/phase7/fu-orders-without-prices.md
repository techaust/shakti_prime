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

### 23-12-2026, the lead's answers to the first review (seat 15)

- **1, 2, 4 and 5:** fix here (5: the empty list says to pick one company, and SECURITY says why).
- **3, here, since the owner's rule is about what this person sees and not about which slice made it:**
  - the loan's amounts on the customer's page: the loan's state stays, its amounts do not reach the browser for whoever reads no order's amounts;
  - WhatsApp messages sent by itself: every money field of every template (order, quote, reminder, status answer) reads "an amount" for them, from the server, as in the answer to seat 6's finding 2. What a person typed is not changed, and SECURITY says so;
  - Mark ready and the dispatch show the delivery's total alone; the printed challan keeps its values, which the law asks for;
  - `dealer_terms.credit_limit` and `dealer_outstanding.outstanding`: refuse the role by policy if no page of theirs needs it; else name the page.
- **The price list** (`pricing.read`, a seeded grant) waits for the owner, who is asked today. Leave the grant as it is, and write the test so that one line changes if it goes.
- **6:** the owner's row is on `docs/status-23-12` and reaches `main` tonight.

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
