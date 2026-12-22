# Inventory: the screens as they are

The audit of the `inventory` area for the design proposal ([the brief](../../runs/phase7/ux-audit.md)), made on 22-12-2026 (UTC) in a cloud session against the build of `8f8a93baa`. It records what is there and what makes it hard to use; it proposes nothing to build. "Own picture" is one taken for this audit; only those linked are kept here. Paths under *Evidence* are from `apps/web/src`, and `inventory/…` alone means `app/(bos)/inventory/…`.

## 1. Summary
The worst five, in order:
1. **On a phone the Dispatch, Returns and Leftover stock tables are cut at the edge**, though the store works on phones: the challan, the status and even the only action are off the screen (findings 1 and 2).
2. **A dispatch or return drops out of sight.** The lists stop at 50 rows and hide the oldest with no message; a dispatch delivered yesterday or cancelled is in no list, and search does not know its number (3 and 4).
3. **A dispatch screen offers the wrong next step.** "Send off" is the main button when the e-way bill is still missing, "Mark ready" opens a form when nothing is picked, and each refusal comes only after the form is filled (5 and 6).
4. **The count review does not fit a desktop for those who see costs**, and posting a count changes stock at once from the foot of the page (7 and 8).
5. **Actions move from screen to screen, and the menu holds eight or nine Inventory entries in one flat list**, five with the same icon (10 and 11).

## 2. The screens
Score is out of 10. *Weight* is the size last measured against the limit in `js-budget.json`, in kB; every page is within about 2 kB of its limit. *Pictures*: L light, D dark, P phone, in `apps/web/e2e/__screenshots__`; "own" means taken for this audit.

| Screen | Kind; follows it? | Reached from | Weight | Pictures | Score | The one change that would raise it most |
|---|---|---|---|---|---|---|
| Inventory overview `/inventory` | Dashboard; yes, but every figure weighs the same | Menu, Home's Inventory tab | 199.9 / 201 | LDP, figures masked; own LDP | 5 | Show what waits before the zeros |
| Dispatch `/inventory/dispatch` | List; not on a phone | Menu | 198.6 / 200 | LDP (Ready tab); own To pick, Delivered today | 4 | Let every dispatch be found, on a phone too |
| Dispatch sheet `…/dispatch/[id]` | Record page; actions sit under the heading, not in it | Dispatch list, order | 228.9 / 230 | LDP in two states; own in four | 5 | Lead with the one step that can be done now |
| Picking `…/pick` | Task page; yes | Order, dispatch sheet | 219.0 / 220 | LDP | 8 | End on "Mark ready" instead of "Back to the dispatch" |
| Returns `/inventory/returns` | List; not on a phone | Menu | 198.6 / 200 | LDP, rows masked; own LDP | 5 | Start a return from here |
| New return `…/returns/new` | Form; yes, but in a full-width page with no way back | Delivered dispatch, receipt | 218.1 / 219 | None; own LDP | 7 | A way out other than the browser's Back |
| Return sheet `…/returns/[id]` | Record page; as the dispatch sheet | Returns list | 227.8 / 229 | LDP; own LDP | 5 | Put the decision on the line it decides |
| Leftover stock `/inventory/surplus` | List with a form above it; the page slides sideways on a phone | Menu | 228.5 / 229 | LDP, rows masked; own LDP | 4 | Fit a phone |
| Log leftovers `…/surplus/log` | Form; as New return | Delivered dispatch, Leftover stock | 218.0 / 219 | None; own LDP, with the not-found state | 6 | Say "not found" beside the number, not on an empty page |
| Stock `/inventory/stock` | List; yes | Menu | 255.3 / 256 | LDP; own LDP | 6 | A first row nearer the top on a phone |
| Stock card `…/stock/[company]/[item]` | Record page; actions in a second row | Stock list, serial | 262.5 / 263 | LDP and three dialogs; own for two roles | 5 | Holds and waiting orders before 50 movements |
| Hubs and bins `/inventory/hubs` | Settings list; no, every bin of every hub is open | Menu | 245.5 / 246 | LDP and one dialog; own LDP | 4 | Hubs first, bins on opening one |
| Stock counts `/inventory/counts` | List; main action above the filter | Menu | 246.3 / 247 | None; own LDP | 6 | Let the hub's name open the count |
| Counting `…/counts/[id]` | Task page; yes | Counts list | 222.4 / 223 | LDP | 7 | Go on to the next item after saving |
| Count review `…/review` | Record page; no, its actions are at the foot | Counts list, counting | 246.4 / 247 | The table alone; own LDP in three states | 4 | Fit the table; ask before posting |
| Count sheet `…/sheet` | Print preview; no | A link on the review | 198.5 / 199 | None; own LDP | 4 | Decide which job it does: count on, or sign |
| Serial `…/serials/[id]` | Record page; yes | Search, a movement's link | 246.3 / 247 | LDP; own LDP | 6 | One "Print label" action |
| Warranty claims `/inventory/warranty` | List; yes | Menu | 240.1 / 241 | LDP, masked; own LDP | 7 | Start a claim from here |
| Warranty claim `…/warranty/[id]` | Record page; yes, the best of the area | Claims list | 207.1 / 208 | LDP closed, five dialogs; own LDP raised | 8 | "Reject" shown as the end it is |
| Stock valuation `/inventory/valuation` | Report; yes | Menu, Stock reports | 257.3 / 258 | LDP; own L, P | 7 | Figures aligned to the right |
| Stock reports `/inventory/reports` | Library; yes | A text link at the foot of the overview | 198.0 / 199 | LDP | 5 | One reports library, not two |
| Stock on hand | Report; yes | Stock reports, overview | 236.4 / 237, shared | LDP; own LDP | 7 | Rows that open the stock card |
| Stock movements | Report; yes | Stock reports | shared | None; own LDP | 6 | A row that opens its movements |
| Stock ageing | Report; yes | Stock reports, overview | shared | None; own LDP | 6 | As Stock on hand |
| Backorders | Report; an empty filter | Stock reports | shared | None; own LDP | 5 | Orders that open |
| Purchase orders and receipts | Report; yes | Stock reports, overview | shared | None; own LDP, empty | 6 | Send its overview figures to Purchase orders |

