# Prices, items and dealer credit (vs-prices)

| | |
|---|---|
| Branch | `feat/vs-prices` on GitHub, from `main`; the lead opens it |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): reads across companies over credit and prices |
| Usage | the outline by the lead on the PC; the brief drafted by seat 7 (lane 543) in the cloud; both Opus 5.6 at high, 23-12-2026; the early check and the screens built by seat 9 (lanes 776 and 830), Opus 5.6 at high |
| State | built and reported (24-12-2026): findings 13 to 17, `seen` on both sides for the six presses of this area, the phone's rows, the weights; the suite's one failure mended and its file passing, the journeys green |
| Next step | the lead's look; then the prep: `main` taken in, the Linux baselines, and `checks-ok` from the owner for `js-budget.json`. Marks 16 to 20 and questions 1 and 5 are answered by [visual-borders](visual-borders.md#2-the-marked-choices) section 2, which holds where this page says otherwise |

## Brief
Sales staff make, send and follow quotes and orders without leaving the page to look something up; the Executive sets prices by typing down a list; Accounts sees which dealers need a call. The owner approved the direction on 23-12-2026. Nothing here moves a price, a tax or a credit rule out of `packages/domain`: the browser never adds up money.

**Read first:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`); [the design system](../../08-design-system.md) §5, §6 and §11; BLUEPRINT [§8.3](../../01-blueprint.md) and PRD [SAL-01 to SAL-07](../../02-prd.md); the audit of this area (`git show origin/docs/audit-sales:docs/14-reviews/2026-12-ux-audit/sales.md`; its findings are S1 to S59 below); and the drawing, `pages/quotes.js`, `pages/quotes.css`, `pages/sales.js` in `origin/docs/design-proposal:docs/13-client-packs/design-proposal/` with the lane `quotes` in its report (`git show origin/docs/design-proposal:docs/runs/phase7/design-proposal.md`). All of them could be read. Every name, price, tax share, limit and count in the drawing is invented: copy none of them.

Every mark and question was answered by [visual-borders](visual-borders.md#2-the-marked-choices) section 2, rows sales, and the answer stands beside it. Roles are E Executive, G General Manager, TL Sales Team Lead, CC and LC Tele-caller (Cold Calling, Lead Calling), SM Store Manager, IM Inventory Manager, PM Project Manager, FE Field Engineer, AC Accounts. Code was read on 23-12-2026 at `origin/fix/fu-sales-truth`, which this slice builds on.

### Split in two (mark 3, ruled: yes)
Some fourteen screens, fifteen reads and one new right to see credit figures are more than a day's build with their pictures. They split where the menu splits, and the parts share no screen:
- **Part 1, `vs-sales`, this branch: points 1 to 7.** Quotes, who a quote is for, the two builders, a quote, Orders, an order.
- **Part 2, `vs-prices`, a branch the lead opens (`feat/vs-prices`): points 8 to 12.** Prices and items, one item, a price list typed down, Dealer credit, one dealer.

Part 1 is written whole in [vs-sales.md](vs-sales.md); the numbers of the points, the reads and the questions run on across the two files.

Part 2 may start after part 1's early check, on another seat; either may merge first. If both run at once, the files they share are `actions/orders.ts` and the first rows of "Where the parts meet". A builder on `feat/vs-sales` builds part 1 only.

### What it needs on `main` first
| Slice | Why | Part |
|---|---|---|
| `vs-kit` | page tabs with counts, the band, the label-and-value list, the More menu, the question with a reason, the switch, the number with minus and plus, the plain table with its phone form, empty and failed states, the loading shapes | both |
| `vs-shell`, its part one | the page header (`back`, `badge`, `primary`, `secondary`, `more`), the bar at the foot on a phone, `tabs`, `components/shell/list-filters.tsx`, the menu's Prices and items entry | both |
| `fu-sales-truth` | the base of this code: `listQuotesAcross`, `listSalesOrdersAcross`, `readAcrossCompanies()`, `/orders?show=held`, `readOrderDispatchGates`, `countUnpriced`, the failed lists | both |
| `fu-page-weight` | the lower limits and `contract-values-by-area` | both |
| `fu-shell-search` | `app.customer_search_ranked()`, which finds the customer in the lists' search | both |

None of them was on `main` on 23-12-2026. If `customer_search_ranked` is not there when a part starts, build that list with the search by number alone, as today, and report it.

## Part 2: prices, items and dealer credit

**8. Prices and items** (`/price-master`; S7, S35, S38, S40, S52, S53). One page answers "what does it cost and do we have it?", which today takes three.
- **Views** Items, Kits, Price lists, each with an address: `/price-master`, `/price-master/kits`, `/price-master/lists`. `/catalogue` and `/catalogue/kits` are sent there, with their search kept, since imports, Ask and old links open them. The `nav.ts` entry `catalogue` stays, for its grants and help, and points to `/price-master` (one line, `vs-shell`'s file; mark 16, ruled: yes).
- **Items:** the item with code and unit; stock; a column for each price tier in use; "Not priced" in words. Filters: search, category, not priced, no longer sold. Order by name, code or last change; the saved views and columns stay, on the data grid.
  - **The columns are the tiers in the database** (`price_tiers`), so a fourth needs no change. Their names stay "Retail", "Dealer", "Commercial"; the drawing's "Farmer" is the owner's word to give (question 1).
  - **Whose price:** for a company, its own list where one is in use, else the group's, by the rule of `livePriceList()`. With All companies chosen, the group's, and a line names the companies with a list of their own (mark 17, ruled: the group's price).
  - **Stock** is the company's, never a hub's: `app.preview_availability()` for one piece of each item on the page. A holder of `inventory.stock.read` sees how many are free; a person who may quote sees in stock, partly in stock or out of stock; CC and others see no column. **No expected day:** `app.free_availability()` has the column and always answers null, so the drawn "4 due on 29-12-2026" cannot be said. With All companies there is no stock column, because stock is a company's.
- **Kits:** the same columns; what a kit holds under its name; "No kits yet" when there are none (S53).
- **Price lists:** each with tier, company, from, to and state; the draft first. **For E, a band while a draft waits:** which list, from when, and how many items have no price, with Review the list. The figure is `countUnpriced()`.
- **Actions:** Add item (main) with Import beside it for a holder of `catalogue.write` acting for every company; Add kit on its view; Start a new price list, E alone. More holds the rest.
- **The words** "choose All companies" (`priceMaster.groupListNote`) stay only where a person who may write cannot, because a company is chosen.

**9. One item** (`/price-master/items/[itemId]`, **new address**; S39 to S41, S54). A page in place of the side sheet, so that it can be sent and opened from search.
- **Price on each list:** each tier's price today, whose list it is, and the price waiting on a draft or scheduled list with its day. **Price changes** (`listPriceChanges()`), newest first, with who and why.
- **Free to sell:** for `inventory.stock.read`, by hub and bin from `listStockBalances({ itemId })` as it is, with a link to the item's stock page, which is `vs-stock`'s (`/inventory/stock/[entityId]/[itemId]`); with All companies chosen, "Choose a company to see its stock".
- **Details** and, for a pump, its curve. **Main:** Set a price (E). Beside it Edit details. More: Edit the pump's curve, Stop selling, which asks, in no red until the question (S39).
- **Set a price** first chooses the list, by tier, company and state, and says what a live one means: "New quotes use it at once" (S35). Price and an optional reason. `pricing.price.set` as it is: above zero, on an open list. No command takes a price away, so there is no such button.
- **Edit details** is a page (`/edit` under it) in parts: what it is, tax and unit, stock and warranty, the numbers for its category; Save stays in sight (S41). The help for the shape of serial numbers gives an example in words and keeps the pattern as one line (S54).
- **A kit** gets the same page at `/price-master/kits/[kitId]`: what it holds, its prices, Edit, Stop selling.

**10. A price list, typed down** (`/price-master/lists/[listId]`, **new**; S11, S35 to S37). A yearly revision is one page and the Tab key, where it was fifty dialogs.
- **Views** Not priced, Changed, All, with counts, over items and kits; search and category.
- **Columns:** item with code; price today; new price, a box; the change, "₹400 more". The change is worked out by the query (R12), never in the page.
- **Typing:** a box saves when it is left or on Enter, which goes to the box below; Escape puts back what was there. Only a changed, valid price is sent, each by `pricing.price.set` with its own idempotency key: **no new command** (mark 18, ruled: yes). "Saved" stands beside the box for a moment and is announced once for a run of boxes, never as a toast over the next one (S57). A refused or lost save keeps what was typed, marks the box and offers Try again; leaving with one unsaved asks.
  - An emptied box goes back to its price, with "A price cannot be taken away. Type the new one."
  - A price that was typed stays in its row until the view is opened again, so that a row never jumps away under the hand.
  - Two people at once: the last one saved wins, as today, and both are in the log. The answer brings the stored price back into the box.
- **Only a draft is typed down.** On a list in use or scheduled the boxes are text, and Set a price on the item's page asks first, because a slip there reaches quotes at once (mark 19, ruled: yes).
- **Approve** is the main action. Its question names the list, the day it starts and the number of items with no price, and its button says it: "Approve with 3 not priced". **Withdraw the list** is under More. A list whose start day has passed cannot be approved: the band says so and offers a new list.
- **"Price today"** is the price the list in force today gives for the same tier and company, by `livePriceList()`'s rule; the drawn "the list before" is kept only in the audit trail.
- On a phone each item is a card with the box in it; the list's name, day and state are never cut (S37).

**11. Dealer credit** (`/dealer-credit`; E, AC; S28 to S32). It opens on the dealers who need a call.
- **Views** Needs attention, Entered by hand, All dealers, with counts. **Needs attention:** over the limit, past the credit days, an order held, or no limit set while something is owed (mark 20, ruled: yes, owing with no limit set counts). **Entered by hand:** a dealer whose figure does not come from Tally.
- **Columns:** dealer with town and company; how it stands, one badge and its reason ("Over by ₹2,500", "Invoice <number>, 22 days late"); owes; limit; left, worked out by the query. **Late** is the invoice's age less the credit days, worked out by `creditStanding()`'s module, not the page (S28).
- **One button a row,** Enter dues, only for a hand-entered dealer (S29). The rest is on the dealer's page.
- **Company:** the top bar's; the page's own box goes (S31). With All companies chosen, a dealer of two companies is two rows, each with its company.
- Search by dealer (S30); order by most over, most late or name.
- `?company=` keeps working, since Home opens it.

**12. One dealer** (`/dealer-credit/[entityId]/[accountId]`, **new address**; answers `vs-home`, which has none to open).
- **Header:** back to Dealer credit; the dealer, how it stands, town and company. Main: Enter dues for a hand-entered dealer, else Change limit and days. More: Open the customer.
- **The band,** when an order is held: which, how much, and Open the order. The release stays on the order, so that one place decides.
- **How the limit is used:** one bar of what they owe, confirmed orders since, and what is left or over, with the figures in words beside it. Colour alone says nothing. No limit set: a sentence and the button, no bar.
- **At the right:** owes and its day, "from Tally" or "entered by <name>"; the oldest unpaid invoice with its age; credit days.
- **Earlier figures:** the limits entered and the dues entered by hand, 50 of each (`dealerCreditHistory()`). **The product keeps no earlier figures from Tally,** so the drawn monthly list cannot be made: the part says "Figures from Tally are not kept here, only today's."

### Part 2: reads
| # | What | Today | Cost |
|---|---|---|---|
| R10 | Items and kits with each tier's price in force, 50 a page | missing. `listItems()` has no price; `listPrices()` is one list | measured: 2 ms for 51 items with three prices |
| R11 | Stock beside those 50 | `previewLineAvailability()` exists, 200 lines at most: call it for one of each | measured as the sum of the balances: 3 ms for 51 items. The definer itself was not measured |
| R12 | A list against today's prices: Not priced, Changed, All, with counts, search and the change | missing. `listPrices()` has no filter or search; `countUnpriced()` counts one | measured at 5,000 items: the three counts 5 ms, a page of Changed 11 ms |
| R13 | The price lists with how many are not priced; an item's price on every list, now and next | `listPriceLists()`; one item's prices missing | from the code: a handful of lists; an item's rows by `price_list_items_item_idx`. `countUnpriced()` 2.2 ms at 5,000 items (reported by `fu-sales-truth`) |
| R14 | Dealers by view, search and order, with counts, across companies | missing. `listDealerCredit()` is one company, by name; Home's `homeCredit()` reads every dealer and keeps two counts | measured: **123 to 137 ms for 200 dealers of one company** (hand-entered dues, no Tally ledger), about 0.65 ms a dealer; by that, 1,000 dealers would take some 650 ms |
| R15 | One dealer in one company with held orders | missing | measured: 1 ms for the position, under 1 ms for the held orders by `sales_orders_account_idx` |

- **R14 cannot page in SQL:** how a dealer stands is `creditStanding()`'s answer, and a second copy of the rule in SQL is refused by ARCH-5. Read every dealer's position once, judge them in the domain, then filter, order, count and cut the page there. Share one function with `homeCredit()` and with `vs-home`'s M22, so that Home and this page count alike. The time grows with the dealers: measure it at 200 and 2,000 and with Tally ledgers, which cost more. Above 500 ms, stop and report: one definer that answers for many dealers at once is a change of the credit rule's own function, the lead's to give.
- **No cost, supplier rate or margin** is in any of these DTOs: SM, IM, PM and AC open this page and only some hold the cost permissions.

### Part 2: early check (Tier A)
Commit before any screen, then stop with `report: vs-prices early check`:
1. R10 to R12 first with their tests: a group list, a company's own over it, an ended, a scheduled and a draft one, a tier with no list, a fourth tier; an item not priced; archived items; each reader's scope; the change in paise; a wrong company; no cost key in any DTO.
2. R14 and R15: each reason; the edges (exactly at the limit, exactly at the credit days); hand-entered and Tally; a dealer of two companies; equal to `homeCredit()` for the same request; everyone but E and AC refused; a team's or an agent's call refused.
3. A run of twenty prices set one after another through the action, one refused in the middle: nineteen saved, twenty rows never.
4. `EXPLAIN (ANALYZE)` at 5,000 items and 2,000 dealers, and the reader-parity list.

### Part 2: journeys and pictures
- **Change, none losing a check:** `price-master`, `catalogue`, `customers`, `orders` (dealer credit's steps), `imports` and `home` (their links only).
- **New in `price-master.spec.ts`:** a draft typed down by keyboard with one refused price mended; approved with items not priced, named on the button; an item's page opened from its address by a caller, with no cost and no stock; an item on a live list priced through the question. **New `dealer-credit.spec.ts`:** a dealer found, opened, dues entered, no longer needing attention; all companies.
- **Pictures** in light, dark and phone: the three views (E with a draft waiting; a caller), one item, its edit page, a kit, a draft typed down (with an error), the approval question, Dealer credit (Needs attention; empty), one dealer held and one without a limit. They replace `price-master-executive`, `price-master-read-only`, `catalogue-items`, `catalogue-kits`, `catalogue-read-only`, `catalogue-item-stock` and `dealer-credit`.
- **Weight:** `/price-master` stays under 213 kB, `/dealer-credit` under 193. The new addresses each need a line in `js-budget.json`, at what they measure plus 5 %, and `/catalogue`'s two lines go when they only send on. That file needs the owner's `checks-ok`.

## Edges

### What the drawing shows and the product cannot do
| The drawing | Why not | Instead |
|---|---|---|
| "4 due on 29-12-2026", "Due in on 26-12-2026" | availability answers no expected day (`expected_on` is always null) | the state of the stock alone; a day from the purchase orders would be a change of that definer, not asked here |
| "Can be made in Jaipur" for a kit | the same | how many kits the company's stock makes, for a reader of stock |
| Monthly dues from Tally | only today's are kept | entries by hand |

**New functions of the drawing built here:** prices of every tier with stock, an item's and a kit's own page, prices typed down, the dealers' views, a dealer's own page. **None is a new command.**

**Findings not answered here:** S10's rule stays as `fu-sales-truth` leaves it; S34's saved views on Quotes and Orders are left out (point 1); S58 is `vs-kit`'s tick box. The fix slices answered S1 to S4 and S11.

### Files owned
- `apps/web/src/app/(bos)/{price-master,catalogue,dealer-credit}/**`
- `components/pricing/**`, `components/catalogue/**`, `components/orders/dealer-credit-{screen,dialogs}.tsx`
- `screens/catalogue.ts`, `catalogue-values.ts`, `actions/{pricing,catalogue}.ts`, and dealer credit's actions, moved from `actions/orders.ts` to a new `actions/dealer-credit.ts` by whichever part merges second
- `packages/domain/src/queries/{pricing,catalogue}/**`, `queries/sales/dealer-credit.ts`; their contracts and tests; `tests/spike/catalogue-explain.ts`
- `e2e/{price-master,catalogue}.spec.ts`, `dealer-credit.spec.ts` (new); the words under `priceMaster`, `catalogue`, `dealerCredit`; `help/{price-master,catalogue,dealer-credit}.md`

**Where the parts meet, and with the others.** Each adds or changes only its own lines:

| File | Who else | Rule |
|---|---|---|
| `messages/en.json`, `i18n/client-namespaces.ts`, `packages/domain/src/index.ts`, the reader-parity list, `screens/contract-values-by-area`, `e2e/setup/seed.ts` | every area | own keys and lines only |
| `js-budget.json` | every area | part 2's new lines; no limit rises |
| `nav.ts`, `session-gate.ts` | `vs-shell` | part 2: the one address of `catalogue`; the gate's list already covers the new addresses, which are below the old ones |
| `components/catalogue/item-picker.tsx` | `vs-stock` (`quote-form`, `vendor-links-form`), `vs-settings` (`rate-dialog`) | part 2; props kept |
| `components/catalogue/use-spec-text.ts` | `vs-stock`, `vs-settings` (activity) | part 2; names kept |
| `queries/home/home.ts` | `vs-home` | read only; if R14 shares a function with `homeCredit()`, it moves to `queries/sales/dealer-credit.ts` and Home imports it |
| `components/screens/list-failure.test.tsx` | `vs-leads`, `vs-stock` | own cases only |

### The borders that name this area
From [visual-borders](visual-borders.md#1-borders), read on 23-12-2026; each holds over this page.
- **18** one line in `nav.ts` after `vs-shell`: the entry points to `/price-master`. **`checks-ok`** from the owner for the new lines of `js-budget.json`.
- **30** the form header that stays, and the bar at the foot, are `shell`'s. The bar against a limit, the fold, and the search box with suggestions are the kit's.
- **33** the Inventory Manager loses `pricing.read` (the owner, 23-12-2026, in `fu-orders-without-prices`): every read of a price here refuses them, by a function of the database that each one asks.
- **Section 3:** R14 and R15 are one function with `homeCredit()`, written here; `home-work` imports it for M22. The definer `app.dealer_order_credit` is `sales`'.
- **Journeys:** `catalogue` is ours (with `settings`); `orders` is `sales`'; `imports` is `buying`'s and `customers` is `customers`': only the steps on our own screens change.
- **Order:** after `sales`, in step 3.

### Do not touch
- `packages/ui`, `packages/tokens`, the shell, the header and the filter row (`vs-kit`, `vs-shell`): a missing part is reported.
- **Any price, tax, sizing or credit rule:** `packages/domain/src/{tax,sales,sizing}` but for the new file, `quote-facts.ts`, `quote-builder.ts`'s choices, `credit-check.ts`, `workshop-defaults.ts`. No command changes, and no state machine.
- Every agent file (prompts, `agent-defaults.ts`, `provider.ts`, `models.ts`, `packages/domain/src/ai`, eval sets), the voice commands and their contracts.
- `components/converting`, `components/customers`, `components/leads` (`vs-leads`): their Make a quote and New order links keep their addresses. `components/inventory` but for the two files above, the rest of `components/dispatch` and `components/returns`, `/inventory/**`, `components/procurement`, `components/imports` (`vs-stock`). `components/tax`, payment terms, the activity log (`vs-settings`). `components/targets`, `queries/sales/targets.ts`, reports (`vs-insight`). Payments due (`vs-money`). The printed quote and proforma (`vs-print`). Home (`vs-home`).
- `docs/10-status.md`, `docs/11-decisions.md`, `CHANGELOG.md`.

### Review checklist
- **Money:** search the diff for any sum, difference or percentage worked out in `apps/web`.
- **Rights:** every screen opened as each of its roles, and by address by one who may not. A dealer's figures reach only whoever R6 or `sales.credit.write` names. No DTO holds an amount, lender, phone, cost or supplier rate its reader may not have, even unshown. The counts of a team lead of two companies equal the sum of each company's.
- **Counts agree** with the lists they open and with Home.
- **Nothing serious on one press:** approve, stop selling, and a price on a live list each ask, and the button names what happens.
- **Old addresses:** `/catalogue`, `/catalogue/kits`, `/dealer-credit?company=`.
- **By keyboard and by voice reader:** the saved prices announced, not once a letter.
- **Nothing invented** from the drawing: names, prices, tax shares, five days, limits.
- The ten points of `visual-build.md` for every screen and role, with each difference from the drawing named.

### Questions for the lead
- **1.** **Ruled: Retail stays, by the lead's advice; the owner may still say Farmer.** **Retail or Farmer?** The product, BLUEPRINT §8.3 and PRD SAL-01 say Retail; the drawing says Farmer. Retail stays until the owner says otherwise. The names stand in three places: `price_tiers.name` (seeded "Retail price"), `priceMaster.tiers` and one error sentence.
- **5.** **Marks 1 and 3: yes.** **The split, the name `vs-prices`, and Tier A for both:** part 1 for R6 and reads across companies; part 2 for reads across companies over credit and prices.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-prices <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-prices blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
Read on 23-12-2026 on their branches; read them again when you start, because they move. None was merged.
- **Before you:** `vs-kit` (being built, its tokens first), `vs-shell` (brief drafted, in two parts: you need its part one).
- **Beside you, each merging after the one before:** `vs-home`, `vs-leads` (two parts), `vs-stock` (three parts: `vs-stock`, `vs-returns`, `vs-buying`), `vs-projects` (two parts), `vs-money` (two parts), `vs-insight` (two parts), `vs-settings` (three parts), `vs-public`, `vs-print`, `vs-field`. The *Files owned* of `vs-stock`, `vs-leads`, `vs-money`, `vs-insight`, `vs-settings`, `vs-projects`, `vs-home` and `vs-print` were compared with this file's, and the files two of them want are in "Where the parts meet"; `vs-public` and `vs-field` were not compared, as they hold no screen of this area.
- **What they ask of this area:** `vs-home`, a quotes list, a price list and one dealer with an address of their own (points 1, 10, 12); `vs-leads`, the builder opened in place (point 3); `vs-stock`, the orders that are ready to go (point 5) and its three parts on the order's page (point 6); `vs-money`, the payment panels and `rows-table.tsx` (point 6); `vs-insight`, the lines and sizing of a draft quote (point 4); `vs-print`, no paper for an order (point 6).
- **The fix slices** of these screens, with what each gives, are the table "What it needs".

## Report

### 24-12-2026, seat 9: the early check (in the cloud, worktree `vs-prices`)
Built: one migration of its own, seven reads and their tests, with their plans. No screen, no command, no copy. Skills loaded: none; the brief names none for these reads.

**1. For the lead to decide: R14 is over the brief's stop line of 500 ms.** The read is built and right, and slow when many dealers are judged at once: `app.dealer_credit_position()` runs once a dealer, and every dealer must be judged before a view, an order or a count can be given. The whole answer by the clock, local Postgres 17:

| Dealers in one company | Company that never synced | Company that has synced from Tally |
|---|---|---|
| 200, entered by hand | about 130 ms | about 240 ms |
| 200, with a ledger and ten vouchers each | | about 700 ms |
| 2,000, entered by hand | about 1.2 s | about 2.1 s |
| 2,000, with a ledger and ten vouchers each | | about 27 s before `main` was merged; now **cancelled by the application's 30 s limit** |

- **`homeCredit()` has the same cost on `main` already:** Accounts' home made the same call for every dealer before this slice. At that last volume the home's card would not answer.
- **Why Tally costs more:** each dealer's call reads the company's vouchers by the party's name, and no index serves that.
- **Two ways out,** each tried at 2,000 Tally dealers in a transaction that was rolled back:
  - two indexes on `tally_vouchers`, by party name and by GSTIN: the positions go from 27.8 s to 3.3 s, still over the line;
  - one statement that answers for all the dealers: about 66 ms for the positions. It is a rough prototype and **leaves out sales matched by GSTIN and the invoices linked to unpaid orders**, so the real one will cost more.
- **Advice:** one definer that answers for many dealers at once, held by a test to `app.dealer_credit_position()` dealer by dealer. It changes the credit rule's own function, which the brief keeps for the lead, so it is not written. Only `dealerPositionsSql()`, and the read of whose figure is Tally's, would change; both reads and Home keep their answers.

**2. Question: where does the Inventory Manager find the catalogue?** They hold `catalogue.write` and read no price. Once `/catalogue` is sent to `/price-master`, which refuses them, they have no catalogue page. Keep `/catalogue` for them, or give them the items and kits without prices?

**3. A clash of numbers:** `fix/fu-stock-lists` carries a migration 0461 too. Ours are kept as told, 0461 (`dealer_order_credit_rls`, from `vs-sales`) and 0462 (`price_readers_rls`); whichever merges second is renumbered.

**What was built**
| Point | Read or function | Where |
|---|---|---|
| Who reads | `app.require_price_reader()`, asked by R10 to R13 in the database; `app.price_lists_in_force()`, the list of each tier on a day by `livePriceList()`'s rule | the migration `price_readers_rls`; `queries/pricing/price-readers.ts` |
| R10, R11 | `listPricedItems()`, `listPricedKits()`: every tier's price, and whether one is in stock | `queries/pricing/priced-items.ts` |
| R12 | `readPriceSheet()`: Not priced, Changed and All with counts, today's price and the change | `queries/pricing/price-sheet.ts` |
| R13 | `readPriceLists()`: the lists with how many are not priced; `readPricesOnLists()`: one item or kit on every open list | `queries/pricing/price-overview.ts` |
| R14, R15 | `listDealerStandings()`, `readDealerStanding()`; `judgedDealers()` is shared with `homeCredit()` | `queries/sales/{dealer-standings,dealer-credit}.ts` |

Contracts: `dto/{price-views,dealer-standings}.ts`. DATABASE and SECURITY name the two functions. `vs-sales` (`486b7efe2`) and `main` (`4ca005c5c`, #475) are in by merge commits; `app.dealer_credit_position()` in 0461 was compared with `main`'s latest text and is the same rule.

**The Inventory Manager is refused** by every price read, tested against #475 as merged: the seeded role, which no longer holds `pricing.read`; a role that an Executive customised and that kept it; and the two functions called directly on both pools. Agents, voice sessions and the workers are refused too, whatever they are granted. R14 and R15 answer an Executive and Accounts only.

**Tests added: 27.** `price-views` 16, `dealer-standings` 10, and in `apps/web/tests/actions.test.ts` 1: twenty prices sent one by one with their own keys, the tenth refused, nineteen saved, and the same twenty sent again change nothing. `reader-parity` holds each new read on both pools.

**One list of an existing test was added to:** the first full suite failed at `right-deciders.test.ts`, which holds every yes-or-no function of `app` to a list of those that refuse a caller they do not know. `app.require_price_reader()` is such a function and was put on that list, with the refusal it must give. No test was loosened.

**Plans**, `EXPLAIN (ANALYZE)` under `app_user` with row security on, measured again after the suites on the merged code (execution time):
| Read | Volume | Result |
|---|---|---|
| A page of priced items | 5,000 items, two lists in force | first page 1.9 ms, Not priced 9.4 ms, its prices 0.2 ms, the tiers' lists 2.9 ms, one of each of 50 in stock 7.1 ms |
| A list typed down | 5,000 items | a view 9.5 to 14.2 ms, its counts 11.5 ms |
| The price lists; one item on every open list | the same | 14.5 ms; 1.8 ms |
| The dealers' positions | 200 and 2,000, by hand | 126 ms and 1.2 s; their held orders 7 and 10 ms |
| The dealers' positions | 200 and 2,000, in Tally | 578 ms; cancelled at 30 s |
| One dealer | among 200 and 2,000 | 1 to 6 ms by hand, 3 to 21 ms in Tally; held orders under 1 ms |

Executive and a Lead Converter differ by under 2 ms on the price reads. Kept in `tests/spike/{catalogue,orders}-explain.ts`, which remove their rows but for the 5,000 items, kept archived. The column of a company that never synced was measured before the merge, on the earlier database.

**Checks,** through the lock
- `pnpm test:security` in full, 28 minutes: db 121 files, 3,909 passed; domain 206 files, 3,367 passed; web 77 files, 860 passed and 3 skipped (none of them this slice's); 4 tasks of 4. **Before it, on the same database (54332, made fresh for this):** the migrations and the seed; `price-views` twice, `dealer-standings`, `home`, `reader-parity` and the web `actions` file; and a first full run, in which db had 1 failed and 3,908 passed (above) and domain and web did not start; then `right-deciders` alone. After it only the plan script and this page changed.
- `pnpm lint` over the whole repository: clean, before the last two edits (the list in `right-deciders`, the plan script), whose folders were linted after them. `pnpm typecheck`: 12 of 12 on the merged code, and `db` and `domain` again after those edits.
- Unit tests, all packages, on the merged code: 12 tasks of 12. `pnpm format:check`, `pnpm copy-lint`: clean. `pnpm db:docs` and `machines:docs`: nothing left to write.
- `check-doc-links.py`: bad 1, `docs/runs/phase7/fu-label-files.md -> docs/status-23-12`. It comes from `main` and was not touched.

**The owner's to confirm, built by the lead's advice:** question 1, the tier stays Retail.

**Decisions the brief did not settle**
- Not priced means no price on at least one list in use; a tier with no list in use is not asked, and with no list at all every item is not priced. With every company chosen the group's prices are shown, with the companies that have a list of their own.
- A company's own list replaces the group's whole, as a quote does: an item missing from it is not priced there, though the group prices it.
- Changed includes a price where today there is none; the change is then empty. A list in use is held against itself.
- Stock: how many are free for a reader of stock, whether there is any for a person who may quote, nothing for the others (the cold caller), and nothing with every company chosen. `updated` is the item's own last change, not its price's.
- The price lists shown are 100 at most, drafts first, and the answer says when there are more; an ended list has no count.
- No limit set counts while the figure owed is above nothing; confirmed orders alone do not count. The first order is most over, down through the nearest to their limit; no limit comes last. Late days are worked out beside `creditStanding()`'s answer in the query's module, since `credit-check.ts` is not to be changed.
- A dealer's town is the village, else the district, of the first site that names one. One dealer's page names 20 held orders and counts them all.

**Not done:** every screen, journey and picture, which wait for `vs-shell` and `vs-sales`; the definer of point 1.

### 24-12-2026, the lead's answers to the early check

Approved, and well stopped at R14.
1. **Yes: one definer that answers for many dealers at once,** built here, held by a test to `app.dealer_credit_position()` dealer by dealer, over every case that function knows (sales matched by GSTIN, invoices linked to unpaid orders, never synced, synced, on account, over the limit, no terms). `app.dealer_credit_position()` itself stays as it is. `homeCredit()` moves to it too. With it the two indexes only if a plan still asks for them. The line stays: 500 ms at 2,000 dealers in Tally.
2. **They get the items and kits without prices:** `/catalogue` stays the one page for whoever keeps the catalogue and reads no price, in the new form; whoever reads prices is led to Prices and items, where keeping the catalogue has its place too. No price, and no word that one is hidden.
3. The later of the two moves its number.

### 24-12-2026, seat 9: the definer, the screens and the journeys (in the cloud, worktree `vs-prices`)

Points 8 to 12 are built, with the definer of answer 1, on `main` at `4ca005c5c` and `feat/vs-shell` as merged at `7abb5f81f` (its `b53d380c0`).

**What was built**
| Point | Where |
|---|---|
| Answer 1, one definer for many dealers: `app.dealer_credit_positions()`, held to `app.dealer_credit_position()` dealer by dealer; R14, R15 and `homeCredit()` read it | the migration `dealer_credit_positions_rls`; `queries/sales/{dealer-credit,dealer-standings}.ts` |
| 8. Items, Kits, Price lists | `app/(bos)/price-master/{page,kits/page,lists/page}.tsx`, `components/pricing/` |
| 9. One item or kit, its edit page, Set a price, Stop selling | `price-master/{items,kits}/`, `components/{pricing,catalogue}/` |
| 10. A price list typed down, approved, withdrawn | `price-master/lists/[id]/`, `components/pricing/{price-sheet,price-box,use-typed-prices,sheet-actions}` |
| 11, 12. Dealer credit, one dealer | `dealer-credit/`, `components/dealer-credit/`, `screens/dealer-credit.ts`, `actions/dealer-credit.ts` |
| Answer 2: `/catalogue` and its item, kit and form pages for whoever keeps the items and reads no price; whoever reads prices is led to the same place under `/price-master`, with the search | `catalogue/`, `screens/items-access.ts` |

Help is rewritten for the three screens (`help/{price-master,catalogue,dealer-credit}.md`).

**Plans of the definer**, `EXPLAIN (ANALYZE)` under `app_user` with row security on: 200 dealers by hand 21 to 25 ms, in Tally 48 to 51 ms; 2,000 by hand 54 ms, in Tally 140 to 148 ms, against the line of 500 ms (it was cancelled at 30 s before); one dealer among 2,000, 24 ms. No plan asked for the two indexes, so none was added.

**Tests added:** `dealer-credit-positions` (7 cases on Postgres); 41 unit cases in `screens/{prices,typed-price,dealer-credit}`, `components/{pricing,catalogue,dealer-credit}` and the Dealer credit page; the journeys `price-master` (5) and `catalogue` (its item, kit and page steps) rewritten, `dealer-credit` (4) new. Dealer credit's steps moved there from `orders.spec.ts`; `uat` and `orders-without-prices` follow the new pages.

**Checks**
- `pnpm test:security` in full on `608b555e9`, on 54332 fresh with nothing run on it before, 26 minutes, 4 tasks of 4: db 122 files, 3,916 passed; domain 207 files, 3,384 passed; web 79 files, 870 passed and 3 skipped (none of them this slice's).
- **Product code changed after it in one place:** two class names in `components/dealer-credit/dealer-parts.tsx`, so that a date keeps its line. No suite on Postgres reads it. Run again after it: build, js-budget, whole lint, typecheck, format, copy-lint, the unit tests of `web` and the journeys of the three areas.
- Journeys in light, dark and phone with no retry, on 54332 made fresh again: `price-master`, `catalogue`, `dealer-credit`, `orders`, `orders-without-prices`, `uat`: 144 passed, 1 failed, 3 did not run after it (below); after its mend that journey passed, and on the final build the first three again: 76 passed.
- Unit tests of every package, forced, on `98192e795`: 12 tasks of 12; `web` again on the final code: 323 files, 2,969 passed and 1 skipped.
- `pnpm db:docs`, `machines:docs`, `db:generate`: nothing to write. `check-doc-links.py`: bad 1, `docs/runs/phase7/fu-label-files.md -> docs/status-23-12`, from `main` and left.
- **Not run:** Lighthouse, which CI runs; the Linux baselines, which are the prep's.

**"A dealer's own order … Send off" was a race in the journey, not a used-up row,** as first supposed. It failed on the fresh database too, with its stock untouched. The trace shows `page.unrouteAll({ behavior: 'wait' })` never coming back: a page part fetched ahead was still being read, the browser let go of it, the helper's `fulfill` was refused with "Route is already handled!" and swallowed, and Playwright waits for ever for a request that nobody ends. It hits whichever project is unlucky (light once, dark once), and the file on `main` has it. `answersOf()` now counts what it reads and waits for that itself; every answer begun is still checked. The other journey with the helper then passed 10 times in each project.

**For the prep**
- **The seed:** `e2e/setup/seed.ts` calls `e2e/setup/dealer-credit.ts`, which adds two dealers and one held order to RCREF. Among the seeded people who read customers or orders, only the first Executive sees RCREF. The journeys of theirs that open RCREF, every company or Home ran after it in all three projects: `phase6-reports`, `targets`, `margins`, `reports`, `shell`, `help`, `customers`, `deferred-menus`, `chief-briefing`, `tally`: 400 passed. Their pictures were not compared with the Linux baselines, whose fonts are not this VM's.
- **Pictures:** 12 baselines no journey takes any more are deleted (`catalogue-kits`, `catalogue-read-only`, `catalogue-item-stock`, `orders.spec.ts`'s `dealer-credit`, three each). To make, three each: `price-master-{executive,read-only,item,kits-empty}`, `price-list-{in-use,typed-down,approve}`; `catalogue-{items,item,add-item}`, `imports-new-items`, `tax-rates`, `tax-rates-one-company`; `dealer-credit`, `dealer-credit-{dealer,nobody,attention,held,no-limit}`; `order-without-prices`. None of this VM's is in a commit.
- **`js-budget.json` is a checks file: the pull request needs the owner's `checks-ok`.** No limit of an existing page was raised; `/price-master` went from 213 to 207. New lines, at their weight plus 5 %: `/price-master/{kits,lists,lists/[id]}`, the item and kit pages with `new` and `edit` under `/price-master` (6) and `/catalogue` (6), `/dealer-credit/[entityId]/[accountId]`. (`/settings` is new against `main` too, and is `vs-shell`'s.)

**Beside the drawing: each difference and why**
- The tiers are Retail, Dealer, Commercial, not Farmer (question 1); a price list is named by tier and company with its state as a badge.
- No expected day and no "Can be made in Jaipur" (the brief's table); the stock is the company's count as a badge, with no totals by hub.
- On a computer the code has a column of its own; on a phone each row is a card with labels.
- One item shows "What waits", which names the list and the day, in place of a dated column; hub and bin stay on the item's stock page.
- The line on how to type stands above the table. While prices are typed the names are plain text, so that Tab goes from box to box.
- Dealer credit has no company filter (the top bar's, ruled) and no town where a dealer has no site. The reason is a second line under the badge.
- One dealer's main button is Enter dues, so Open the order in the band is a second one. A held order is named in the band and is not in the bar, which shows what counts against the limit. Earlier figures have who and when, and none from Tally, which are not kept.
- Amounts carry paise everywhere.

**The 10/10 checklist** (the critique by eye against the drawing: `design:design-critique` is not in this session)
| Point | Prices and items | One item, its form | A price list | Dealer credit | One dealer |
|---|---|---|---|---|---|
| 1 to 4: parts, layout, actions, place | yes | yes | yes | yes | yes |
| 5: plain words; empty, loading, failed | yes | yes | yes | yes | yes |
| 6: axe in the journeys, by keyboard | clean | clean | clean | clean | clean |
| 7: js-budget; Lighthouse is CI's | inside | inside | inside | inside | inside |
| 8: journey and pictures looked at | yes | yes, a kit's page by hand only | yes | yes | yes |
| 9: differences named | above | above | above | above | above |
| 10: critique | 9 | 9 | 9 | 9 | 9 |

What keeps each from 10:
- **Prices and items:** two notices can stand above the list for an Executive with one company chosen, and on a phone the filters slide out of sight. With a fourth and fifth tier the table slides sideways.
- **One item:** on a phone the stock comes after the price changes; the form of a pump is long.
- **A price list:** on a phone the sentence on Enter and Escape speaks of keys a phone lacks.
- **Dealer credit:** an invoice that is late and an order that is held share one small line.
- **One dealer:** what is left or over is said three times (the bar, the sentence, the box).

**Seen as:** Executive, Accounts, tele-caller, Store Manager and Inventory Manager. The General Manager, Team Lead, Lead Converter, Project Manager and Field Engineer hold their rights by the tests of the reads and were not opened by hand here. A lost signal was tried on the typed list only, by its journey.

**What the second to merge does**
- **With `feat/vs-sales` (`739783873`):** its `0455_dealer_order_credit_rls` is our `0461` word for word: the second drops its own copy. Both branches changed: `messages/en.json`, `i18n/client-namespaces.ts`, `components/sales-lists/{list-failed,paged-rows,use-refusal,view-tabs}.tsx` and `screens/sales-lists.ts` with its test (our copies of theirs, `use-refusal` with one line for lint), `components/screens/list-failure.test.tsx`, `screens/contract-values*`, `web/tests/actions.test.ts`, `e2e/{orders,orders-without-prices,uat}.spec.ts`, `packages/{contracts,domain}/src/index.ts`, `reader-parity`, `grants`, the two explain scripts, the journal, DATABASE, SECURITY and `docs/data`. Dealer credit's writes stay in `actions/orders.ts`: the second moves them to `actions/dealer-credit.ts` and drops `listDealerCredit()` there, which no screen calls now.
- **With `fix/fu-stock-lists`:** it holds a 0461 too; the later moves (answer 3).
- **With `feat/vs-shell`,** now at `b43156d7d` and not taken in: a trial merge conflicts in 12 files: `messages/en.json`, `(bos)/design/page.tsx`, `components/dealer-credit/credit-forms.tsx`, `components/orders/order-without-prices-screen.tsx`, `i18n/client-namespaces.ts`, `nav.ts`, `docs/08-design-system.md`, `docs/data/{data-dictionary,erd}.md`, `migrations/meta/_journal.json`, `reader-parity.test.ts`, `copy-lint.config.json`. Its migrations end at 0458, before ours in number and in time.

**After #480** (open, so not used): these read the `errors` words themselves and move to `useSayError()` or `useErrorWords()`, all under `apps/web/src/components/`: `pricing/use-typed-prices.ts` lines 44 and 129 (the reason beside a box, or a toast once the page is left); `pricing/sheet-actions.tsx` lines 28 and 51 (a toast); `sales-lists/use-refusal.tsx` lines 13 and 20 (drawn in a question). The forms go through `FailureMessage` and `useFieldFailure()`.

**The shell's files touched,** as each new address has to be known there: `shell/record-place.ts` with its test, and its contract and query, for a price list and a dealer. `nav.ts` is unchanged, since answer 2 overrides mark 16's one line. **What the shell or the kit lacks, not built here:** the Inventory Manager's menu says "Prices and items" over a page named "Items and kits" (`menu.ts`); `Input` has no place for a rupee sign, drawn in `price-box.tsx`; there is no import icon.

**Decisions the page did not settle**
- A draft whose start day has passed is read only, and the band offers a new list; that list starts from the prices in force, not from the old draft's.
- An item that is not archived reads "Still sold". The rules for the shape of serial numbers fold out in the form, since the help's text cannot show the marks.
- `/dealer-credit?company=` with every company chosen says that only that company is shown, with a way to all.
- Nothing is withdrawn or stopped on one press; Withdraw is under More.

**Skills loaded:** `vercel-react-best-practices`, `vercel-composition-patterns`. `web-design-guidelines` and `writing-guidelines` only fetch their rules from a site outside the registries, which a builder may not reach, so they were not applied.

### 24-12-2026, seat 9: the fix round (in the cloud, worktree `vs-prices`)
Every finding of seat 1's review, 1 to 12, is mended by the lead's answers, each with a test. Every one of them was seen to fail.

**A command takes one more, optional field:** `pricing.price.set` may be told `draftOnly`. It then holds the list's row against an approval in the same transaction, and refuses a list that is a draft no longer (`price_list_not_draft`; `price_list_closed` when it was withdrawn). The typed list sends it, and Set a price for a draft. Without it the command does what it did, for every other caller. Tests: denied, wrong company, saved, approved or withdrawn meanwhile, a shared list, and two sessions at once in both orders.

**A shared file takes one more option:** `useLeaveGuard(unsaved, { goOnceSaved: true })` in `apps/web/src/components/screens/use-leave-guard.tsx`. A page that saves by itself passes it: what was asked for while something was being saved goes ahead once nothing is unsaved, without an answer. Only the typed list passes it; without it the guard does what it did, for its 12 other callers. Why it was needed stands under the findings.

**The findings.** Short names: `sheet` is `apps/web/src/components/pricing/price-sheet.test.tsx`, `views` and `catalogue` are `price-views.test.ts` and `catalogue-queries.test.ts` in `packages/domain/tests/queries/`, `journey` is `apps/web/e2e/price-master.spec.ts`.

| # | What changed | The test's case, and how it failed before the change |
|---|---|---|
| 1 | After a lost answer a row says "Checking" and asks the database what stands there before it says anything; until it knows, the next price is always sent and Escape reads first. If the read is lost too, the box says the answer did not arrive | `sheet`: "says Saved after a lost answer once it has seen the price there" (it said the answer did not arrive); "sends the old price typed back over one whose answer was lost" (the database kept 777, not 200); "puts back on Escape what the database holds, and nothing while it cannot be asked" (the box showed 200 over 888) |
| 2 | One key a row, for the last price sent | `sheet`: "never says Saved over another price: 901 lost, 902, then 901 again" (the database held 902); "says a price is not saved where another stands when a lost one is tried again" (it said Saved) |
| 3 | What is being saved, or being checked, counts as unsaved: for leaving, for closing the tab and for Approve | `sheet`: "asks before leaving while a price is being saved, and after it failed" (no question); "sends a price typed over one being saved after it, never beside it" (two went at once) |
| 4 | A list that is a draft no longer stops being typed on, says who approved it and when, and names each price that was not saved; the page reads itself again. The command closes the last gap (above) | `sheet`: "stops the typing once the list is approved, says by whom and what was not saved" (5.00 was saved). `packages/domain/tests/commands/price-lists.test.ts`: "is saved on a draft, and refused once the list is approved or withdrawn", "waits for an approval on its way, and is refused when it goes through", "holds an approval back until it is saved, so the list approved has the price" (the price was taken) |
| 5 | Only a space straight after the rupee sign is allowed; "100 200 300" is wrong, and commas group as before | `apps/web/src/screens/format.test.ts`: "reads a typed price as a two-decimal amount without rounding it"; `typed-price.test.ts`: '"100 200 300" over "24750.00"' (both read 100200300.00) |
| 6 | `listPriceChanges()`, `listPrices()` and `listKitPrices()` ask `app.require_price_reader()`; `countUnpriced()`, which nothing called, is gone | `views`: "is never the Inventory Manager, whatever the role is granted, nor another role without" and "is refused by the database too, on both pools, with no check of the query's". `apps/web/tests/list-actions.test.ts`: "refuse an Inventory Manager whose customised role kept pricing.read, each by its action" (the changes were answered) |
| 7 | A change names its list, its version and the day it counts from; one on a draft, or on a list withdrawn before its start, is no change | `catalogue`: "names the version of the list and the day a change counts from, and no price that never counted" (no day, and the draft's change listed) |
| 8 | A draft whose start day has passed is left out of Set a price and What waits; its own page says so | `views`: "show one item's price today and on each list that may still change" (nine lists, not eight). `apps/web/src/app/(bos)/price-master/lists/[id]/page.test.tsx`: "is no longer typed on once the start day of the draft has passed, and says so" (fails with the rule taken out) |
| 9 | A name of several lines no longer runs into the line under it | `journey`: "sets a price on a list in use, told that new quotes use it at once", which ends on the price lists at 320 px (with the old markup built, 6 px of overlap) |
| 10 | Saved, Saving and Checking stand under the box on a phone | `journey`: "types the prices down by keyboard, mends one, approves it and withdraws it", at 320 px (with the old markup built, 48.8 px past the card) |
| 11 | The effect is gone; the typed state is written in one place | `sheet`: "marks every price that did not leave, and leaves none on its way", thirty prices with no signal and no pause (fails with the effect put back, which proves the cause the review read from the code) |
| 12 | Approve waits for what is being saved and looks again when it is confirmed | `sheet`: "waits for a price being saved, and refuses when that fails" (the question was open) |

**The journeys found a fault of this round's own, now mended.** With what is being saved counted as unsaved (3), another view or page pressed at once after a price was held, and forgotten when the save ended: the press did nothing. Now the page opens as soon as the price is saved, and nothing is asked. The question comes when the save fails, or after a second of waiting, and goes away by itself if the save then ends well; a list approved meanwhile keeps the page. This is what the guard's new option is for. `sheet`, "another page chosen while a price is being saved", 4 cases, of which "opens once the price is saved, and nothing is asked" and "is asked about when the save takes long, and opens by itself if it ends well" were seen to fail; and the journey of 10 presses a view at once.

**The same fault elsewhere in the slice:** Set a price, both forms of Dealer credit, the item's form, the kit's form and the pump curve's form now read again what stands after a lost answer, and ask before they are left (`components/sales-lists/after-lost.ts`; `after-lost.test.tsx`, 5 cases, all seen to fail).

**`moneyFromTyped()` also serves** Loans, a project's costs, Incentive rules, Stock value (2 places), Expense claims, Warranty and Dealer credit (2 places). There too a space inside a number, or a rupee sign after it, is now wrong. Three prices joined by commas alone ("100,200,300") still read as one grouped number, since that is how a number is grouped.

**The Low list**
- Rules no test held: each was taken out again and its test failed. A failed price asks before leaving: `sheet`, "asks before leaving while a price is being saved, and after it failed". Approve refuses while a price is unsaved: `sheet`, "refuses while a price is not saved". A draft past its start day is not typed on: finding 8.
- The broken days of one dealer: mended in Earlier figures (the day entered and the invoice's) and in Figure from. A day can still break at its dashes in a sentence, as at 320 px under a list's name: that is every screen's, and belongs in the shared date helper.
- The 36 px link to a waiting draft is 44 px, measured at 400 and 320 px.
- Differences from the drawing, unnamed before: the notice stands under the views, as on every list; Items, Kits and Price lists carry no counts, there is no In stock filter and no "18 of 45 shown", since no read gives them; a list says how many are not priced, since that is what is left to do.
- Rows of 40 px with two lines: the kit's row height, the same on every list; not changed here.
- `countUnpriced()`: gone.
- The definer before the first statistics (0.43 s and 2.4 s): it lasts until the database counts its tables once after a first sync. Not changed here; the lead may want the connector's first sync to end with `ANALYZE`.

**`main` taken in** (`c02a70fa5`, by `5dc62ae73`): 13 files conflicted. The shell's and i18n's follow what `feat/vs-shell` settled in its own merge of the same `main` (`e9184b407`), without anything of its later work. `main` redefines nothing that our 0461 to 0463 define; their journal entries follow 0458. With `useSayError()` and `useErrorWords()` on `main`, the three files named under "After #480" have moved, and `sales-lists/record-more.tsx` with them.

**Tests changed, and why:** two older cases of `price-sheet.test.tsx` expected the page to speak straight after a lost answer; they now answer the read that comes first. Four suites that read prices as a made-up principal use a person known to the database, as `app.require_price_reader()` asks for one.

**Checks on the final code**
| Check | Result |
|---|---|
| Lint of the whole repository, typecheck of the 12 packages, `format:check`, `copy-lint` | clean |
| Unit tests, all packages, forced | green; `web` 3,223 passed and 1 skipped (run again after the last change), `domain` 4,431, `db` 242, `contracts` 382 |
| `pnpm build` | passes |
| `js-budget` | **fails: 13 pages over by 0.1 to 1.2 kB**; see below |
| `pnpm test:security` on `65f6682c7`, a fresh database with nothing run before it | **green**: `db` 123 files, 3,924 tests; `domain` 211 files, 3,459; `web` 79 files, 874, and 3 skipped. Changed since, by what the journeys found: `price-sheet.tsx`, `use-typed-prices.ts` and `use-leave-guard.tsx`, all three the browser's own, which no suite on Postgres reads |
| Journeys on the final code (`1f78258c8`), a fresh database, no retries: `price-master`, `catalogue`, `dealer-credit`, `orders`, `orders-without-prices`, `uat`, `leave-guard`, `purchase-orders` | **green**: 71 passed in light, 71 in dark, 72 on the phone, the signing in of the people included; one journey is for the phone alone and is passed over on the computer |
| The same but for `leave-guard`, before the last mends (`80810c179`) | 59 passed and 3 failed in each project; see below |
| Document links | the one broken link is `main`'s (`fu-label-files.md`) |

**An earlier run of the suite, on a used database, found one real fault:** `web`, `settings-page.test.ts` did not know the line Teams, a miss of my merge that `feat/vs-shell` had made good in its own. Its other failures (`alert-counts`, `attendance-review`, `order-views`, `quote-views`, `sync`) came from the journeys' seed and the plan script's 5,000 items on that database, and none came back on the fresh one. So the suite does not pass on a database the journeys were seeded on.

**The three failures of the first journey run,** the same in each project:
- `price-master`, typing the prices down: the held press above. Mended in the page; then green in the three projects.
- `price-master`, the look at a wrapped name: no name wrapped where the journey looked. It now looks where one does; green in the three.
- `purchase-orders`, "saves it once for that company, and is told when it has moved on": the shell asks before the company is changed, since my merge of `main` took the shell as `feat/vs-shell` has it. That branch's own version of the journey is taken in; green in the three.

`e2e:seed` failed when run again after the journeys: its sizing run was refused (`quantity_out_of_bounds`), most likely because the catalogue's journeys add items and the agent's first choice is then another. The half-done seed leaves seven of the journeys' people unable to sign in, so another run needs a fresh database.

**`js-budget`: 13 pages are over, and no limit was moved.** Kilobytes of JavaScript a page first loads, compressed:

| Page | Now | Limit |
|---|---|---|
| `/orders/[entityId]/[orderId]` | 212.6 | 212 |
| `/inventory/surplus` | 210.5 | 210 |
| `/converting` | 202.2 | 202 |
| `/calling` | 199.8 | 199 |
| `/catalogue` | 196.2 | 196 |
| `/catalogue/kits` | 196.2 | 195 |
| `/customers/[accountId]` | 193.7 | 193 |
| `/inbox` | 193.5 | 193 |
| `/settings/lead-sources` | 190.5 | 190 |
| `/admin/integrations/tally` | 190.4 | 190 |
| `/admin/privacy/[id]` | 189.1 | 189 |
| `/settings/payment-terms` | 188.6 | 188 |
| `/admin/roles/[roleKey]` | 186.4 | 186 |

The weight is the frame's, from the merge: `main` and the new shell both added to it. `feat/vs-shell` met the same on eleven pages after its own merge, and took 1.4 to 2.2 kB out of the shell. **Advice to the lead on the order:** `feat/vs-shell` goes to `main` first; this branch then takes `main` in and is measured again, before its pull request. The other way round this branch fails its own check. No page is over by more than the shell gave back.

**Plans.** `listPriceChanges()` as an Executive, under row security, over 5,000 items and a list with 40 changes of one item: 26 rows in 4.9 ms. The script's history stood on lists the new rule leaves out, so it now makes one on a list in use. The other reads of Prices and items: 0.1 to 13.3 ms.

**The look:** the typed list with a wrong, a saved and a lost price, a list approved while it was typed on, a passed draft, a list in use, the items, the kits, the price lists, one item, Set a price and one dealer, in light and dark at 1280, 400 and 320 px, though not each screen in all six. Two things mended on the way: a lost price no longer leaves an empty line under its box on a phone, and the days above.

**For the prep**
- `main` has moved to `7ccf03c51` since, with migrations up to 0471, and its own 0461 to 0463 among them. Ours (0461 to 0463 here) move after its last one, with later journal times; whatever they define is checked against `main`'s latest first.
- `js-budget.json` needs the owner's `checks-ok`: new pages, and `/price-master` lower. No limit of a page that existed was raised.
- `feat/vs-shell` stands at `31d8c7713`, not taken in.

### 24-12-2026, the lead: what a person read is what happens

`fix/fu-read-then-done` has looked at every command a person starts (its run file, section 3). High rows of this area: **the approval of a price list (tried: read at ₹48,000, live at ₹4,800), a dealer's terms, a kit's lines.** On that branch the commands take `seen` and refuse, with who changed what; the helper comes first (`report: fu-read-then-done helper`). In this slice's fix round the screens send what they showed, keep what was typed, show what changed and ask again. If the round is over before the branch is there, say so in the report and leave it: the last round there does it.

### 24-12-2026, the lead: the check is accepted; the last mends

13, 14, 16 and 17 now; 15 with the helper of `fix/fu-read-then-done`, which is this seat's own: when it stands, the screens of this area send `seen` for all six rows of its list (the approval, a dealer's terms, a kit's lines, the withdrawal of a list, an item, a pump's curve). 18 stays. `feat/vs-shell` is on `main` since 17:48 and `feat/vs-kit-rows` is reported: take both in, choose what stands where on a phone (its table names the Catalogue: the HSN code is no figure), measure the weights again, and give the list of pictures. Then `report: vs-prices last`; no further look but the lead's.

### 24-12-2026, the lead: the helper for what a person read changes once more

The review of the helper (`fix/fu-read-then-done`) found that a second press can agree to a change nobody was shown, when the fact is held by a mark (`markOf()`) or by the row's time alone. Until `report: fu-read-then-done helper mends` stands on that branch: hold a press to facts the page shows, never to a mark or a time alone. Before your own report, take that commit in and follow the recipe of AGENTS §5 as it then stands: `by` from the newest row that was read, no optional fact, and every question's words from what the press sends.

### 24-12-2026, seat 9: the last round (lane 961, in the cloud, worktree `vs-prices`)

**First, for the prep:** `main` stands at `23547e136` and holds the helper with its last mends and `feat/vs-kit-rows` with the badge mended. The prep takes both from `main`, and `tooMany` in `pricing/sheet-actions.tsx` can go there.
**The commands of the orders** (`confirm-order.ts`, `dealer-credit.ts`, `order-shared.ts`) are on `fix/fu-as-read-a`, not on `fix/fu-read-then-done`; none of it is taken in here. This branch moved the lock of a dealer's credit into `order-shared.ts` and takes it in `dealer-credit.ts`, so whichever merges second joins the three files by hand.

**`seen` is built on both sides here, for all six rows of this area:** `pricing.list.approve`, `pricing.list.archive`, `sales.dealer_terms.set`, `catalogue.kit.update`, `catalogue.item.update`, `catalogue.pump_curve.set`, each command with its screen. `fix/fu-read-then-done` leaves these six out. `seen` may be left out for now, as the lead ruled there; who sends none (the item import, the journeys' seed) works as before, and no assistant holds one of these rights.

**The findings**
| # | What is so now | Held by |
|---|---|---|
| 13 | A change that never came into force is not told as one: a price's history holds what quotes used, and its first price is the one its list was made with | `catalogue-queries.test.ts`, `price-views.test.ts` |
| 14 | The counts of Not priced, Changed and All follow each saved price | `price-sheet.test.tsx` |
| 15 | Set a price, the dealers' forms, the item's, the kit's and the curve's say done only when what is read again is what was sent; after a lost answer they read first | `after-lost.test.tsx` |
| 16 | A row read for one search is never put under another | `price-sheet.test.tsx` |
| 17 | The command itself refuses a price on a list that was approved or withdrawn meanwhile, with its own sentence, before the database does | `as-read-prices.test.ts` |
| 18 | Stays, as ruled | |

Each mend, and each rule of `seen` below, was taken out once and its test was seen to fail.

**What each press is held to, and what it does when that moved** (`as-read-prices.test.ts`, 20 cases on two connections; `as-read-forms.test.tsx`)
| Press | What the page showed |
|---|---|
| Approve a list | how many have no price, and the last price another person set on each of up to five items or kits, the newest first |
| Withdraw a list | its state |
| A dealer's limit and days | both figures |
| Save a kit | its name, code and lines |
| Save an item, save a curve | every box of the form; every point |

The press is refused, nothing is saved, the form or the question stays open with what was typed, and the notice says what stood and what stands. A box nobody touched follows what stands. An approver's own prices never hold up their own approval. Who may read no prices is refused with nothing told.

**The approval, found while looking at it:** a price typed wrong and put right by the same person was shown as two prices. Only the last one of each item or kit is told now.

**The mended helper is taken in at `799e91bde`,** and its list for this branch, points 1 to 6, is met:
- The six screens give the hook the words of each fact, and show a later failure beside the notice, not in its place. *What you read* and *you* come with it.
- **Point 3 needed no change:** who may read no prices is refused as `forbidden` before the prices are read, in the same press, so no press passes without a check. `as-read-prices.test.ts` holds it with the strict runner.
- `by` stays as it was in all six.
- **No form of this area gives a way of its own to open the page again,** since each shows every fact it sends: none can come to that button. Only the approval can, and there it keeps what was typed in the list.

**The review of the helper, on this side**
- **H1:** no press here goes by a mark or by the time alone; every fact is written out. Where more than five prices were set since, the notice cannot show them all: the prices are then only named, and the notice asks to open the page again. That button closes the question and reads the list again behind it, with what was typed kept; a press before it is refused (its test). My own closing of the question, and its sentence, are gone.
- **M1:** the facts are those of the moment the question or the form opened, and the question's count comes from them. **M2:** `by` is taken from the newest row the facts were read from (a price, a kit's line, a point of the curve); where that row is not known, nobody is named. **M3:** the only transform is a sort. **M4:** no `Set`, no `Map`, no fact left optional. **L6:** `seen` holds names, selling prices and limits; no person's words, and no supplier rate.
- **The lock:** new terms and the confirmation of an order could pass each other, each under a lock of its own. Terms and dues now wait under `lockDealerCredit()`, as the confirmation does; `orders.test.ts` holds it on two connections.

**On a phone** (`feat/vs-kit-rows` taken in at `786c191b8`): the price stands at the right of its row and the HSN code in the line under it; with several tiers the first one leads. A dealer shows what is left at the right, how they stand, and *Enter dues* across the row. On a typed list the box has a line of its own, with the change at the right.

**Weights:** every page is within its limit and none was raised. `/catalogue/kits` was 0.3 kB over: the two kept lists shared a page file and each downloaded the other's table. Now 194.1 of 195, and `/catalogue` 195.0 of 196.

**Plans** (`EXPLAIN (ANALYZE)` as the application's role, 5,000 items): the prices others set last on a list 6.1 and 6.5 ms as the Executive who approves (60 and 67 ms as a Lead Converter, who never does); priced lists as before; the change log of one item 2.2 ms.

**Decisions the brief did not settle**
- A price a new list only copied, or one typed back to what it was, is not shown as a change.
- At most five of the others' prices are shown (`PRICES_BY_OTHERS_SHOWN`); the page holds the rest.
- When only the name of an item inside a kit changed, the notice names nobody: the kit's own rows did not change.

**Known and left:** counts of a page whose reading began before a save was committed can be one behind until the next save.

**Found by the last checks and the last look, and mended**
- The list of reads of several companies (`several-company-reads.ts`, new from `main`) did not know this area's reads. Prices stand under the group's own rows; the two of Dealer credit under *only a grant over whole companies opens them*, since `sales.credit.write` is asked for a whole company.
- A code in `seen` (`sku`, `barcode`) took any text, and those fields are left whole by the masking of Aadhaar numbers. They now take only what a code may hold.
- A refusal wrote a curve's points and a purchase unit's figure as they are stored (40.00) beside what the page had (40), so a point nobody changed looked changed. Both are written as the page does.

**Checks on the final code** (the suite whole on `13dcf0bea`, which holds the helper at `799e91bde`)
| Check | Result |
|---|---|
| `pnpm test:security` on a fresh database with nothing run before it | `db` 124 files, 3,982 passed; `domain` 221 files of 222, 3,766 passed and 1 failed, the list above; `web`, started by itself after that, 81 files, 975 passed and 3 skipped. The list mended: its file passes, 10 |
| Changed since, and run again by their own files on the same database | the codes' form and the figures of a refusal: `as-read-prices`, `as-read`, the catalogue's and the orders' files, 113 passed; the last mend, 29 passed |
| Unit tests, every package, forced | green: `web` 3,618 and 1 skipped, `domain` 4,535, `contracts` 391, `db` 249, `ui` 274. The last mend came after them |
| Lint of the whole repository; `format:check`; `copy-lint` | clean; the files changed since linted again |
| Typecheck of the 12 packages | clean; `contracts`, `domain` and `web` again after the codes, `domain` after the last mend |
| `pnpm build`, `js-budget` | passes; all 155 pages within their limits, none raised |
| The journeys | **green**, on a fresh database and a new build of the final code, no retries, one project at a time: `price-master`, `catalogue`, `dealer-credit`, `orders`, `orders-without-prices`, `uat`, `leave-guard`, `purchase-orders`: 72 passed in light, 72 in dark, 73 on the phone, the signing in of the people included; the one passed over on the computer is the phone's own. No step failed. **The pictures were written afresh and not compared,** so this says nothing of the baselines; none is in a commit |

**The look** at 1280, 400 and 320 px, in light and dark though not each in all six: the lists, one item, the draft and the list in use, Dealer credit, one dealer, and every notice: the approval with one price and with more than it can show, the withdrawal, an item, a kit, a curve, a dealer's terms.

**Pictures for the prep,** each in `desktop-light`, `desktop-dark` and `phone`. None of this VM's is in a commit.
- **To make:** `price-master-{executive,read-only,item,kits-empty}`, `price-list-{in-use,typed-down,approve}` (`price-master.spec.ts`); `catalogue-{items,item,add-item}`, `imports-new-items`, `tax-rates`, `tax-rates-one-company` (`catalogue.spec.ts`); `dealer-credit`, `dealer-credit-{dealer,nobody,attention,held,no-limit}` (`dealer-credit.spec.ts`); `order-without-prices`.
- **To delete:** nothing more; the 12 no journey takes were deleted in the earlier round.
- **To look at first:** on the phone `price-master-executive`, `price-master-item`, `price-list-typed-down` and `dealer-credit-attention`, whose rows are new; in light and dark `price-list-approve`.
- **With `feat/vs-kit-rows`:** its own list holds here too, nearly every list on a phone and `/design`.

**For the prep, besides**
- What is taken in here of `main` is `63a819c69`, through the helper; at `50bb35da5` it held migrations up to 0476. So our three (0474 to 0476 here) move after its last one, with later journal times. None of `main`'s 0472 to 0476 touches a function they define.
- `feat/vs-kit-rows` is held here at `786c191b8`, where a badge breaks over two lines on a computer, as the Status of Items and Kits shows; its later commits `86346fe80` and `19c033ca7` mend it and come with `main`, so the pictures are made after that.
- `js-budget.json` still needs the owner's `checks-ok`.
- **With the helper's last mends from `main`,** `tooMany` in `pricing/sheet-actions.tsx` can go: the hook then remembers itself what the notice could show. What stays is `asked`, the facts the question was opened with, which is now the rule for every question, and `failureSince()`.

## Review

### 24-12-2026, seat 1 (lane 870), Opus 5.6 at high, on `03265d7b4`

**Verdict: not to be prepared yet.** The definer, the reads and the rights are sound. The typed list is not: in four ordinary cases it shows as saved, or leaves without a question, a price the database does not hold, or changes a list in use without asking. Findings 1 to 4 are fixed first; 5 to 10 are small and belong in the same round. Every finding was reproduced on this build unless it says otherwise. All paths are under `apps/web/src/` where none is named.

#### High
| # | Where | What is wrong, and how it was seen | Fix |
|---|---|---|---|
| 1 | `components/pricing/use-typed-prices.ts` 107, 125 to 132, 155 | **After a lost answer the page takes the old price for the stored one.** The server saved 777 and the answer was lost: the box is marked, rightly. Typing the old price back sends nothing (`readTypedPrice()` finds it equal to `row.price`), and Escape puts the old price back. Both times the page showed 6460 (6461), no mark, no question on leaving, and the database held 777 (888). The Executive approves a price they believe they undid | After an answer that never came, what is stored is not known: read the row again before the mark goes, or keep a "not known" flag on the row so that the next price is always sent and Escape reads first |
| 2 | the same, 119 to 121, 134 | **"Saved" over a price that is not.** The key of a lost price is kept for that row and price. 901 (answer lost), then 902 (saved), then 901 again: the old key is replayed, the command answers from its record and writes nothing. The page said "Saved" and "1 price saved"; the database held 902, and the box went back to 902 four seconds later | Keep one key a row, for the last price sent: drop it as soon as another price of that row is sent |
| 3 | the same, 26 | **A price being saved does not count as unsaved.** Saves go one after another, two calls each, so on a slow line they queue in the browser. Ten prices typed, all "Saving", the tab closed: no question, and one of the ten was stored | Count `saving` in `isUnsaved()` for the leave guard and for Approve |
| 4 | the same, 143 to 150; the ruling of mark 19 | **A list approved meanwhile is still typed on, and it is in use.** One person has the draft open, another approves it, starting today. The first types 5: "Saved", the badge still says Draft, and quotes use ₹5.00 at once, with no question. The answer read back after each save carries the list's state and nobody looks at it | When the list read back is no longer a draft, stop the typing, say so, and refresh the page. One price can still slip through before that; closing the gap wholly needs the command to be told that a draft was meant, which is the lead's to rule |

#### Medium
| # | Where | What is wrong, and how it was seen | Fix |
|---|---|---|---|
| 5 | `screens/format.ts` 40, by `screens/typed-price.ts` 14 | Three cells copied from a sheet (100, 200, 300) and pasted in one box come in as "100 200 300", are read as one number, and ₹10,02,00,300.00 is "Saved". `moneyFromTyped()` is older than the slice, but pasting down a column is what this page invites. Set a price, on a list in use, reads the same way | A space between digits is not a price: answer `wrong` |
| 6 | `packages/domain/src/queries/pricing/price-history.ts` 148, `list-prices.ts` 95 | `listPriceChanges()`, which the new item page calls, and `countUnpriced()` ask only `pricing.read`. An Inventory Manager whose customised role kept it is refused by the five new reads and answered by these, old and new price included. The page leads them away; the server action does not. Border 33 says every read of a price here, and SECURITY says "whatever their role is granted" | `checkPriceReader()` in both, `app.require_price_reader()` in the first; `listPrices()` and `listKitPrices()` have no screen left and can have it too |
| 7 | `components/pricing/price-changes.tsx` 38 to 47 | A change on a draft reads as a change that happened: "Retail, All companies: from ₹5,848.00 to ₹100.00", while the price in use never moved, and a new draft's copy reads as a second "first price". `main` said which version of the list; that is gone. A tele-caller reads it with a customer on the phone | Name the version or the draft with its start day; the DTO has the version |
| 8 | `components/pricing/priced-record-page.tsx` 84, `set-price.tsx` 97, `price-on-lists.tsx` 24 | A draft whose start day has passed is the first choice in Set a price, with "Quotes use it from 20-12-2026, once the list is approved", which can never be; the price typed is lost work. "What waits" shows it too | Leave such a draft out of both |
| 9 | `components/catalogue/record-link.tsx` 13 | On a phone a name of two lines or more runs into the line under it (`-my-2` is meant for one line). Seen on the kits' list, a kit's page and, at 320 px, the price lists | Take the margin off where the name wraps, or give the height by padding |
| 10 | `components/pricing/price-box.tsx` 65, 80 | On a phone "Saved" is cut: over the card's edge at 400 px, "Save" at 360, a tick and one letter at 320. It is the only sign for the eye | Put it under the box on a phone |
| 11 | `use-typed-prices.ts` 64 to 66 | `latest.current = boxes` in an effect can put an older state over a newer one. With no signal and no pause between keys, 27 of 80 boxes stayed on "Saving" for good: never saved and never marked; by the code neither Enter nor Escape frees one, only typing in it again. At 20 to 80 ms a key, also on a slowed processor, 0 of 320, so a person will hardly meet it. The cause is read from the code, not proved | Drop the effect: `change()` already keeps `latest` |
| 12 | `components/pricing/sheet-actions.tsx` 41, 84 | Type a price and press Approve at once: if that save then fails, the question is open over the marked box and still approves without it | Ask again on confirm; with finding 3, wait for what is being saved |

#### Low
- **Rules no test holds** (each was taken out and all stayed green): a failed price asks before leaving; Approve refuses while a price is unsaved; a draft past its start day is not typed on. Findings 1 to 4 have none either.
- **One dealer:** in Earlier figures the day still breaks in two ("24-12-" over "2026") at 1280 px with an ordinary invoice number (`components/dealer-credit/dealer-parts.tsx` 269).
- **One item on a phone:** the link to the waiting draft is 36 px high; the rule is 44 (`price-on-lists.tsx` 72).
- **Differences from the drawing that the report does not name** (checklist point 9): the band stands under the views, not over them; no counts on Items, Kits and Price lists; no In stock filter; no "18 of 45 shown"; a list says how many are not priced, not how many are.
- **Items on a computer:** rows of 40 px hold two lines that touch the lines between them; the drawing's are 61.
- `countUnpriced()` in `actions/pricing.ts` has no caller left.
- **Right after a large first sync,** before the database has counted its tables, the definer took 0.43 s for one company and 2.4 s for four (below).

#### Scores, given before the builder's were compared
| Screen | Score | What takes points |
|---|---|---|
| Prices and items: Items, Kits, Price lists | 8 | finding 9; tight rows; two notices over the list with one company chosen |
| One item | 7 | findings 7 and 8; stock far down on a phone |
| Its edit page | 9 | a long form; the full name twice at the top |
| A kit | 8 | finding 9 |
| The draft being typed | 5 | findings 1 to 5 and 10. The layout itself is the drawing's, and clear |
| The approval question | 8 | finding 12 |
| Dealer credit | 9 | on a phone the third view is cut at the edge |
| One dealer | 9 | the broken days; what is left or over said three times |

By checklist point 10 (9 or more) only the edit page and the two dealer screens pass now.

#### Checked and sound
- **The two definers.** My own generator, not the builder's: 14 seeds of 250 or 400 dealers in rolled-back transactions, two synced companies with two books each, one with a cursor that never moved, one never synced; shared names and GSTINs, dealers of several companies, archived, no GSTIN, credit notes, tombstoned and reversed sales, part payments, links undone. No difference in some 9,900 positions. At volume, 5,818 positions of 3,000 dealers with 36,000 vouchers: no difference, 22.5 s one by one against 0.16 s. A joined dealer was not made by the join itself; the one put away is left out, as archived.
- **Time** as `app_user` and `app_reader`, three runs each: one company of 1,475 dealers 74 to 80 ms, four of 5,818 169 to 182 ms, one dealer 4 ms. Dealer credit opens in 120 to 170 ms for Accounts and 250 to 370 ms for an Executive of four companies; Accounts' home in 110 to 140 ms.
- **The edges:** exactly at the limit and on the last credit day is within; ₹0.01 more or one day more is not.
- **Who may ask:** no request, null companies, another company, no grant, the `own` scope, an agent and the workers are refused on both pools. `search_path` and grants are as DATABASE says. A dealer of another company named by id gives no row.
- **Who reads a price:** eleven roles over seventeen addresses, reading the page as sent. The seeded Inventory Manager gets items and kits with no price in the page's data; the Field Engineer and HR find nothing; only an Executive and Accounts open Dealer credit. No key of any answer names a cost, a rate or a margin.
- **Typing:** twenty prices with the tenth refused: nineteen saved, one marked, "19 prices saved" said once. Signal gone and back: every failed one marked, and Try again saved it. The same price twice writes one change. Two people: the last wins, both are in the log.
- **Rules taken out:** 13 in the definers and the queries and 3 in the web app were each caught by a test, and 4 in the pages were not, one of which (a list in use is only read) its journey holds; all put back.
- **Screens:** the main ones in light and dark at 1280 and 400 px and in light at 320, the others at 1280 and 400: axe clean, no page slides sideways. Failed states keep the page and offer Try again. By Tab one goes from box to box; names are said in full.
- `js-budget` inside every limit; `copy-lint` clean; the slice's own suites green (7, 35 and 51 tests).

#### Not checked
The whole security suite, the journeys as a run, Lighthouse, a real voice reader and a real phone. `/api/v1`, exports, prints and the audit view were looked for in the code only: none reads the new queries. This database is filled with test rows and needs to be made fresh before the next run.

### 24-12-2026, seat 1 (lane 879), Opus 5.6 at high: the check of the fixes, on `35a9a002a`

**Verdict: it may go to the prep.** No high finding is open and none is new; the four that cost money are closed. New findings 13 and 14 are small and are mended before the merge, since One item and the typed list stand at 8 with them and the checklist asks for 9. The script budget, not this review, sets the order: `feat/vs-shell` goes to `main` first.

Seen in the production build on a fresh database: each finding found the way it was found the first time, on a slow line, with answers lost and with two people, and what stood on the screen held against the row in the database.

#### The old findings
| # | | How it was seen |
|---|---|---|
| 1 | closed | Answer lost, the page reads and says Saved: 777 and 777. Answer and read both lost: marked, and it asks before leaving; Escape then changes nothing; the old price typed back is sent and stored (100, 100). Escape once the line is back shows what is stored (889, 889). A price typed over one that never left on a slow line: the later one is stored |
| 2 | closed | 901 lost, 902, 901 again: 901 on the screen and in the database, also after the mark has gone. 901 lost, another person sets 950, Try again: "not saved", and Escape shows 950 |
| 3 | closed | Ten prices on their way with 3 s a call: closing the tab asks; a link waits, asks after a second, and goes by itself once all ten are stored (28 s) |
| 4 | closed | Three prices on their way while another person approves, starting today: none stored, no box left, who approved and when, the three named with what was typed, the badge In use, the keyboard on the notice. The same when the list is withdrawn. Leaving is free |
| 5 | closed | Cells one under another or side by side, "24 750", "1.250,50": wrong, nothing stored. "₹ 1,250" is 1250.00. Set a price refuses the same |
| 6 | closed | The Inventory Manager whose customised role kept `pricing.read` is refused by every price read, on both pools; so is the sizing agent |
| 7 | in part | A draft's prices, and those of a list withdrawn before its start, are left out; version and day are named. Once the draft is approved its slips come in: finding 13 |
| 8 | closed | A draft of 20-12-2026 stands neither in Set a price nor in What waits; its own page says why |
| 9 | closed | Kits, a kit and the price lists at 400 and 320 px: no line touches the one under it (measured) |
| 10 | closed | Saved stands whole under the box at 400, 360 and 320 px |
| 11 | closed | 80 prices with no signal and no pause: 80 marked (27 hung before). Signal gone and back: 6 marked, none unmarked and not stored |
| 12 | closed | Approve pressed over a save that fails: no question, and it says why. Over one that ends well: the question comes after the price is stored |

**The Low list:** closed are the untested rules, the days of one dealer, the 36 px link (44 now) and `countUnpriced()`; the differences from the drawing are named. Left with a reason given: the rows of 40 px, a day that breaks in a sentence on a phone, the definer before the first statistics.

#### New findings
| # | Rank | Where | What is wrong, and how it was seen | Fix |
|---|---|---|---|---|
| 13 | medium | `packages/domain/src/queries/pricing/price-history.ts`, `priceChangesQuery()` | **A draft's slips become price changes when it is approved, and each says it counts.** 100, then 100200300, then 120 typed on a draft, then approved for 01-02-2027: One item shows "from ₹10,02,00,300.00 to ₹120.00" and "from ₹100.00 to ₹10,02,00,300.00", both "Counts from 01-02-2027". Only 120 ever will. Everyone who reads prices sees it, a tele-caller too | Of the changes made before a list starts, show the last one only, or name the others as typed on the draft; with a test |
| 14 | medium | `components/pricing/use-typed-prices.ts`, `readRow()` | **The counts of the search before stand over the new one.** The search is not held while a price is saved. A price typed under "Review", the search cleared at once: the page says "Not priced 0, Changed 20, All 22" and the yellow notice is gone; true were 95, 20 and 119, and "95 items and kits have no price yet". It stays until the page is read again. Approve counts afresh, so its question is right | Take the counts only while the search they were asked for is still the page's |
| 15 | medium | `components/pricing/set-price.tsx`, and every form on `after-lost.ts` | **Set a price can still say a price that does not stand:** 661 lost, another person sets 950, the same pressed again: "Review valve 16 is now ₹661.00", and 950 is stored. The key is replayed, as in finding 2. The table behind shows 950. By the code the dealers' forms and the item's say Saved the same way | Belongs with `seen` on `fix/fu-read-then-done`; until then, say done only when what is read again is what was sent |
| 16 | low | `use-typed-prices.ts`, `readRow()` | A price in doubt stays in sight under another search, but the row is asked for within that search and not found. Try again then says "This changed while you were working on it" though 727 is stored; a second press says Saved. Escape takes the row away without a word | Ask for the row alone, without search and category |
| 17 | low | tests | Four new rules no test holds; each was taken out and all stayed green: a box that is checking counts as unsaved; Approve looks again when the question is confirmed; the database's own check in `listPriceChanges()` and in `listPrices()`. The report names a test for the last two, but it asks other functions | One case each |
| 18 | low | the same page | A price that reaches the server only after its connection broke (sent 2.5 s late by hand) and after Escape has read the row: the page shows 950, 616 is stored, no mark. Rare, and no page can know it | None now; what is read at the approval (`seen`) catches it |

#### `fix/fu-read-then-done`
The lead's section is right: that branch's list has the three high rows of this area (the approval, a dealer's terms, a kit's lines) and gives them to this slice's screens; its helper was not there when the round ended (`478fba1b4` is work in progress). It also has the withdrawal of a list, an item's details and a pump's curve, below high, which the section leaves out. What is missing is seat 9's word: the lead's answer came in after the report was written, so neither the report nor "Next step" at the top says that this part is left for the last round there. The prep adds that line; until that branch is on `main`, an approval can still put in use a price changed after it was read.

#### Rules taken out
20 in the web app and 8 in the domain, one at a time, all put back: 23 were caught by a test. Four were not (finding 17). For one more, that Approve looks again after it has counted, the look before the counting covers the case the tests have.

#### Scores
| Screen | Before | Now | What takes points |
|---|---|---|---|
| Prices and items | 8 | 9 | tight rows; two notices over the list |
| One item | 7 | 8 | finding 13; stock far down on a phone |
| Its edit page | 9 | 9 | a long form |
| A kit | 8 | 9 | the same history as an item |
| The draft being typed | 5 | 8 | findings 14 and 16 |
| The approval question | 8 | 9 | does not say what changed since it was read (`fu-read-then-done`) |
| Dealer credit | 9 | 9 | the third view cut on a phone |
| One dealer | 9 | 9 | what is left said three times |

#### Also seen, and not seen
Eight pages in light and dark at 1280 and 400 px and in light at 320: axe clean, nothing slides sideways. The suites of the touched files are green (164 in the web app, 38 and 51 in the domain). `js-budget` fails on the 13 pages the report names and on no other. Not run: the whole security suite and the journeys (seat 9's are green on the same code), Lighthouse, a real phone, a voice reader. The database on 54331 holds review rows and wants to be made fresh.
