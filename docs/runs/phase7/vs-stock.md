# Stock, dispatch, returns, buying and imports (vs-stock)

| | |
|---|---|
| Branch | `feat/vs-stock` on GitHub, from `main`; the parts split off on `feat/vs-returns` and `feat/vs-buying` (lead to confirm) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A for all three parts ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the lists read across a person's companies, and part B has a new write (lead to confirm) |
| Usage | briefed on seat 5, lane 544, Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads and edits the brief |

## Brief
The owner approved the design on 23-12-2026. This slice gives the stock area its drawn screens. It is work done standing up, with a phone in one hand: picking, counting and receiving come before the desk.

**Read first:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), its language and its 10/10 checklist; the drawing's `pages/stock.js` and `pages/rest.js` with the reports of the lanes `stock` and `rest` (`origin/docs/design-proposal`; `design-proposal.md` of this folder there); the audits `inventory.md` and `procurement.md` in `docs/14-reviews/2026-12-ux-audit/` ("inventory 4" and "P13" below are findings there); [the Phase 3 design](../../03-roadmap-appendix/phase3.md) §6 to §9 for what each command checks; the measures in [stock](../../04-architecture-appendix/stock.md).

**A mark on each point.** "New" is a function the product does not have. "(lead to confirm)" is a choice of this brief that no approved document settles.