**Empty states**: seen on Dispatch, Returns, Leftover stock, holds and waiting orders on the stock card, movements on the review, and the purchase orders report; from the code alone on Stock, Hubs and bins, Stock counts, Warranty claims and Stock valuation. **Errors**: seen as refusals inside a form or dialog, and all said what to do; an error that stops a whole page was not seen. **Loading**: not seen on any screen; read from the code (finding 31).

**Menu entries.** Needed on their own by the evidence of section 5: Dispatch, Stock, Stock counts. Hubs and bins is set up once and is edited by the Executive alone. Leftover stock and Returns both begin on a delivered dispatch. Stock valuation is also a card of Stock reports. The overview repeats Home's Inventory tab for the General Manager and the Executive.

## 3. Findings
High: a person cannot do the task, or does the wrong thing. Medium: slow, confusing or inconsistent. Low: finish.

### High
1. **The lists of the store's daily work are cut on a phone.** Dispatch is 450 px wide in a 366 px box and Returns 481 px, so the challan, the e-way bill date and part of the status are out of view, with no sign that the table slides. The design system turns tables into cards at this width, and Stock, Stock counts and Warranty claims do. Evidence: [own picture](pictures/inventory-dispatch-phone.png); `phone/dispatch-list`, `phone/dispatch-sheet`; `components/dispatch/dispatch-table.tsx:31`, `components/dispatch/dispatch-sheet.tsx:111`, `components/returns/return-table.tsx:27`.
2. **Leftover stock slides sideways as a whole page on a phone, and hides its only row action.** With one row the page is 427 px wide on a 400 px screen, "Write off" is off the edge, and the write-off dialog opens cut on the right. Evidence: [own picture](pictures/inventory-leftover-phone.png); `components/returns/surplus-lots.tsx:50`.
3. **With more than 50 dispatches or returns waiting, the oldest vanish.** Both lists read 50 rows, newest first, and drop the answer's "there are more"; the picker thinks the list is complete while the customer who has waited longest is missing. Read from the code, not seen with 51 rows. Evidence: `inventory/dispatch/page.tsx:52`, `inventory/returns/page.tsx:58`; `packages/domain/src/queries/inventory/dispatch.ts:172`. Leftover stock does load more (`components/returns/surplus-lots.tsx:122`).
4. **A dispatch cannot be found once its day has passed.** The tabs are To pick, Ready, On the road and Delivered today; there is no search, and the search box in the top bar answers "Nothing matches that" for a dispatch's number. A return or leftovers start from a delivered dispatch, usually days later, so the person must first find the order. Evidence: `screens/dispatch.ts:21`; searched 960106 and 98101 in the running app.
5. **"Send off" is the main button while the e-way bill is missing.** The sheet says "Needs an e-way bill: Yes" among nine details, gives the accent colour to "Send off", and refuses only after the vehicle and driver are typed. The General Manager and the Project Manager do not even see "Record e-way bill", and nothing says who must record it. The same happens while a loan or a panel certificate holds the dispatch. Evidence: [own picture](pictures/inventory-dispatch-ready.png); `desktop-light/dispatch-gates-loan`, `dispatch-gates-panels`.
6. **"Mark ready" opens a four-field form when nothing is picked**, then refuses it. Evidence: [own picture](pictures/inventory-mark-ready-refused.png); `components/dispatch/dispatch-actions.tsx:98`.
7. **The count review does not fit a 1280 px desktop for an Executive.** With the value column the item column shrinks to about 40 px and wraps over six lines, a minus sign parts from its amount, and "Count again" is cut at the edge. The reviewer cannot scan for what differs, which is the page's whole job. Evidence: [own picture](pictures/inventory-count-review-executive.png); for the Inventory Manager, less badly, `desktop-light/count-review`.
8. **"Post count" changes the stock at once.** No question follows, and the button is the last thing on a page of 1,227 px on a desktop and 2,850 px on a phone for five lines, below the figures it acts on. Cancelling a dispatch, which can be undone by making another, does ask. Evidence: own picture; `components/inventory/counts/review-screen.tsx:264`.
9. **A count started by mistake cannot be cancelled until something is counted.** "Cancel count" is on the review, and no link leads there while the count is "Not started", though the review's own address works and offers the button. Until it ends, stock in those bins is hidden from the counters. Evidence: `components/inventory/counts/counts-screen.tsx:143`, `components/inventory/counts/counting-screen.tsx:270`.

