# Stock, dispatch and stock counts (vs-stock)

| | |
|---|---|
| Branch | `feat/vs-stock` on GitHub, from `main`; the parts split off on `feat/vs-returns` and `feat/vs-buying` (lead to confirm) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A for all three parts ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the lists read across a person's companies, and part B has a new write (lead to confirm) |
| Usage | briefed on seat 5, lane 544, Opus 5.6 at high, 23-12-2026; built by seat 17 (lanes 746 and 806), Opus 5.6 at high |
| State | part A is built and reported (24-12-2026): the reads and the screens |
| Next step | its review; then `main` and vs-shell's later pushes, and the pictures on Linux |

## Brief
The owner approved the design on 23-12-2026. This slice gives the stock area its drawn screens. It is work done standing up, with a phone in one hand: picking, counting and receiving come before the desk.

**Read first:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), its language and its 10/10 checklist; the drawing's `pages/stock.js` and `pages/rest.js` with the reports of the lanes `stock` and `rest` (`origin/docs/design-proposal`; `design-proposal.md` of this folder there); the audits `inventory.md` and `procurement.md` in `docs/14-reviews/2026-12-ux-audit/` ("inventory 4" and "P13" below are findings there); [the Phase 3 design](../../03-roadmap-appendix/phase3.md) §6 to §9 for what each command checks; the measures in [stock](../../04-architecture-appendix/stock.md).

**A mark on each point.** "New" is a function the product does not have. "(lead to confirm)" is a choice of this brief that no approved document settles; the marks are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `stock`, which hold where this brief says otherwise.

