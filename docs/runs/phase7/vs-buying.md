# Buying: purchase orders, receiving, vendors and imports (vs-buying)

| | |
|---|---|
| Branch | `feat/vs-buying` on GitHub, from `main` after `feat/vs-stock` has merged, or before it: neither waits for the other |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the brief drafted by seat 5 (lane 544) as part B of [vs-stock](vs-stock.md), Opus 5.6; moved here by seat 17 (lane 746) |
| State | brief drafted; waits for the fix slices vs-stock names for part B |
| Next step | the early check |

## Brief
This is part B of the brief of [vs-stock](vs-stock.md), moved here word for word; the points and the reads keep their numbers. What all parts share stays in that file and binds this slice too: what to read first, the split and its addresses, what it waits for, the rules for every screen, what a read must keep to, the early check, the journeys and their weight, the files two slices use, what not to touch, the review checklist, what is built beside it and how the slice runs. Its reports are `report: vs-buying <stage>`, in this file. The marks **(lead to confirm)** are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `stock`, which hold where this brief says otherwise.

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
| Read | What it answers | Built on | Cost (estimate) |
|---|---|---|---|
| B1 `listPurchaseWork` | the three views with first item, hub, vendor, search | `listPurchaseOrders()`; `app.purchase_order_search_ids()` finds by the order's number only, so vendor and item are missing | 20 to 60 ms; 50 to 150 ms with a search |
| B2 totals of a page of orders | with GST, for a rate reader, a DTO of its own | `purchaseOrderTotals`, the tax engine per order | 50 orders of a page in one read of lines; under 50 ms |
| B3 what came in, and who to call | receipts with serials and bins; the vendor's first person | `goods_receipts`, `serials`, `vendor_contacts` | under 20 ms |
| B4 vendors with what the list shows | person, goods, days, open and late orders, kind, counts | `listVendors()` | 20 to 60 ms |
| B5 a vendor's open orders | for the page | B1 with a vendor | under 20 ms |

### Journeys
| Part | Spec | The main work it does |
|---|---|---|
| B | `purchase-orders.spec` | drafted from an item's *Order*, approved, sent, received by scan with one short, seen in *Received*; the same screens with no rate anywhere |
| B | `procurement.spec` | a vendor added, its page, a quote, the comparison; a role without rates |
| B | `imports.spec` | a file matched, checked, added; rows to correct downloaded; an identity column left out; thrown away when that is built |

### Files owned
Paths under `apps/web/src` unless they start with `packages` or `apps`.

| | Files |
|---|---|
| Pages, `app/(bos)/` | `procurement`, `imports` |
| Components, `components/` | the rest of `procurement`; `imports` |
| `screens/` and `actions/` | `procurement`, `purchase-orders`, `imports`, `screens/import-*` |
| `packages/domain/src/` and the contracts beside them | new files in `queries/procurement` and `queries/imports`; `commands/imports/discard.ts` |
| Journeys and help, `apps/web/` | its specs; `help/procurement.md`, `help/imports.md` |

### Questions for the owner
2. Does the comparison of quotes across a category stay, now that an item's page shows its own vendors?
3. Who may import (P31), as the audit asks. Nothing changes here until it is answered.

## Report

## Review