### Medium
10. **Inventory fills a third of the Inventory Manager's menu and is lost in the Executive's.** Eight entries of 23 for the Inventory Manager, eight of 28 for the Store Manager and nine of 74 for the Executive, in one flat list with no heading. Overview, Dispatch, Returns, Leftover stock and Stock share one icon, and Hubs and Stock counts another, so the icons tell nothing apart. "Month-end stock check" sits elsewhere in the list. Evidence: [own picture](pictures/inventory-overview.png); `nav.ts:332`, `nav.ts:394`, `nav.ts:779`.
11. **The main action has no fixed place.** Top right of the heading on a claim and a serial; under the heading at the left on dispatch and return sheets, "Add hub" and "Start a count"; at the right of a second row on the stock card; at the foot on the count review; and nowhere on Returns and Warranty claims. Evidence: `desktop-light/stock-card`, `stock-hubs`, `dispatch-sheet`, `serial-dcr`; own pictures of the claim and the review.
12. **The way back changes too.** A button at the top right, a link at the foot (counting, review), a full-width button (picking), or nothing (new return, log leftovers, a report, the count sheet). On a claim "All claims" stands first among the actions. On a phone the back button comes before the action the person came for. Evidence: `phone/dispatch-sheet`, `phone/stock-card`; own pictures.
13. **A delivered dispatch shows two rows of buttons that differ for no reason the reader can see**, "Open challan" and "Open arrival photo" above "Record a return" and "Log leftovers", all of equal weight. Evidence: `desktop-light/dispatch-sheet`; `inventory/dispatch/[id]/page.tsx:118`.
14. **Destructive actions follow no rule.** "Cancel dispatch" and "Cancel return" are solid red beside the main button on every visit; "Cancel count" is plain; "Reject", which "can't be reopened", ends in the ordinary accent button; "Release" is plain in the row and red in its dialog. Evidence: own pictures; `components/dispatch/dispatch-actions.tsx:159`, `components/inventory/counts/review-screen.tsx:276`, `components/inventory/reservations-panel.tsx:177`.
15. **A cancel dialog offers "Cancel" beside "Cancel dispatch".** Both read as cancelling the dispatch; a hurried person can close the dialog believing it is done. Returns and counts do the same. Evidence: [own picture](pictures/inventory-cancel-dialog.png).
16. **The company is chosen in three ways, below a fourth in the top bar.** Outlined pills (Dispatch, Returns, Leftover stock), soft chips (Warranty claims), and a list with a button to press (Stock, Stock counts, Stock valuation, the reports). The first three also ignore the company chosen in the top bar and open on the first one. Evidence: own pictures as the Executive; `inventory/dispatch/page.tsx`, `inventory/returns/page.tsx`, `inventory/surplus/page.tsx`.
17. **Filters work in three ways.** Tabs with no numbers, chips with numbers, and lists that need a button. That button is the page's main one on Stock, Stock valuation and the reports, and a plain one on Stock counts; on Backorders it stands alone with no filter to apply. On a phone the filters of Stock on hand fill 720 px before the first row. Evidence: `phone/inventory-report-stock-on-hand`; own picture of Backorders.
18. **The overview does not say what to do first.** Seventeen equal tiles, thirteen of them zero in the seeded company, with no order of urgency; for the Executive they repeat for four companies, 3,208 px on a desktop and 7,864 px on a phone. "Reorder alerts 0" stands above "Below reorder level 3" with nothing to tell them apart. Returns waiting to be decided have no figure. Evidence: [own picture](pictures/inventory-overview.png); `screens/inventory-home.ts:17`.
19. **The overview's purchasing figures open a report, not the work.** "Orders waiting for approval" leads to a table with nothing to approve in it, while Purchase orders is another menu entry. Evidence: `screens/inventory-home.ts:112`.
20. **Numbers that name another record are plain text.** The order on a dispatch sheet, the dispatch and order on a return, serial numbers on both, the item and order in every stock report, the order in "Orders waiting for this item". The same order number is a link in "Stock held for orders" just above. Evidence: `components/dispatch/dispatch-sheet.tsx`, `components/returns/return-sheet.tsx`; `components/inventory/reservations-panel.tsx:119` against `:368`.
21. **The stock card puts history before today.** Up to 50 movements come before the holds, the waiting orders and the reorder rule, and on a phone each movement is a card of about 240 px. "In each hub" leaves out what is free, which the Stock list shows. Evidence: `phone/stock-card`; own pictures.
22. **Adjusting stock starts from a guess.** The dialog opens on "Found (add stock)" and the first hub and bin, even when the item is elsewhere, and does not say what the bin holds. Serial numbers are typed into a plain box with no camera, though picking and returns have one; counting has none either. Evidence: `stock-adjust-dialog`; `components/inventory/stock-dialogs.tsx:78`, `:170`.
23. **Hubs and bins shows everything at once.** Every bin of every hub is open, each hub has up to four buttons that repeat its name, and the page is 3,777 px on a desktop and 9,184 px on a phone. On the phone each bin's menu floats in the middle of an empty line. Evidence: `stock-hubs` in all three.
24. **A return is decided far from its line.** One long button per item ("Decide Journey return pump, light") stands at the top with no accent, though it is the only thing left to do; the table shows "To storage 0, to leftover stock 0, written off 0". Evidence: `returns-sheet-received` in all three.
25. **The count sheet is in doubt about its job.** It says "Print it and have it signed", but opens for a count not yet started with the quantities in the records on it, the very figures counters must not see. It opens in a new tab with no way back, its text touches the edge of the frame, in dark it is a white sheet beside a black gap, and on a phone the quantities are out of view. The link to it is only on the review. Evidence: [own picture](pictures/inventory-count-sheet.png); `components/inventory/counts/review-screen.tsx:217`.
26. **"Send for review" is the bright button while items remain uncounted**, and is refused; and after each saved item the person must find the next "Count" themselves. Evidence: own pictures of counting; `components/inventory/counts/counting-screen.tsx:265`.
27. **After a return's line is decided, the keyboard's place is lost.** Focus falls to the top of the page, so a keyboard or screen-reader user starts again for each serial. The dispatch dialogs are built the same way, without a place to return to; only the return was tried. Evidence: tried in the running app; `components/returns/return-actions.tsx`, `components/dispatch/dispatch-actions.tsx:174`.
28. **Removing a reorder rule happens at once**, with no question and no message, and purchase orders are then no longer drafted for that hub. Evidence: `components/procurement/reorder-rules.tsx:92`.
29. **Two sets of stock reports, one of them hidden.** "Reports" is in the menu; "Stock reports" is a text link at the foot of the overview, and while it is open the menu marks "Inventory overview". The same screen is "Stock valuation" in the menu and "Stock value" on its card. Evidence: `inventory-reports`; own pictures.
30. **The dispatch's vehicle and driver are asked for in up to three dialogs** (Mark ready, Record e-way bill, Send off), and the e-way bill and return dates use the browser's own box, which here showed month before day, while the rest of the app writes DD-MM-YYYY. Evidence: own pictures; `components/dispatch/dispatch-actions.tsx:352`, `components/returns/return-actions.tsx:169`.