### Split in three (lead to confirm)
There are 29 screens and 21 missing reads. Cut in two, the first half would still hold 19 screens, among them four the drawing leaves out and the other briefs count on (Hubs and bins, the overview, the value of the stock, a serial's page). So it is cut twice, where no screen is shared.

| Part | Slice and run file | Holds | Points | Screens |
|---|---|---|---|---|
| A | `vs-stock` (this file) | Stock and its tabs, the item's page, a serial's page, Dispatch, picking, Stock counts | 1 to 5, 8 | 12 |
| A2 | `vs-returns` (`feat/vs-returns`) | Returns and leftovers, Warranty claims | 6, 7 | 7 |
| B | `vs-buying` (`feat/vs-buying`) | Purchase orders, the order form, receiving, Vendors and a vendor's page, the comparison, Imports | 9 to 14 | 10 |

The points of A2 and B, with their reads, journeys, files and questions, are in [vs-returns](vs-returns.md) and [vs-buying](vs-buying.md); what is said for all parts stays here and binds them too.
- **Between A and B** there is one address: *Order* on an item's page opens `/procurement/orders/new?company=<id>&vendor=<id>&item=<id>`, which part B reads. Until B merges the form opens without them, so either may merge first.
- **A2 starts after A's early check:** it uses the search of dispatches (S9) and the leftovers part of the dispatch page stays A's.
- If the lead wants two slices, A2 goes with A, as a second build lane on the same branch.

### What it waits for
| Slice | Why | Part |
|---|---|---|
| `vs-kit`, `vs-shell` | the parts named below; the menu, the page header, tabs and filters | all |
| `vs-home` | the index of deliveries by day (its I1), and the lines of Home that open these lists | A |
| fu-stock-truth | the oldest first, `readDispatchHolds()`, the questions before posting and cancelling, receiving that starts empty | all |
| fu-papers | *Print labels* and the paper's gaps on a dispatch; it also changes `order-form.tsx` | A, B |
| fu-shell-search | the search functions for dispatches and purchase orders, which the lists reuse; a record of another company opens | all |
| fu-page-weight | the lower limits, and the grid's menus loaded late | all |
| fu-sales-truth | it owns `dispatch-gates.tsx`, whose comment and place on the page this slice changes after it | A |
| fu-imports-truth | the words of each kind, rows to correct downloaded, vendors of the same name shown | B |

None of these is on `main` on 23-12-2026. What this brief says of their work was read on their branches on that day; the builder checks it again.

### Rules for every screen of all parts
1. **All companies.** The drawing lists the work of all the companies a person holds, the company's name under the row. Today every list of the area reads one company, taken from `?company=` or else the person's first, whatever the top bar says (`inventory/dispatch/companies.ts`, `returns/companies.ts`, `procurement/companies.ts`). The lists follow the top bar: one company when one is chosen, else every company of the request (`ctx.entityIds`), the company shown only then. In that mode a person's rights are those they hold in every company, at the narrowest (`intersectGrants()`, `packages/domain/src/auth/resolve-principal.ts:105`), so nobody gains a read by it. A button on a row sends the row's own company. (lead to confirm)
2. **One main action a page, one other beside it, the rest under More; a row at most one button.** Every present function keeps a place, also those the drawing leaves out: a hold moved or let go, a movement reversed, a serial typed or scanned in an adjustment, a serial's page, an item taken off a vendor, a dispatch collected by the customer or sent between hubs, a quote's document. Losing one is a finding.
3. **A person is offered only what they may do.** Buttons follow the grants as they are ([the seed](../../../packages/db/seeds/role-permissions.ts)), not the drawing's roles. The drawing's menu is narrower than today's rights in places; the menu is `vs-shell`'s, and a page's own `screenAccess()` stays.
4. **Costs and rates.** A supplier's rate, a purchase order's amount and a vendor's quote show only with `procurement.rate.read`; value at cost only with `finance.cost.read`. Each such figure comes in a DTO of its own that is asked for only by a holder, so that the plain answer has no field for it. A page does not say that something is hidden.
5. **The count stays blind.** A counter without `inventory.stock.adjust` never sees what the ledger expects, how many lines differ, or a recount's first figure, before a count is posted: not on the list, the sheet, the item's page or in an error.
6. **Nothing drawn is a fact.** Names, figures, limits and days are the drawing's. A limit nobody set shows as not set.
7. **Addresses that others use keep their meaning.** Home opens `/inventory/dispatch?company=&view=` (`to_pick`, `ready`, `in_transit`), and `/inventory/counts` and `/inventory/warranty` with `?company=&state=`. Each still opens exactly the rows it named, also where a tab now holds two states: *To do* takes `to_pick` or `ready` as a filter. `/procurement/orders?view=approve`, `late` and `due` are new, and `vs-home` is told of them, since today it can only open the report.
8. **Words** follow the design system's §11. No paper number, state or role is written as code. The help pages of the screens (`apps/web/help/inventory-*.md`, `procurement.md`, `imports.md`) say the screen as it becomes.

### Part A, screen by screen

1. **Stock** (`/inventory/stock`). Inventory 16, 17, 34, 35.
   - **For the person:** the page opens on what runs low for a holder of `procurement.po.write` (the Executive and the Inventory Manager), and on all items for the others. The drawing opens it on what runs low for the General Manager too, who may not order; he has the tab beside it. (lead to confirm) *Running low* says per item what it needs: an order waits for it, nothing is ordered, the order is late, an order is drafted; with free, held for orders and due in. *All items* shows an item once, with where it stands (a hub and its quantity), in place of a row per bin.
   - **Kit:** page tabs with counts, the filter row (hub, category, search), the plain table with its phone form, the empty and failed states.
   - **Actions:** *New purchase order* for a holder of `procurement.po.write`; under More: Stock reports, Download the list. Hubs and bins, the overview and the value of the stock are tabs of this entry in `vs-shell`'s menu table (point 8). A row has no button; its name opens the item.
   - A counted hub says that its quantities are hidden while it is counted, to those from whom they are hidden (`hiddenByCount`) and to nobody else.
   - **Settled:** an item that an order waits for is listed also when it has no reorder rule. (lead to confirm)
   - **Reads:** S1, S2, S3, S16.

2. **The item's page** (`/inventory/stock/[entityId]/[itemId]`). Inventory 20 to 22, 28, 33; P17.
   - **For the person:** one page answers "do we have it, who waits for it, when does more come, and who sells it". A band says when an order waits, with one button. Three figures: free now, due in, waiting. Then what is held and for whom; who supplies it; and, beside, what each hub holds, the reorder level in words, and the last three movements with *Show all*.
   - **Its vendors' rates:** every reader of stock sees who supplies the item and in how many days. A holder of `procurement.rate.read` also sees each live quote, before GST, with its last day, the lowest marked by the rule of `readQuoteComparison()`; and *Order* on the row for a holder of `procurement.po.write`. A cost reader sees the value at cost per hub. **New:** a vendor's rates on the item's page. Today they are on *Compare quotes* alone.
   - **Kit:** the band, figures with comparison, sections with heading and link, the label-and-value list, More, the question.
   - **Actions:** *Adjust stock*; under More: *Move between bins*, *Change the reorder level*, *Remove the reorder level* (a question).
   - **Adjust stock:** the command takes a gain, a loss or damage and a quantity (`AdjustStockInput`), not a new total. The form keeps that, shows what the bin holds beside the box and says the result before saving, opens on a bin that holds the item, and reads serial numbers by the camera as picking does. The drawing's "there are now" box is not built, since a figure read a minute ago would undo another person's movement. (lead to confirm)
   - **Holds:** the customer's name stands first where the viewer may read the order, else "An order of another person". *Extend* is on the row only when the hold is within its reminder time; else, with *Move* and *Let go*, it is in the hold's own menu, so no right is lost. (lead to confirm)
   - **Compare across a category** stays at its address and is reached from Vendors' More. Dropping it is the owner's decision; the drawing's report asks it. (lead to confirm)
   - **Reads:** S4, S5, S6; movements as `getStockCard()` pages them.

3. **A serial's page** (`/inventory/serials/[id]`). Inventory 38, 40. No lane drew it. It takes the record layout: the item as its title, the serial number under it, where it is now in the band, its history as a list, *Raise a claim* as its action, one *Print the label* under More, which asks for the reason when it was printed before. Panel validation (`serial-dcr.tsx`) keeps its place and its rights. No new read.

4. **Dispatch** (`/inventory/dispatch`, `/[id]`, `/[id]/pick`). Inventory 1, 3 to 6, 11 to 15, 20, 30, 36.
   - **The list, for the person:** three tabs, *To do*, *On the road*, *Delivered*. *To do* holds what is to be picked and what is ready, the oldest first; each row says what it waits for and who moves it on, with the one button that is the viewer's: Pick, Add the numbers, Send off, Record arrival. *On the road* puts first a bill that is about to lapse or has lapsed, as `listLapsingDispatches()` finds it today. *Delivered* reaches any day. The search finds any dispatch by its number, its order, its customer. **New:** search, and deliveries older than today.
   - *Open orders to send* is a link to the orders ready to go, on the page `vs-sales` owns. No list of its own is built here.
   - **The dispatch, for the person:** the customer is the title. The band says the one thing it waits for, from `readDispatchHolds()`, with its button when the viewer may do it. The steps bar shows Picked, Ready, On the road, Delivered. Then what it carries, before it leaves, and the trip. The loan's and the panels' hold is said once: in the band, with its detail in *Before it leaves*, which fu-stock-truth reported as told twice. (lead to confirm)
   - **Steps say only what is recorded:** the time it left and arrived, and the challan's. Who picked it and when is not recorded on the dispatch, so that step has no name and no time.
   - **More** holds: the arrival photo, *Print labels*, the challan, *Record a return*, *Log leftovers*, *Record a new e-way bill*, *Cancel the dispatch* (with its reason).
   - **E-way bill.** The drawing asks number, last day, vehicle and driver. The command needs the number, both times, and the paper it is linked to; it takes no driver (`RecordEwayBillInput`). The form keeps the start time (now, changeable) and the linked paper (the challan's number, changeable) as filled boxes under *Change what it is linked to*. The driver is asked once, at *Mark ready* or *Send off*, and is filled in when known. Dates are typed with a clock, not guessed. (lead to confirm)
   - **Send off** repeats vehicle, driver and bill in its question, and names what is told to whom only as the product does it: a delivery's customer gets the WhatsApp message of a dispatch (`inventory.dispatch.departed` in the event catalogue), and only where the company's number and the customer's consent allow. The words say "The customer is told on WhatsApp where that is allowed". (lead to confirm)
   - **A collection and a transfer** are not drawn. They keep their words: a collection has no *On the road* step in its text, a transfer names the hub it goes to.
   - **Picking, a phone first:** one item in hand; its bin in large letters; "3 of 5 picked"; *Scan a serial number* in reach of the thumb, a box to type it, *Next*. It ends on *Mark it ready* with the packages' weight in the question. Using leftover stock is under More.
   - *Take off* a picked item, as drawn, does not exist: a pick only adds (`PickDispatchInput`), and no command undoes one. It is not drawn. The way back is to cancel the dispatch, which returns the picked stock to its bins, and the picked list says so. A command to undo one pick would be a slice of its own on the ledger. (lead to confirm)
   - A line's bins are those of its order's holds. A transfer has no holds, so it shows the storage bins that hold the item.
   - **Kit:** tabs with counts, the band, the list with one button a row, the label-and-value list, More, the question with a box, loading shapes of a list and a record.
   - **Reads:** S7 to S10.

5. **Stock counts** (`/inventory/counts`, `/[id]`, `/[id]/review`). Inventory 7 to 9, 14, 15, 25, 26, 34.
   - **The list:** *Open* and *Finished*. The hub's name opens the count; a row says where it stands and how much is counted ("12 of 40"), with one button: Count, or Review. A finished one says its result ("3 items corrected"), since a posted count's movements are in the ledger every reader of stock has.
   - **Counting, a phone first:** a bin, then one item at a time: *Save and go to the next*; what is counted is listed under it with *Change*; *Add an item that is not listed*. When nothing is left: *Send for review* in a question.
   - **The review:** opens on the differences, *All items* in the second tab. Each line has *Count again* only. *Post the count* asks and takes the reason. *Cancel the count* is under More, as is value at cost for a cost reader. On a phone each line is a card, so nothing is cut (7).
   - **The sheet to sign** holds what the records say (inventory 25). Its page is open only to a holder of `inventory.stock.adjust` (`counts/[id]/sheet/page.tsx:40`), so no counter reaches it. *Print to sign* is offered on a posted count alone. The sheet's page and its frame are `vs-print`'s, as that brief says; this slice owns the link.
   - **Kit:** tabs with counts, a number with minus and plus, the band, More, the question with a reason, the plain table's phone form.
   - **Reads:** S11.

8. **The other tabs of Stock**, which no lane drew. Inventory 10, 18, 19, 23, 29. The other briefs leave them to this slice. They get the header, the tabs and the kit's parts, and no new function. (lead to confirm)
   - **Hubs and bins** (`/inventory/hubs`): one hub at a time, chosen from the light list (S16), its bins as a plain table, its actions under More, so that the page no longer opens every bin of every hub. It reads one hub with `readHub()` (`queries/inventory/hubs.ts:36`). A transit hub's bins, one for each pair of hubs, are paged. Who may change a hub stays as it is.
   - **The overview** (`/inventory`) stays, since the Store Manager, the Project Manager and Accounts read it. What waits for a person comes first; a figure opens the list where the work is done, not a report (19); figures of zero are folded in one line. Its parts are shown on Home's *Stock* view too, so their props stay.
   - **The value of the stock** (`/inventory/valuation`): the header, the filters at once, the figures in line. The same part is shown on `/finance/stock-valuation` (`vs-money`), so its props stay.
   - The stock reports move to `/reports` and are `vs-insight`'s; the links here follow.

### The reads that are missing
Costs are **estimates**, not measured here, except where a measure is named. Each read is a domain query with the caller's rights, keyset paged where it lists, on both pools (the app's and the read-only one), with an `EXPLAIN (ANALYZE)` at the volumes of [stock](../../04-architecture-appendix/stock.md) in the early check. The target is 300 ms at p95. A tab's count stops at 99 and shows "99+", so that no tab counts a whole table. (lead to confirm)

| Read | What it answers | Built on | Cost (estimate) |
|---|---|---|---|
| S1 `listStockItems` | items once, with quantities and places; filters hub, category, search | pages `items` first, then sums the balances of that page's items | under 50 ms a page when paged by item; a sum over the company first is the risk: the list by bin was measured at 4.6 ms fresh and 2.9 to 7.5 s on an aged database with 266 hubs |
| S2 `listRunningLow` | below a reorder level, or waited for by an order: need, free, held, due, the draft or late order | `belowReorder` (`queries/inventory/reports.ts:110`), `reservation_needs`, open order lines | the dearest read of all: 100 to 300 ms; needs its own plan |
| S3 tab counts of Stock | two numbers | S1, S2 with a limit of 100 | the cost of S2 again unless the page shares the read; share it |
| S4 `readItemOrders` | who waits, who holds, with the customer where readable; the next day due; the drafted order | `listReservations()`, `listItemBackorders()`, `app.dispatch_order_facts()` as the pattern | under 20 ms |
| S5 `listItemVendors` and `listItemVendorRates` | who supplies one item; with rates, for a rate reader | `vendor_quotes_item_idx`, the lowest-quote rule of `readQuoteComparison()` | under 10 ms each |
| S6 `readItemValue` | value at cost per hub, for a cost reader | `item_costs`, `readStockValuation()`'s rule for one item | under 10 ms |
| S7 `listDispatchWork` | one list of picking and ready with what each waits for | `listDispatches()`; the holds of `readDispatchHolds()` for a page of dispatches in one read | holds one by one are about five reads a row, 250 a page; as a set, 50 to 100 ms. The rule must stay in `departureHolds()`, not be written twice |
| S8 delivered of any day, and tab counts | the past, newest first | `dispatches`, with the index on company and `delivered_at` that `vs-home` adds (its I1); if its plan did not need it there, this slice makes it | under 20 ms with it |
| S9 search | a dispatch by number, order or customer | fu-shell-search's `app.dispatch_search_ids()` finds by dispatch and challan number only; the customer's name and the order's number are missing and need `app.customer_search_ranked()` or a definer of their own, with the read rule of dispatches | 50 to 150 ms by name; also the search of recent deliveries for a return |
| S10 bins to pick from | a line's bins with quantities | `reservations.bin_id`; a transfer's from `stock_balances` | under 10 ms |
| S11 counts with progress and result | counted of all, and the corrected lines of a posted one | `countProgress` for a page; the ledger's movements of a posted count | under 50 ms; the number of differences before posting only for `inventory.stock.adjust` |
| S16 `listHubNames` | id, code, name of the hubs in use, no bins | `warehouses` | under 5 ms |

The product's own reads of names go through row security: where a viewer may not read a customer or an order, the row says so in plain words and does not fail.

### Two gaps without an owner
Both were reported by `fix/fu-test-suites` and not fixed. No `fix/fu-*` run file and no seat file on `ops/seats` takes either (searched 23-12-2026).
- **`listHubs()` takes about 12.3 s with 300 hubs** once a transit hub holds a bin for every pair of them: it copies a growing list for each bin (`packages/domain/src/queries/inventory/hubs.ts:82`). Its two reads take 113 ms. **What these screens need:** S16, since a filter or a picker of hubs needs no bin, and the bins of one hub, asked for when that hub is chosen. The parts stop calling `listHubs()` from Stock, the item's page, Hubs and bins, Stock counts, Warranty claims and the order form. Two callers stay, the order's page (`vs-sales`) and the stock reports (`vs-insight`): part A adds to the list in place, one line with no change of meaning, and tells both of S16. (lead to confirm)
- **Hubs and bins do not hold the group rule of [ADR 0016](../../adr/0016-catalogue-and-tax-writes-for-all-companies.md).** Four policies and the six `inventory.hub.*` and `inventory.bin.*` commands ask for `inventory.stock.adjust` for every company, and not that the request covers the group (`app.request_covers_group()`). A person who holds it in all their companies, but does not hold every company, may change a record all four share. It is a Tier A fix of policies and commands, not a matter of looks: a `fu-*` slice of its own, **before** part A draws the page Hubs and bins. **What that page needs from it:** the answer to "may this person change hubs now", and the refusal's words for a person in one company. Without it, part A keeps today's rule for the buttons and says so. (lead to confirm)

### Early check (each part; Tier A)
Committed with their tests, and reported, before any screen:
1. The reads of the part as contracts, queries and their `executeQuery()` actions; an index only where a plan needs one; for part B, `imports.job.discard`, its state and its migration when the lead keeps it.
2. **The tests to commit first**, for every read:
   - denied without the permission; another company's rows never answered; in All companies, exactly the rows of the companies held, and a person with different roles in two companies reads with the narrower.
   - no rate, amount or cost in the plain answer for each role that lacks the grant, and the priced read refused (`packages/domain/tests/security/phase3-isolation.test.ts` takes each new read).
   - the counter's list and sheet before posting hold no expected figure and no count of differences.
   - the same answer on both pools (`packages/domain/tests/queries/reader-parity.test.ts`); pages that neither repeat nor lose a row while rows change.
   - S7 says of each ready dispatch what `readDispatchHolds()` says, for every hold there is, and sends no loan or payment fact to a reader without that right.
   - S5's lowest quote equals the comparison's for the same item and day.
3. For a new command: denied, wrong company, happy path, repeated key, refused once adding has begun, and its audit row; the recipe is the skill `add-command`.
4. `EXPLAIN (ANALYZE)` of S1, S2, S7, S8, S11, B1, B2 and B4 at volume, in the pattern of `packages/domain/tests/spike/`.
5. A table of the kit's parts each screen uses, and what the kit lacks. Nothing is built twice and nothing is added to `packages/ui`: what lacks is reported.

### Journeys and pictures
Each in light, dark and on a phone (`apps/web/e2e/__screenshots__`), every picture opened and looked at, on a fresh database, holding only seed rows or what its own journey made. All these specs exist and are changed, not replaced.

| Part | Spec | The main work it does |
|---|---|---|
| A | `inventory.spec` | what runs low, all items, an item's page; adjust, move, reverse; the page as a Store Manager, a rate reader and a cost reader |
| A | `reservations.spec` | a hold found on the item's page and extended |
| A | `dispatch.spec`, `dispatch-gates.spec` | picked on a phone to *Mark it ready*, bill, sent off, arrived; found again by search; each hold in the band |
| A | `labels.spec` | a serial's label, a bin's, a dispatch's, at their new places |
| A | `inventory-home.spec`, `stock-valuation.spec` | the overview's figures open the work they count; the value of the stock (their stock report steps are `vs-insight`'s, `/finance/stock-valuation` is `vs-money`'s) |
| A | `stock-counts.spec` | counted blind on a phone, sent, one line counted again, posted, the sheet's link shown only then |

Empty, loading and failed states are seen on each list. The old addresses that lead elsewhere (`/inventory/surplus`, `/procurement/receipts`, `/procurement`) are opened once each.

### Weight
The limits are the lowered ones of fu-page-weight and none rises: on its branch the lists of this area are held to 182 to 210 kB and the records to 184 to 217 kB. Dialogs load when first opened: the forms of `stock-dialogs.tsx`, `warranty-dialogs.tsx`, `dispatch-actions.tsx` and `order-actions.tsx` are the ones that weigh. The scanner stays loaded on first use. `/procurement/vendors/[id]` needs a line of its own in `js-budget.json`, measured plus 5 %, which is a change to the checks and needs the owner's `checks-ok`. (lead to confirm)

### Files owned
Paths under `apps/web/src` unless they start with `packages` or `apps`.

| | A (`vs-stock`) |
|---|---|
| Pages, `app/(bos)/` | `inventory/` `page.tsx`, `stock`, `serials`, `hubs`, `valuation`, `dispatch`, `counts` (not `[id]/sheet`) |
| Components, `components/` | `dispatch`; `inventory/counts` (not `count-sheet-frame`); `inventory/` `stock-*`, `movements-table`, `serial-*`, `hubs-screen`, `home*`, `valuation-*`, `labels-dialog`; `procurement/reorder-rules`; `returns/` `leftover-stock`, `use-leftovers-dialog` |
| `screens/` and `actions/` | `inventory`, `inventory-home`, `dispatch`, `dispatch-gates`, `stock-counts`, `stock-valuation` (`screens` only), `reservations`, `labels` |
| `packages/domain/src/` and the contracts beside them | new files in `queries/inventory`; the one line of `queries/inventory/hubs.ts` |
| Journeys and help, `apps/web/` | the specs of the table above; `help/inventory-{home,stock,hubs,valuation,dispatch,counts}.md` |

**Files two slices use** (lead to confirm):

| File | Also used by | Rule |
|---|---|---|
| `components/inventory/reservations-panel.tsx` | the order's page (`vs-sales`) | `vs-sales` owns it. Part A builds its own list of holds on the item's page and needs the file's change dialog, which is not exported today (`ChangeDialog`, line 228): part A moves it, unchanged, to a file of its own and exports it, as its only edit there |
| `components/dispatch/order-dispatches.tsx`, `make-dispatch.tsx`, `components/returns/order-returns.tsx` | shown only on the order's page | `vs-sales` owns them |
| `components/dispatch/dispatch-table.tsx`, `components/returns/return-table.tsx` | the order's page through the three files above | part A owns the first, A2 the second; both keep names and props, and the new lists are new files |
| `components/dispatch/dispatch-gates.tsx` | fu-sales-truth, before | part A, after it merged |
| `components/inventory/raise-claim-button.tsx`, `RaiseClaimDialog` | the customer's page (`vs-leads`) | A2 owns both and keeps the button's props; part A shows the button on a serial's page |
| `inventory/home*`, `valuation-*` | Home (`vs-home`), `/finance/stock-valuation` (`vs-money`) | part A owns them and keeps their props |

### Do not touch
- `packages/ui`, `packages/tokens`, the shell, `nav.ts` beyond what `vs-shell` leaves to an area.
- `components/inventory/availability.tsx` (`vs-sales`), `components/inventory/reports-*` and `/inventory/reports*` (`vs-insight`), `/inventory/counts/[id]/sheet` and `count-sheet-frame.tsx` (`vs-print`), `/finance/stock-valuation` and the month-end stock check (`vs-money`).
- `src/print` (`vs-print`); the field app's arrival and jobs (`vs-field`); the project's material (`vs-projects`); the vendor's payments and Tally (`vs-money`).
- Every command, definer and policy that exists, the ledger above all; `departureHolds()`; `app.stock_move()`; the import commands of other kinds; the queries behind the overview, the value of the stock and the reports.
- `js-budget.json`, apart from the one new line of part B; `docs/08-design-system.md`.

### Review

**Verdict: not ready to merge. One high finding blocks it** (picking writes a quantity nobody typed); the second row of the table should be fixed with it, since both are small. No critical finding. The blind count, the costs and the figures held against everything tried.

**Databases.** The slot's `postgres` was migrated, seeded and given the journeys' rows (`e2e:seed`); nothing else has run on it. Copies on the same server carried the rest, and are dropped: one for the browser, one for the volume, one for the rule files and their breaks, one fresh for each run of journeys. The copies were made by migrating a second database with a stand-in for `pg_cron`. The figures, the answers sent to the browser and the volume were read before any run that ages a database.

### Findings

| Severity | Where | What goes wrong, and when | Fix | Certainty |
|---|---|---|---|---|
| High | `apps/web/src/components/dispatch/picking-screen.tsx` lines 216 to 229 (`NumberStepper` with its step of 1), `packages/ui/src/number-value.ts` `settled()` | **Picking cable writes a quantity nobody typed.** Of a transfer of 12.5 metres I typed 7.5 and pressed Save: the screen said "Picked 8" and the ledger holds 8.000. With 4.5 left, a touch in the box and out of it makes 4 of it; with 0.5 left the box goes to 0 and Save is off, so the line can never be finished by a person who touches it. An order, a transfer and the ledger all take three decimals; the picking on `main` was a plain decimal box and took them. | Give the box the item's unit: whole steps for `nos` and `set`, `step={0.001}` or a plain decimal `Input` for metres, kilograms and litres; a test with 7.5 of 12.5 | Confirmed, in the browser and in the ledger |
| Medium, to be fixed before the merge | `packages/domain/src/queries/inventory/dispatch-gates.ts`, `knownFactsOf()`, and the words of the dispatch's band and list | **A Store Manager is told a dispatch may leave when it may not.** Dispatch 960108 waits for the customer's loan. The Inventory Manager, Accounts, the Project Manager, the General Manager and the Executive read "Cannot leave yet" and "This dispatch waits for the customer's loan". The Store Manager reads "Ready to leave", "Everything is in place to leave. Nothing holds it. The store sends it off.", and "Everything is in place" in the list. A gate he may not know of is treated as no gate, and the screen turns that into a promise. The same follows for a payment that is due. | Tell the words whether a gate went unasked; then say that the dispatch is packed and that whoever sends it off checks the rest. Never say that nothing holds it. | Confirmed, in the browser as each role |
| Medium | `apps/web/src/components/inventory/stock-dialogs.tsx` lines 358 and 473 | *Adjust stock* and *Move between bins* show a lost answer through `FailureMessage`, not `SaveFailure`. With the answer lost the movement of +3 was in the ledger, and the form said "Something went wrong on our side. Please try again in a minute." A second press is safe (one movement stands), but a person who believes the sentence, closes the form and does it again later adds it twice: a new form carries a new key. These are the two forms of the item's page that write to the ledger | `SaveFailure` in both; the same in `make-dispatch.tsx` line 54 and `serial-dcr.tsx` line 165 (read only) | Confirmed for *Adjust stock*, in the browser and in the ledger; read for the others |
| Medium | `apps/web/src/components/inventory/item-parts.tsx` and the dispatch's table of what it carries | While a hub is counted, a Store Manager's page of an item says "Some of this stock is being counted", and under it "Free now 0, None on hand", "The company holds none of this item", "No stock is held for an order" and "No movements yet". The dispatch says "No bin holds it" of stock that is on the shelf. Each is false, and the counter cannot tell a hidden figure from an empty shelf. | Where a count hides it, say that it is being counted in the place of each zero and each empty line | Confirmed, in the browser |
| Medium | `apps/web/src/screens/scan/scan-field.tsx`, `take()` (its `resolve` is awaited over codes read before the wait) | Two serial numbers scanned one straight after the other, on a slow line: the first is dropped and only "JCTDL-S2 found" is said. A handheld scanner sends a code and Enter in a blink, so it happens at the ordinary pace of a store. The line still says "2 more to scan", which is all that tells of it. | Take codes one at a time in a queue, or add to the newest list by a function | Confirmed, in the browser, with the answers held back 0.8 and 1.5 s |
| Medium | `packages/ui/src/number-stepper.tsx` as the picking uses it (`max={left}`) | 20 typed for 2 is saved as 2 without a word: the box corrects itself in the moment of the press. The number is safe, but a person who took 20 off the shelf is told "Picked 2". | Refuse with the sentence the server already has ("That is more than is left to pick on this line") | Confirmed, in the browser |
| Medium | `apps/web/src/components/inventory/counts/serial-count.tsx` and `errors.stock_count_serial_unknown` | A count takes any code as "added" and refuses the whole set at Save: "We don't know this serial number for this item." With three in the list it does not say which one, so the counter has to take them off one by one | Name the serial number in the sentence | Confirmed, in the browser |
| Medium | `apps/web/src/components/inventory/bin-work.tsx`, `WorkCard`, at text of double size on 400 px | The bin beside the item's name does not give way, and the name breaks to one letter a line; the card becomes some 3,800 px high (WCAG 1.4.4) | Let the bin's chip shrink or stand above the name | Confirmed, by picture |
| Medium | `apps/web/src/components/screens/use-command.ts`, `run()`, and the journeys | **No test fails when a form sends a new key on every press.** I made `run()` send a fresh key each time: the 127 web unit tests of the screens, the stock and the dispatch parts passed, and so did 25 journeys of the slice (one failed for another break, six behind it did not run), while *Adjust stock* then wrote +3 twice after a lost answer. The unit tests hold the functions that choose the key, none holds that `run()` sends it. The part is older than the slice, but the slice leans the whole ledger on it | One journey that loses the answer after the server has it (`route.fetch()`, then `abort()`), presses again and reads one movement | Confirmed, by breaking it |
| Medium, on `main` too | `apps/web/next.config.ts` line 55 | *Scan with the camera* is offered on picking and counting and can never open: with a camera present and allowed, the browser answers "NotAllowedError", and the person is told to "Allow the camera for this site", which no setting of theirs can do. With text to type or a handheld scanner the work still goes on | `camera=(self)`, with a test of the header; until then, do not make it picking's main button | Confirmed, in the browser |
| Medium, not the slice's | `packages/domain/src/queries/inventory/reports.ts`, `stockOnHandRows` without `belowReorder` | The older report *Stock on hand* takes 4.8 s at p95 for a Store Manager of one company at the brief's volume (178 ms for an Inventory Manager), because the counter's policy is asked of every balance. `main`'s index gives the same 4.8 s once it has grown by inserts, so the slice did not cause it; right after an index is built it takes 0.13 s with either. | Weigh the policy on one row for each item, as `heldItem()` does with `offset 0` | Measured |
| Low | Brief, line 104, and `apps/web/src/screens/inventory-home.ts` | The brief says a figure "opens the list where the work is done, not a report" and that "figures of zero are folded in one line". Neither is built: the zeros stand in their places, and three figures open reports | Build it, or have the brief changed | Confirmed |
| Low | `apps/web/src/screens/inventory-home.ts`, `ewayLapsing` | The overview's *E-way bills running out* says 0 and opens *On the road* with 1 row: the figure and its list are not of the same thing. `main` has the same link. | Open the list filtered to what it counts, or leave the link off at zero | Confirmed |
| Low | `packages/domain/src/queries/inventory/count-work.ts`, `readCountDifferences` | One run of the review's read for each count in review: 75 ms at p95 for one count of 2,500 lines, 683 ms for eight, against 300 ms and against the brief's "none runs a read for each row" | One read over all the counts of the page | Measured |
| Low | `apps/web/src/components/dispatch/picking-screen.tsx` line 117 | After a second pick on one line the toast says "Picked 10" to a person who took 2: it is the line's total | Say what was taken now, or "10 of 12.5" | Confirmed, in the browser |
| Low | The counting page | Two people on one bin: the second one's 10 takes the place of the first one's 1 without a word to either. The review shows the difference, not that two people disagreed | Say on saving that another person had counted it, with no figure | Confirmed, in the browser and in the table |
| Low | The counting box (`counting-screen.tsx` line 369) | 7.5 of an item counted in whole pieces is saved | Refuse a part of a piece for `nos` and `set` | Confirmed, in the browser |
| Low | The review, *Count again* | One press takes the count out of review and back to the counters, with no question, and nothing puts it back but counting and sending again | Ask, or give the toast an undo | Confirmed, in the browser |
| Low | The item's way back, and the tabs of Stock | From a list searched for "canal" the item's way back leads to `/inventory/stock?company=1`: the search and the tab are lost. *Hubs and bins* and *Overview* drop the chosen company; the other three tabs keep it | Carry the list's address and the company | Confirmed, in the browser |
| Low | *Running low* | A row says "30 free, Nothing ordered" and not the level it is under (100), so the reason it is listed is not there; the drawing leaves it out too | Say "30 free, level 100" | Confirmed, by picture |
| Low | The phone's lists | A row is a card of some 214 px, two on a screen, against about 110 px in the drawing; the item's three figures stand one under another against three across; the name that opens a row is 22 px high against the brief's 44 px | A row of the drawing's shape in the kit's table; the figures three across | Confirmed, by picture |

**The shell's and the kit's, met here:** a Store Manager's bar on a phone holds Home, Customers, Converting, Quotes and Menu, so neither Stock nor Dispatch is in reach of the thumb, and at 320 px "Customers" and "Converting" touch; the menu's *Stock* opens the overview first; the kit's badge does not wrap, which causes most of the sideways movement below.

### Scores

I had seen the builder's table before I gave these, because it stands in the file I was sent to read. A dash means not shown.

| Point | Stock, All items | An item | Dispatch, one dispatch | Picking | Stock counts | Counting | The review | Hubs and bins | Overview, value |
|---|---|---|---|---|---|---|---|---|---|
| 1 Tokens, shared parts | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 |
| 2 Layout of its kind | 9 | 8 | 9 | 10 | 9 | 10 | 10 | 9 | 9 |
| 3 Actions | 10 | 10 | 10 | 8 | 10 | 10 | 8 | 10 | 10 |
| 4 Menu and way back | 8 | 8 | 10 | 10 | 10 | 10 | 10 | 8 | 8 |
| 5 Words and states | 9 | 6 | 6 | 6 | 10 | 7 | 10 | 10 | 8 |
| 6 Accessibility | 8 | 9 | 8 | 9 | 8 | 6 | 9 | 9 | 9 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journeys and pictures | 7 | 6 | 7 | 6 | 7 | 7 | 7 | 7 | 7 |
| 9 Beside the drawing | 8 | 7 | 9 | 9 | 9 | 9 | 9 | not drawn | not drawn |
| 10 Critique | 8 | 7 | 7 | 5 | 9 | 7 | 8 | 8 | 7 |

**What keeps each from 10, and where I differ from the builder**
- **2:** on a phone a row is a tall card, and an item's three figures stand one under another; in the narrow column on a computer a hub's figures fall to a second line. The builder gave 10.
- **3:** picking's main button on a phone or a computer is a camera that cannot open; *Count again* acts on one press. The builder gave 10.
- **4:** the way back loses the search; two tabs lose the company.
- **5:** where the builder gave 10 everywhere, the item's page and the dispatch tell a Store Manager things that are not so, picking corrects a number in silence, and counting does not name the serial number it refuses. *Running low* hides the level; the overview has a figure that its list does not match.
- **6:** axe is clean on every screen. The marks are for text at double size (counting worst), and no screen reader was tried by anyone. The builder gave counting 9.
- **7:** every page is within its budget; Lighthouse was not run, by me or in the report. Counting stands 0.7 kB under its limit.
- **8:** the new pictures are not made. A lost answer that reached the server, a part of a metre and the Store Manager's words on a held dispatch have no journey.
- **9:** the differences the builder names are right. Not named: the item's figures stacked on a phone.
- **10:** picking is 5 while it can write a wrong quantity.

### What was run

- `pnpm build` (passed), the page budgets (138 pages within), copy lint (clean), the document links (one broken, in `fu-label-files.md`, not this slice's).
- **Rule files:** `stock-work`, `dispatch-work`, `count-work`, `reader-parity`, `inventory-home`, `phase3-isolation` 82 of 82; the domain's `stock-counts` and `dispatch` commands 48 of 48; `stock-work-actions` 4 of 4; the database's `stock-counts` and `grants` 435 of 436. The one that failed ("no session may create temporary objects") is my copy's: the right is taken from the database itself, and the slot's own has it taken.
- **Journeys**, on the built app and fresh copies, pictures not compared: on a computer, light: `stock-counts`, `dispatch`, `dispatch-gates` 35 passed; `inventory`, `labels`, `reservations`, `inventory-home`, `stock-valuation`, `returns`, `warranty` 56 passed; on a phone: `stock-counts`, `dispatch`, `dispatch-gates`, `inventory`, `labels`, `reservations`, `inventory-home` 54 passed, 2 skipped. Each count holds the 19 sign-ins.
- **Axe and width:** 16 addresses for six roles (the Executive over all companies), at 1280 px light and dark, 400 px light and dark, 320 px, and 400 px with doubled text; the review's three tabs as the Executive: no axe violation, no page error.

**Text at double size, 400 px:** *Running low* moves 46 px sideways, *To do* 21 to 35 px, *Stock counts* 49 px, counting 18 to 85 px. The report names the first only. At the usual size nothing is wider than the screen at 400 or 320 px.

**By keyboard** (the item, Dispatch, one dispatch, counting, *Hubs and bins*): the order follows the page, every stop shows its ring, and *Adjust stock* gives the focus back to its button after Escape.

**The camera.** The builder is right. The built app sends `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`, and with a camera present and allowed the browser refuses it. `origin/main` has the same line, there since 04-12-2026 at the latest (this clone's history ends there), so the slice did not bring it.

### What a person in a hurry leaves in the ledger

| What was done | What the screen said | What the ledger holds |
|---|---|---|
| Save pressed, the answer lost, Save pressed again (serial number) | "The answer did not arrive. Check your connection, then try again. Nothing is saved twice.", then "Picked 1" | One movement of 1 |
| A double press on Save (2 metres) | "Picked 10" (the total) | One movement of 2 |
| A second person saves 4 from a page opened before the first one's 2 | "That is more than is left to pick on this line. Enter a smaller quantity." | Nothing more; the second person's page is made new |
| A serial number of another item | "JCTDL-S1 is not known here" | Nothing |
| A reload with serial numbers scanned and not saved | They are gone, without a warning | Nothing |
| A count: a double press, the answer lost and pressed again | "Journey gated pump is saved."; the sentence above | One line each time; no movement before the count is posted |
| A count: a tab left open after another tab sent the count for review | "This count is no longer open for counting. Refresh the page to see where it stands." | Nothing changed |
| *Adjust stock*, the answer lost, pressed again | "Something went wrong on our side. Please try again in a minute.", then "Stock adjusted." | One movement of 3 |
| 7.5 metres picked of 12.5 | "Picked 8" | One movement of 8: wrong |
| A count of 7.5 for a pump, counted in whole pieces | "Journey dealer pump 3 is saved." | The line holds 7.5 |

### The journeys' strength: six breaks, each undone

| Break | What fails |
|---|---|
| The blind count lifted while a count is in review | One test of the domain, one of the database; not the slice's own files |
| The blind count lifted altogether | The journey `stock-counts` ("is counted blind") |
| The loan taken out of what holds a dispatch | Three tests of `dispatch-work`, and the journey `dispatch-gates` |
| *Running low* counts orders that wait for nothing | One test of `stock-work`; no journey |
| The value of a count's differences shown to everyone | Two tests of the domain's `stock-counts`; not the slice's own files |
| A new key on every press | **Nothing** (see the findings) |

The journeys' `expectBlind` reads the words on the page, not the data the browser is sent; that the data holds nothing is shown by the reads below and by the strict contracts.

### Figures, answers and times

**Figures against their lists** (the browser's copy: the seed's rows, three dispatches I made, one count of a whole hub). Every tab number of Stock, Dispatch and Stock counts equals the rows of the list it opens, for the Executive over all companies and over each of the four, and for the Inventory Manager, the Store Manager, Accounts, the Project Manager and the General Manager of company 1; the items, the waiting orders, the levels, the dispatches and the counts were counted again by SQL and agree. All 17 figures of the overview were opened, for each role and company: 16 agree, *E-way bills running out* does not (above).

**What the browser is sent.** Every answer of 35 addresses was recorded for eight roles. No cost, supplier rate or value reaches a role without the grant: the only rupee figures of the Inventory Manager and the Store Manager are a dispatch's worth, which SECURITY keeps for them. While a whole hub was counted, no answer to the Store Manager held a quantity, a hold, a movement, a serial number or a bin of it: not the counting page's data, the item's page and movements, the four older reports, a serial's page (not found), the dispatch, the review or the sheet typed by hand (not found). A Tele-caller and a Field Engineer open none of these screens. The counter's search (Ctrl K) finds no serial number and no item, and a dispatch by its number only.

**Reads at the brief's volume** (1,000,000 balances, 2,000,000 movements, 24,000 levels, four companies, eight counts in review of 2,500 lines), as `app_user` and `app_reader` with row security on, 40 runs each, p95 in ms: Running low by one item 44 and 39 (Inventory Manager), 198 and 202 (Store Manager, counts live); the older report below its level 42 and 41, and 199 and 200; All items over four companies 6 and 8, and 14 and 16; Running low over four companies 166 and 183, and 777 and 756 for a Store Manager, which confirms the miss the report names; Stock's tab numbers 39 and 39; who waits for an item 11 and 10; Dispatch's tab numbers 11 and 11; the counts' tab numbers 2 and 2. The overview's figure *no movement* takes 1,293 ms for a Store Manager; the slice did not change its rule.

### Found sound

- `app.dispatch_find_ids()` (0455) checks its right in its body, keeps to the companies of the request, has an empty search path, and stands in DATABASE; the three indexes of 0456 match the plans that asked for them.
- One dispatch and one count hold against two people, a double press, an old tab and a lost answer, but for the findings above.
- Every tab's number is its list's; no role reads a cost, a rate or a value it has no grant for.

### Not shown

- No role is limited to one hub (rights are for a company), so only the hub's filter was tried.
- The full security suite, lint and typecheck were not run again; the dark journeys were not run; no Lighthouse, no screen reader, no real phone or handheld scanner.
- Two people were tried in two windows of one computer. *Move between bins*, *Make a dispatch* and a panel's certificate were read, not run, with a lost answer.
- Six journeys behind the one that failed on the broken build did not run there, so the key's break was met by the rest only.
- Pictures against the baselines prove nothing here: the fonts differ, and the baselines are the old screens'.