### Split in three (lead to confirm)
There are 29 screens and 21 missing reads. Cut in two, the first half would still hold 19 screens, among them four the drawing leaves out and the other briefs count on (Hubs and bins, the overview, the value of the stock, a serial's page). So it is cut twice, where no screen is shared.

| Part | Slice and run file | Holds | Points | Screens |
|---|---|---|---|---|
| A | `vs-stock` (this file) | Stock and its tabs, the item's page, a serial's page, Dispatch, picking, Stock counts | 1 to 5, 8 | 12 |
| A2 | `vs-returns` (`feat/vs-returns`) | Returns and leftovers, Warranty claims | 6, 7 | 7 |
| B | `vs-buying` (`feat/vs-buying`) | Purchase orders, the order form, receiving, Vendors and a vendor's page, the comparison, Imports | 9 to 14 | 10 |

The lead moves the points of A2 and B to run files of their own; what is said for all parts goes with them.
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

### Parts A and A2, screen by screen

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

6. **Returns and leftovers** (`/inventory/returns`, `/[id]`, `/new`, `/inventory/surplus`, `/surplus/log`). Inventory 1 to 3, 12, 24, 27, 30, 37, 39.
   - **One page, three tabs:** *To do*, *Leftovers*, *Finished*. `/inventory/surplus` leads to its tab, so old links hold. A return's row says from whom, why, since when and what it waits for, with one button.
   - **Record a return**, started here. **New:** the last deliveries to choose from, with a search, in place of a delivery's number known by heart; and from a purchase receipt for goods that go back to a vendor.
   - **The return:** items are decided one at a time: back on the shelf (and its bin), to leftovers, or written off (and why), for a part of the quantity too. `DisposeReturnInput` already takes this line by line, so nothing is written in a new way. A wrong number is answered beside its box. Finished lines fold up.
   - **New:** a tip on a line when an order waits for the same item in that hub. It says so and links to the item; it sets nothing aside.
   - **Leftovers:** where each came from, what is left, and **new:** which dispatch being picked could use it. *Write off* is under the row's menu, with a question. Logging leftovers uses the same form as a return's lines.
   - **Kit:** tabs with counts, the list with one button a row, radio buttons, number with minus and plus, the question.
   - **Reads:** S9, S12 to S14.

7. **Warranty claims** (`/inventory/warranty`, `/[id]`). Inventory 11, 12, 14, 16.
   - **The list:** *With us*, *With the vendor*, *Finished*; the oldest first; what each waits for, what is wrong, since when.
   - **Start a claim** from here. **New:** today it starts on a customer or a serial. The customer is searched, then their products with the last day of each warranty; one out of warranty is shown with its date and cannot be chosen; *I do not know which one yet* is a choice, as the command allows (`RaiseWarrantyClaimInput`).
   - **The claim:** the band with its next step, the steps bar, what happened as a log, the product. Costs for a cost reader. *Turn down* is under More, with its reason.
   - The vendor's answer is a credit note with its amount, the one settlement the command takes (`SettleWarrantyClaimInput`). The drawing's "a new one in its place" is not built: a replacement comes in as a goods receipt, and the form says so. (lead to confirm)
   - The drawing turns the band yellow after ten days without an answer. Nobody set that limit, so the page shows the days and no colour. The number is a question for the owner. (lead to confirm)
   - **Reads:** S15.

8. **The other tabs of Stock**, which no lane drew. Inventory 10, 18, 19, 23, 29. The other briefs leave them to this slice. They get the header, the tabs and the kit's parts, and no new function. (lead to confirm)
   - **Hubs and bins** (`/inventory/hubs`): one hub at a time, chosen from the light list (S16), its bins as a plain table, its actions under More, so that the page no longer opens every bin of every hub. It reads one hub with `readHub()` (`queries/inventory/hubs.ts:36`). A transit hub's bins, one for each pair of hubs, are paged. Who may change a hub stays as it is.
   - **The overview** (`/inventory`) stays, since the Store Manager, the Project Manager and Accounts read it. What waits for a person comes first; a figure opens the list where the work is done, not a report (19); figures of zero are folded in one line. Its parts are shown on Home's *Stock* view too, so their props stay.
   - **The value of the stock** (`/inventory/valuation`): the header, the filters at once, the figures in line. The same part is shown on `/finance/stock-valuation` (`vs-money`), so its props stay.
   - The stock reports move to `/reports` and are `vs-insight`'s; the links here follow.

### Part B, screen by screen

9. **Purchase orders** (`/procurement/orders`, `/procurement/receipts`). P5 to P10, P12, P20, P21, P33 to P35, P39.
   - **For the person:** *Needs attention* (to approve, rates missing, to send, late), *Due in*, *Received*. Who may approve, rate or send opens on the first, the others on *Due in*. The vendor's name comes first and the order's number under it; the first item and how many more; the day it is due; the total with GST for a rate reader. One button a row: Review, Add rates, Send, Receive. Filters: hub and vendor; the search takes a vendor, an item or a number.
   - *Goods received* is no longer a list of its own: the *Received* tab and the order say it, and `/procurement/receipts` leads there. (lead to confirm)
   - **Kit:** tabs with counts, the list with one button a row, the filter row. **Reads:** B1, B2.

10. **A purchase order** (`/procurement/orders/[id]`). P10, P11, P13, P19, P36, P37.
    - **For the person:** a band by its state with one button: *Approve*, whose question names the total for a rate reader; *Send by email*; *Receive the goods*. *What came in* shows each receipt with its serial numbers and bins. Delivery, and who to call, a `tel:` link as the vendor's sheet has today.
    - **More:** *Mark as sent by hand*, *Change the draft*, *Download the PDF*, *Return to the vendor*, *Reverse a receipt*, *Close*, *Cancel*, each as fu-stock-truth leaves its question. Who drafted it sees who can approve, as fu-stock-truth builds it.
    - **Reads:** B3.

11. **The order form** (`/procurement/orders/new`, `/[id]/edit`). P3 to P5, P14 to P16, P21 to P24, P41 to P43.
    - **For the person:** the vendor is found by a search; *Change the vendor* asks, since the lines go with it; *Deliver to* starts empty; the unit and the quoted rate stand by each line's boxes; a wrong value is answered beside its box; the page says that the amounts, GST and the total are shown when it is saved. The form's foot stays in view on a phone.
    - The drawing's running total before GST is not built: no screen computes a price, a tax or a total (`screens/format.ts:2`, and the form's own note). If the lead wants it, the server answers it as a read, with the tax engine and the rounding of the saved order. (lead to confirm)
    - It reads `company`, `vendor` and `item` from its address (the seam). Today it takes the first 200 vendors by name (`order-form-data.ts`), so the 201st cannot be chosen; the search removes that limit.
    - **Reads:** `listVendors()` with its search; `getVendor()`.

12. **Receiving** (`/procurement/orders/[id]/receive`), a phone first. P2, P24, P42, P43.
    - **For the person:** the invoice's number and date; every box empty; the bin as a chip that can be changed; "Scan 1 more serial number" on the line that waits. *Scan* is the main button until everything entered is scanned, then *Save the receipt*. The question says what goes into stock and what is still to come, short or over.
    - No new read: `getReceiveGoods()` has the lines and bins. `PostGoodsReceiptInput` stays.

13. **Vendors and a vendor's page** (`/procurement/vendors`; **new address** `/procurement/vendors/[id]`). P16, P18, P33, P39, P40; the comparison P17, P38.
    - **The list:** *Suppliers*, *Contractors*, *Archived*; who to call, what they supply, delivers in, open orders with the late ones named. *Add a vendor* opens the form with fu-imports-truth's notice of a vendor of the same name. **New:** the open orders and the kind of goods on the list.
    - **The page** takes what the side sheet holds and gives it an address, a way back and its open orders. *New purchase order* and *Add a quote*; under More: *Change details*, *People*, *Archive*. A band when a quote ended. A vendor with no items says what to do next (P16). *Take off the list* for an item keeps its place (P18). Rates only for a rate reader.
    - `/procurement` and `/procurement/compare` keep working: the first leads to the orders, the second is under Vendors' More (point 2).
    - **Reads:** B4, B5.