### Low
31. **Loading shows the wrong shape.** Detail pages and forms load as a six-row list, and the overview, the reports and the count sheet have no loading state of their own. Evidence: the `loading.tsx` files under `inventory/`; not seen running.
32. **Empty states come in two forms**, a dashed box and a bare line of grey text, and none offers the one action the design system asks for (`docs/08-design-system.md:138`). Evidence: own pictures of Dispatch, Returns and the purchase orders report.
33. **Section headings come in two sizes on one page.** "Reorder rules" is smaller than its neighbours on the stock card. Evidence: `desktop-light/stock-card`; `components/inventory/stock-card-screen.tsx:117` against `components/procurement/reorder-rules.tsx:67`.
34. **Numbers do not line up.** Stock, Stock valuation and the count review set most figures to the left, the reports to the right; on the review "Counted" alone is on the right. On hand carries its unit and Reserved and Free do not. Evidence: `stock-list`, `stock-valuation`, `count-review`.
35. **The words drift.** "Leftover stock" on screens but "Surplus" for its bin and "surplus holds leftovers"; "vendor" in the reports and reorder rules, "supplier" on returns and claims; "hub" and "godown"; "Every hub" and "All hubs"; "In Metre"; "running out" and "lapses". Evidence: `apps/web/messages/en.json:9164`, `:9350`, `:9214`.
36. **Two texts send people to the wrong place.** Dispatch says to use "its order's Dispatch tab", but the order page has a section, not tabs; and the e-way bill notices say "Ask Accounts to extend" to an Inventory Manager who can record it himself. Evidence: `apps/web/messages/en.json:12423`, `:12440`; own picture of the order.
37. **A wrong dispatch number leads to an empty page.** One sentence and no box to try again. Evidence: `inventory/surplus/log/page.tsx:51`; own picture.
38. **A serial always offers "Print the label" and "Print the label again"** side by side; the difference (the second asks why) shows only after pressing. Evidence: `serial-dcr`.
39. **Small targets.** The tick boxes for serials when deciding a return and using leftovers are 16 px in short rows, and the links in lists are 17 to 22 px high on a phone, against the design system's 44 px. Row spacing keeps the links within WCAG 2.5.8. Evidence: measured in the running app; `components/returns/return-actions.tsx:274`, `components/returns/use-leftovers-dialog.tsx:74`.
40. **The panel warning stretches across the whole page** as a coloured bar while the loan warning beside it is a small badge. Evidence: `dispatch-gates-panels`.
41. **On a phone the company's name runs into the search icon** in the top bar. This is the shell's, seen on every picture of the area. Evidence: `phone/stock-list`.

No screen of the area has an action that needs dragging, except the photo box, which also has "Choose a file". Colours come from the tokens; no hard-coded one was found in the area's components. The headings of eighteen pages were read in the running app: each has one main heading and skips no level.

## 4. The actions
Who sees an action follows `packages/db/seeds/role-permissions.ts`. IM Inventory Manager, SM Store Manager, GM General Manager, PM Project Manager, Acc Accounts, Exec Executive, FE Field Engineer (their own jobs, mostly from the field app). The dispatch sheet's rows were checked in the running app as six roles; the rest are from the code.

| Action | Where it sits today | Look | Who sees it |
|---|---|---|---|
| Open a figure's list | Overview tiles | Tile | All readers: Exec, GM, IM, SM, PM, Acc |
| Stock reports | Foot of each company on the overview | Link | The same |
| Deliver from here, Customer collects | Order page, Dispatch section | Main, plain | Exec, GM, IM, PM |
| Pick | Dispatch sheet, row under the heading | Main | Exec, GM, IM, PM |
| Mark ready | The same row | Plain; main once nothing is left to pick | Exec, GM, IM, PM |
| Record e-way bill | The same row | Plain | Exec, IM, Acc |
| Send off | The same row | Main | Exec, GM, IM, PM |
| Record arrival | The same row | Main | Exec, GM, IM, PM, FE own |
| Open challan, Open arrival photo | The same row | Plain | All readers |
| Cancel dispatch | The same row, last | Red | Exec, GM, IM, PM |
| Record a return, Log leftovers | A second row, delivered dispatch only | Plain | Exec, IM |
| All dispatches | Heading, right | Plain | All readers |
| Use camera, Pick serials, Pick | Picking, under the chosen line | Plain, main | Exec, GM, IM, PM |
| Use leftover stock, Release | Leftover stock panel on the dispatch and picking | Plain | Exec, GM, IM, PM |
| Add certificate number | Dispatch checks; the serial's heading | Plain | Exec, IM |
| Return to supplier | Receipts list (procurement) | Link | Exec, IM |
| Record return | Foot of the new return | Main | Exec, IM |
| Receive, Send to supplier | Return sheet, row under the heading | Main | Exec, IM |
| Decide (one per item) | The same row | Plain | Exec, IM |
| Cancel return | The same row | Red | Exec, IM |
| Log leftovers (by dispatch number) | Box above the Leftover stock list | Plain | Exec, IM |
| Write off | Leftover stock, last cell of the row | Plain, red in its dialog | Exec, IM |
| Show stock, Clear filters | Stock, under the filters | Main, plain | All readers |
| Adjust stock, Move between bins | Stock card, second row at the right | Main, plain | Exec, IM |
| Reverse | Stock card, end of a movement | Plain, red in its dialog | Exec, IM |
| Extend, Move, Release a hold | Stock card and order, three buttons a row | Plain | IM and Exec; GM extends |
| Save rule, Remove | Foot of the stock card | Main, plain | Exec, IM |
| Add hub | Hubs and bins, under the heading | Main | Exec |
| Edit, Add bin, Archive a hub | In each hub's box | Plain, text only | Exec |
| Print labels | Each hub's box, right; each bin's menu | Plain, menu | Exec, IM |
| Edit or archive a bin | Bin's three-dot menu | Menu | Exec |
| Start a count | Stock counts, under the heading | Main | Exec, IM |
| Show counts | Under the filter | Plain | All readers |
| Count, Review | Stock counts, "Open" column | Links | Count: Exec, IM, SM. Review: Exec, IM, once started |
| Count, Save count, Change | Counting, on each item | Main, main, plain | Exec, IM, SM |
| Find | Counting, "Found an item that isn't listed?" | Plain | Exec, IM, SM |
| Send for review | Foot of counting | Main | Exec, IM, SM |
| Count again | Count review, end of each line | Plain | Exec, IM |
| Print sheet | Beside the review's status; then the sheet's own button | Link, then main | Exec, IM |
| Post count | Foot of the review | Main | Exec, IM |
| Cancel count | Below Post count | Plain | Exec, IM |
| Print the label, Print the label again, Open stock card | Serial's heading | Plain | Labels: Exec, IM; card: all readers |
| Raise a warranty claim | Customer page, serial's heading | Plain | Exec, IM |
| Identify the serial, Give a replacement, Send to the supplier, Close the claim | Claim's heading, one at a time | Main | Exec, IM |
| Reject the claim | Claim's heading, last | Plain | Exec, IM |
| Show report, Show valuation | Under the filters | Main | Report: all readers. Valuation: Exec, Acc |
| Download file | Heading, right | Plain | Exec, GM, IM, PM, Acc, not SM; valuation: Exec, Acc |