14. **Imports** (`/imports`, `/new`, `/[entityId]/[jobId]`). P1, P25 to P32, P45; fu-imports-truth answers P1, P27, P30 and P45 before.
    - **The way in:** Settings › Connections, as `vs-shell` places it, and More of each list whose rows can be imported. The links on lists other slices own are theirs to place; this slice gives them the address `/imports/new?kind=<kind>`, which the page already reads. Who may import does not change (P31 is the owner's question).
    - **For the person:** *To finish* and *Added*, the kind first. A new import begins with what is being brought in, of the kinds the person may bring; the page names the columns that are needed and those that help. Matching is one table with a row per column of the file, also those that go nowhere. A column with identity numbers is shown as left out and cannot be matched, as today.
    - **The check:** *To correct*, *On the list already?*, *Ready*, *Repeated*, as tabs with counts, then *Add 41 vendors* in a question that says what will happen. The end says what was added, with a link to the list.
    - **New writes of the drawing, in this order** (lead to confirm which are built now):

      | New | What it needs | Recommendation |
      |---|---|---|
      | *Throw this import away* before anything is added | a command `imports.job.discard`; a state after `uploaded`, `mapped` and `previewed` (`job-state.ts` has none, so a new migration of the state check); the purge clears its rows at once | build it (P32): a wrong file with people's numbers should not wait for the purge |
      | *A row on the list already: the same, or another* | a command that stores the choice, and a preview and a commit that respect it, for each kind that finds twins | not now; it changes how every kind is added. The tab lists the rows and says what will happen to them; the person leaves one out by correcting the file |
      | *Correct a row here* | a command that writes a cell of `import_rows.raw_json` and checks the row again; the identity-number rule must run on what is typed | not now; fu-imports-truth's download of the rows to correct does the work |
      | *A ready-made file per kind* | a file of headings made from the import fields, no example rows | build it: no write, no invented data |

    - **Reads:** none missing for what is recommended. `getImportReconciliation()`, `listImportRows()` and `listImportJobs()` have it, the last across the person's companies already.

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
| S12 returns with names and what they wait for | customer or vendor, reason, lines to decide | `listReturns()` | under 20 ms (open returns were 5.7 ms on fu-stock-truth's branch) |
| S13 deliveries and receipts to start a return from | the last ones with customer and first item | S9 | under 50 ms |
| S14 leftovers that a dispatch can use; an order waiting for a returned item | a link, never a hold | `listSurplusSuggestions()` turned round; `reservation_needs` | under 50 ms |
| S15 claims of several states, oldest first; products of a customer with ended warranties | the list and *Start a claim* | `listWarrantyClaims()`, `listClaimSerials()` | under 20 ms |
| S16 `listHubNames` | id, code, name of the hubs in use, no bins | `warehouses` | under 5 ms |
| B1 `listPurchaseWork` | the three views with first item, hub, vendor, search | `listPurchaseOrders()`; `app.purchase_order_search_ids()` finds by the order's number only, so vendor and item are missing | 20 to 60 ms; 50 to 150 ms with a search |
| B2 totals of a page of orders | with GST, for a rate reader, a DTO of its own | `purchaseOrderTotals`, the tax engine per order | 50 orders of a page in one read of lines; under 50 ms |
| B3 what came in, and who to call | receipts with serials and bins; the vendor's first person | `goods_receipts`, `serials`, `vendor_contacts` | under 20 ms |
| B4 vendors with what the list shows | person, goods, days, open and late orders, kind, counts | `listVendors()` | 20 to 60 ms |
| B5 a vendor's open orders | for the page | B1 with a vendor | under 20 ms |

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
| A2 | `returns.spec` | started from the last deliveries, each item decided, leftovers logged and used; back to a vendor |
| A2 | `warranty.spec` | started from the list, to the vendor, credited; turned down |
| B | `purchase-orders.spec` | drafted from an item's *Order*, approved, sent, received by scan with one short, seen in *Received*; the same screens with no rate anywhere |
| B | `procurement.spec` | a vendor added, its page, a quote, the comparison; a role without rates |
| B | `imports.spec` | a file matched, checked, added; rows to correct downloaded; an identity column left out; thrown away when that is built |

Empty, loading and failed states are seen on each list. The old addresses that lead elsewhere (`/inventory/surplus`, `/procurement/receipts`, `/procurement`) are opened once each.

### Weight
The limits are the lowered ones of fu-page-weight and none rises: on its branch the lists of this area are held to 182 to 210 kB and the records to 184 to 217 kB. Dialogs load when first opened: the forms of `stock-dialogs.tsx`, `warranty-dialogs.tsx`, `dispatch-actions.tsx` and `order-actions.tsx` are the ones that weigh. The scanner stays loaded on first use. `/procurement/vendors/[id]` needs a line of its own in `js-budget.json`, measured plus 5 %, which is a change to the checks and needs the owner's `checks-ok`. (lead to confirm)

### Files owned
Paths under `apps/web/src` unless they start with `packages` or `apps`.

| | A (`vs-stock`) | A2 (`vs-returns`) | B (`vs-buying`) |
|---|---|---|---|
| Pages, `app/(bos)/` | `inventory/` `page.tsx`, `stock`, `serials`, `hubs`, `valuation`, `dispatch`, `counts` (not `[id]/sheet`) | `inventory/` `returns`, `surplus`, `warranty` | `procurement`, `imports` |
| Components, `components/` | `dispatch`; `inventory/counts` (not `count-sheet-frame`); `inventory/` `stock-*`, `movements-table`, `serial-*`, `hubs-screen`, `home*`, `valuation-*`, `labels-dialog`; `procurement/reorder-rules`; `returns/` `leftover-stock`, `use-leftovers-dialog` | the rest of `returns`; `inventory/` `warranty-*`, `raise-claim-button` | the rest of `procurement`; `imports` |
| `screens/` and `actions/` | `inventory`, `inventory-home`, `dispatch`, `dispatch-gates`, `stock-counts`, `stock-valuation` (`screens` only), `reservations`, `labels` | `returns`, `warranty` | `procurement`, `purchase-orders`, `imports`, `screens/import-*` |
| `packages/domain/src/` and the contracts beside them | new files in `queries/inventory`; the one line of `queries/inventory/hubs.ts` | new files in `queries/inventory` | new files in `queries/procurement` and `queries/imports`; `commands/imports/discard.ts` |
| Journeys and help, `apps/web/` | the specs of the table above; `help/inventory-{home,stock,hubs,valuation,dispatch,counts}.md` | its specs; `help/inventory-{returns,surplus,warranty}.md` | its specs; `help/procurement.md`, `help/imports.md` |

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

### Review checklist
- The 10/10 checklist of `visual-build.md` for every screen, in light, dark and on a phone, for each role that opens it.
- No role gained or lost a function: each button of the present screens is found on the new ones, or its absence is named here.
- No rate, amount, cost or expected quantity reaches a person without the right: in the page, its data, an error, a file or a tab's count.
- All companies shows only the companies held, and a button acts in its row's company.
- What a dispatch waits for is worked out in one place, and the list and the page agree.
- Every serious action asks, and its button names what happens. *Cancel* never means two things in one dialog.
- Picking, counting and receiving are done with one thumb at 320 px, by typing as well as by scanning, and nothing typed is lost on a failed save.
- Every "New" above is built as described, or reported. Nothing drawn was copied as a fact: no name, day, limit or rate.
- Every list has its `EXPLAIN`; none runs a read for each row.
- The old addresses lead on; links from Home, notices, search, help and emails still open.

### Built beside you
- **Queued fix slices** (`fix/fu-*`, [the push plan](push-plan.md)): stock-truth, imports-truth, papers, shell-search, page-weight, sales-truth (this slice waits for these six); test-suites, money-confirm, projects-truth, settings-safety, inbox-knowledge, field-jobs, ci-journeys, merge-guard, finance-speed, messaging-controls, voice-fallbacks, hr-leave, files-guides, sales-assistants, visits-race, phone-signout. SR1's sessions and lockout is before them.
- **The other visual slices** (`feat/vs-*`): `vs-kit` and `vs-shell` first; `vs-home`; then side by side `vs-leads` (the customer's page), `vs-sales` (the order's page, which shows this area's holds, dispatches and returns), `vs-projects`, `vs-money`, `vs-insight` (the stock and purchase reports), `vs-settings`, `vs-public`, `vs-print` (challan, purchase order, labels, the count sheet and its page) and `vs-field` (the engineer's arrival).
- **Borders read on 23-12-2026** against the drafts of `vs-shell`, `vs-home`, `vs-insight`, `vs-print` and `vs-field`: they agree with this file, apart from the split. **Not read, still outlines:** `vs-leads`, `vs-sales`, `vs-projects`, `vs-money`, `vs-settings`. What this file asks of them (`reservations-panel.tsx`, the three parts on the order's page, *Raise a claim* on the customer's page, `/finance/stock-valuation`, the import links on their lists) is a proposal for the lead to settle.

### Questions for the owner
1. After how many days without an answer from a vendor does a warranty claim need a person? The drawing shows ten; nothing is set.
2. Does the comparison of quotes across a category stay, now that an item's page shows its own vendors?
3. Who may import (P31), as the audit asks. Nothing changes here until it is answered.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-stock <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-stock blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