## 5. What each role comes to do
The order is judged from the permissions, the PRD and the state machines, not from use: nobody has used the app yet, so every "most frequent" is **a guess**.

| Role | Comes to, most frequent first | Evidence |
|---|---|---|
| Inventory Manager ("Stock, procurement, vendors, dispatch, RMAs", PRD §2) | 1. See what waits today. 2. Pick, mark ready and send off. 3. Record an e-way bill. 4. Look up an item and what is free. 5. Receive and decide returns. 6. Adjust, move, extend a hold. 7. Start, review and post a count. 8. Work warranty claims. 9. Print labels. | Every `inventory.*` write but hub editing; INV-02, INV-03, INV-05 to INV-08; RPT-01 |
| Store Manager ("Walk-ins and own records") | 1. Look up whether an item is in stock (guess: for a customer at the counter). 2. Count a hub when asked. Dispatch, Returns, Leftover stock and Warranty claims are read-only here, and four of the eight entries. | `inventory.stock.read`, `inventory.count.record`; no dispatch or adjustment permission; INV-02 |
| General Manager ("Operations, SLAs, escalations; no cost data") | 1. See what is late or stuck, on Home's Inventory tab. 2. Open a dispatch a customer asks about. 3. Now and then make, send or cancel a dispatch, or extend a hold. | `inventory.dispatch.write`, `sales.order.cancel`; RPT-01, INV-05 |
| Project Manager ("Projects, subsidy gates, scheduling, QC") | 1. Check whether a project's material has left or arrived (reaches it from the order). 2. Make a dispatch for a job. 3. Check free stock before a visit. | `inventory.dispatch.write`, `inventory.stock.read`; INV-03, INV-05 |
| Accounts | 1. Record and extend e-way bills. 2. Read the stock valuation and the month-end check. 3. Check a return or claim before a credit note (guess). | `inventory.eway.write`, `finance.cost.read`; INV-05 |
| Executive | 1. Read the overview and the valuation across companies. 2. Set up hubs and bins, once. 3. Everything else as a stand-in. | All permissions at scope `all`; hub editing needs `inventory.stock.adjust` for all companies |
| Field Engineer | 1. Record an arrival with its photo, in the field app. No Inventory entry shows in the menu, since the permission covers only their own jobs. | `inventory.dispatch.arrive` own; INV-05 |

## 6. Pictures opened, and what was not seen
**Opened: 102 repository pictures**, 34 names in light, dark and phone. The tall ones (`stock-hubs`, `inventory-home-gm-view`) were read to 1,700 and 2,000 px, and to 1,000 px in dark.
- `inventory-home.spec.ts`: `inventory-home`, `inventory-home-section`, `inventory-home-gm-view`, `inventory-reports`, `inventory-report-stock-on-hand`.
- `inventory.spec.ts`: `stock-list`, `stock-card`, `stock-hubs`, `stock-valuation`, `stock-adjust-dialog`, `stock-move-dialog`, `stock-reverse-dialog`.
- `dispatch.spec.ts`: `dispatch-list`, `dispatch-picking`, `dispatch-sheet`. `dispatch-gates.spec.ts`: `dispatch-gates-loan`, `dispatch-gates-panels`, `serial-dcr`.
- `returns.spec.ts`: `returns-list`, `returns-sheet-received`, `surplus-list`. `stock-counts.spec.ts`: `count-to-count`, `count-serials`, `count-review`.
- `labels.spec.ts`: `labels-hub-dialog`, `labels-reprint-dialog`. `reservations.spec.ts`: `reservations-extend-dialog`.
- `warranty.spec.ts`: `warranty-list`, `warranty-claim-closed-gm`, and the `identify`, `raise`, `replace`, `rma` and `settle` dialogs.

In `inventory-home`, `returns-list`, `surplus-list` and `warranty-list` the figures or rows are masked, which is why the cut tables of findings 1 and 2 do not show in them.

**Taken: 159 pictures** of the running app with the seeded records, mainly as the Inventory Manager, then the Executive and the Store Manager; three were not opened (Hubs and bins in dark, the empty On the road tab in dark and on a phone). Eight are kept here: [dispatch on a phone](pictures/inventory-dispatch-phone.png), [leftover stock on a phone](pictures/inventory-leftover-phone.png), [a dispatch ready to leave](pictures/inventory-dispatch-ready.png), [mark ready refused](pictures/inventory-mark-ready-refused.png), [the review as an Executive](pictures/inventory-count-review-executive.png), [the count sheet](pictures/inventory-count-sheet.png), [the overview](pictures/inventory-overview.png) and [the cancel dialog](pictures/inventory-cancel-dialog.png).

**Not seen:**
- Loading states, and an error that stops a whole page: neither was provoked; read from the code.
- A list with more than 50 rows, so finding 3 is from the code.
- The camera scanner: the browser here has no camera.
- A dispatch with leftovers suggested, a supplier return, the use-leftovers dialog, the hold dialogs other than Extend, the edit and archive dialogs of hubs and bins, and a posted or cancelled count: read from the code only.
- The purchase orders report with rows: the seed has no order in the period.
- A real printer, a real phone and a screen reader. "Phone" is a 400 px browser window. The keyboard was tried on the return's decision only.
- The live Web Interface Guidelines the `web-design-guidelines` skill fetches: the session may not reach that site, so the checks follow the design system and WCAG 2.2.
