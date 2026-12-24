# Visual audit: sales

Looked at on 22-12-2026 (UTC), on the branch `docs/audit-sales`: the repository's pictures, the running production build on a freshly seeded database, and the code. The brief is [ux-audit.md](../../runs/phase7/ux-audit.md); the yardstick is [08-design-system.md](../../08-design-system.md).

**Contents:** [Summary](#1-summary) · [Screens](#2-the-screens) · [Findings](#3-findings) · [Actions](#4-the-actions) · [Roles](#5-what-each-role-comes-to-do) · [Not seen](#6-what-i-did-not-see)

## 1. Summary
The area's words are plain and its dialogs are sound. Its lists do not help a person find the record that needs them, and its order page does not say what comes next. The worst five, in order:
1. **When a list cannot be read, Orders and Quotes say there are none** (S1): "No orders have a number like this" stands under the error, in place of the rows.
2. **An order held for credit is hard to find and points at the wrong button** (S2, S3): no filter lists held orders, and the main button of a held order is Confirm, which holds it again.
3. **The order page is up to eight parts in one scroll with no next step** (S4, S5): the warehouse reads "Dispatch does not wait for a loan" on an order whose dispatch waits for a payment, and nothing tells them.
4. **Finding things is weak where it matters most** (S6 to S9): Quotes and Price lists have no search, Orders finds no customer, and the two builders offer every priced item in one plain drop-down.
5. **Two catalogue and price screens mislead** (S10, S11): people of one company are told to choose "All companies", which they do not have, and a price list is approved with no word about its unpriced items.

## 2. The screens
Sizes are the limit and the last measured size in `apps/web/js-budget.json`, in kB. "Repository" pictures exist in light, dark and phone for every screen below; "own" are the states I took in all three modes.

| Screen | Kind | Reached from | Limit / size | Repository pictures | States: empty · loading · error | Score | The one change that would raise it most |
|---|---|---|---|---|---|---|---|
| Quotes `/quotes` | List | Menu, Ctrl K | 242 / 240.6 | `quotes-list` | seen (Accounts) · grid seen on Orders, same component · read in code | 5 | Open on the quotes that need a follow-up, with a search by customer |
| Quote builder `/quotes/new` | Form | Customer's lead, Converting, Agent Inbox; no menu entry, rightly | 211 / 209.9 | `quote-builder`, `sizing-suggestion-builder` | no price tier seen · not seen · seen (two) | 5 | A searchable item picker with a running total |
| Quote page | Detail | Quotes, customer, order | 221 / 220.4 | `quote-page`, `quote-send-dialog`, `reservations-converter-lines` | does not apply · not seen · "not found" seen | 6 | One main action beside the total and the expiry date, the rest set apart |
| Orders `/orders` | List | Menu, Ctrl K | 242 / 241.2 | `orders-list` | search empty seen · seen · seen | 4 | "Held for credit" and the later states as filters, and a search by customer |
| Order builder `/orders/new` | Form | Dealer's page only | 210 / 209.2 | `order-builder` | not seen · not seen · not seen | 5 | The dealer's credit position before the order is made |
| Order page | Detail | Orders, customer, quote, project | 231 / 229.8 | `order-page`, `order-loan-paid-out`, `collections-order-reminders`, `reservations-order-holds`, `reservations-extend-dialog`, `finance-order-payments-accounts`, `finance-order-payments-converter` | empty parts seen · not seen · "not found" seen | 4 | One line at the top: what this order waits for, and who acts |
| Dealer credit `/dealer-credit` | List | Menu, Accounts' home | 237 / 236.2 | `dealer-credit` | read in code · not seen · not seen | 5 | Mark the dealers who are over their limit or overdue, and list them first |
| Price lists `/price-master` | List with a chosen list | Menu | 264 / 263.0 | `price-master-executive`, `price-master-read-only` | no kits seen · not seen · not seen | 5 | A search over items |
| Catalogue, Items `/catalogue` | List with a side sheet | Menu | 263 / 261.6 | `catalogue-items`, `catalogue-read-only`, `catalogue-item-stock` | seen · not seen · not seen | 6 | Show the price beside the item |
| Catalogue, Kits `/catalogue/kits` | List with a side sheet | Tab of Catalogue | 248 / 246.7 | `catalogue-kits` | seen · not seen · not seen | 7 | An empty state that says there are no kits yet and offers Add kit |

- **Menu.** The area takes five entries (Quotes, Orders, Dealer credit, Price lists, Catalogue). An Executive and Accounts see all five; a General Manager, Sales Team Lead, Lead Converter, Cold Caller, Store Manager and Project Manager four; an Inventory Manager three; a Field Engineer one (Orders); HR none.
  - Price lists is the Executive's 20th entry, and Catalogue the 21st falls below the fold at 1280 × 800.
  - Price lists and Catalogue show the same items, one with the price and one without. Dealer credit serves two roles and is about orders. Both pairs could share an entry; Quotes and Orders each earn theirs.
- **Weight.** Every page is within 1.4 kB of its limit, so a search or a picker added here needs a lighter page or a higher limit. Price lists carries the largest limit in the file.
- **States with no repository picture.** Each quote state after "Not sent yet", every dialog but Send and Extend, a held order, a draft price list, the price dialog and history, the item and kit forms, the dealer credit dialogs, and every error state.

Repository pictures opened, each in `desktop-light`, `desktop-dark` and `phone`: every name in the table, and `converting-quote`.

Own pictures kept, all from seeded records:
[order-held](pictures/sales-order-held.png) · [order-confirmed](pictures/sales-order-confirmed.png) · [orders-read-failed-phone](pictures/sales-orders-read-failed-phone.png) · [orders-search-by-name](pictures/sales-orders-search-by-name.png) · [dealer-over-limit](pictures/sales-dealer-over-limit.png) · [catalogue-one-company](pictures/sales-catalogue-one-company.png) · [price-draft](pictures/sales-price-draft.png) · [order-builder-worked-out](pictures/sales-order-builder-worked-out.png)

## 3. Findings
Files are under `apps/web/src/components/` unless a longer path is given. "Own look" is something I did in the running app and kept no picture of.

### High
| No. | Screen | Shown by | What a person struggles with |
|---|---|---|---|
| S1 | Orders, Quotes | [orders-read-failed-phone](pictures/sales-orders-read-failed-phone.png); `orders/orders-screen.tsx:81`, `quotes/quotes-screen.tsx:40` | When the list cannot be read, the rows are cleared and the "no orders" sentence stands under the error, so a person may believe the order does not exist. Seen on Orders; Quotes has the same code. |
| S2 | Orders | `apps/web/src/screens/orders.ts:29`; `home/sections.tsx:394` | The Show filter offers only "Not confirmed yet", "Confirmed" and "Cancelled", so nobody can list the orders held for credit, partly delivered, delivered, invoiced or closed; the held count on Accounts' home does not open them either. |
| S3 | Order page, held | [order-held](pictures/sales-order-held.png); `orders/order-screen.tsx:167` | "Confirm the order" stays the coloured main button on a held order, beside a plain "Release the hold", so a person presses the button that holds it again. |
| S4 | Order page, Inventory Manager | Own look as that role; `apps/web/src/app/(bos)/orders/[entityId]/[orderId]/page.tsx:164`; `dispatch/dispatch-gates.tsx:17` | The warehouse sees "Dispatch does not wait for a loan" and no Payments part, and the dispatch's own checks cover only the loan and the panels' certificates, so they can pick the goods and learn only at Send off that a payment is due. |
| S10 | Catalogue | [catalogue-one-company](pictures/sales-catalogue-one-company.png); `catalogue.groupNote` in `apps/web/messages/en.json` | An Inventory Manager or General Manager of one company is told to "choose All companies at the top of the screen", but has no such choice there, so the note sends them to something that is not on their screen. |
| S11 | Price lists, draft | [price-draft](pictures/sales-price-draft.png); `pricing/list-dialogs.tsx` | Approve asks for no check of a list whose items are "Not priced" and gives no count of them; those items cannot then be quoted from it. |

### Medium
| No. | Screen | Shown by | What a person struggles with |
|---|---|---|---|
| S5 | Order page | [order-confirmed](pictures/sales-order-confirmed.png); `collections-order-reminders` (phone) | Lines, stock held, dispatch, returns, loan, payments, proformas and reminders follow one another with no way to jump, so Accounts scrolls past about 1,000 px to reach Payments, more on a phone. |
| S6 | Price lists | `price-master-read-only`; `pricing/price-master-screen.tsx:460` | There is no search and no category filter, so a caller asked for one price on the phone must scroll or sort the whole list. |
| S7 | Quotes | `quotes-list`; `quotes/quotes-screen.tsx:120` | There is no search on the page at all; only Ctrl K finds a quote, by its number. |
| S8 | Orders | [orders-search-by-name](pictures/sales-orders-search-by-name.png); `orders.searchHelper` | Typing a customer's name answers "No orders have a number like this", though the customer is a column of the list. |
| S9 | Both builders | `quote-builder`; `quotes/quote-builder.tsx:283`, `orders/order-builder.tsx:108` | Every priced item is an option of one plain drop-down with no search, although the kit form next door has a picker that searches by name or code (`catalogue/item-picker.tsx`). |
| S12 | Order page | [order-confirmed](pictures/sales-order-confirmed.png); `orders/order-screen.tsx:157` | Once the order is confirmed, "Cancel the order" moves to the exact place where "Confirm the order" was, under the pointer, so a second click opens the cancel dialog. |
| S13 | Order page, confirmed | [order-confirmed](pictures/sales-order-confirmed.png) | The header of a confirmed order offers "All orders" and "Cancel the order" and no next step; "Dispatch waits for a payment" is a small label far down the page. |
| S14 | Order builder | [order-builder-worked-out](pictures/sales-order-builder-worked-out.png) | Nothing says the dealer is over their credit limit or that the item is out of stock until the order is made and refused; the quote builder does show stock. |
| S15 | Order builder | `order-builder`; `orders/order-builder.tsx:115` | It offers items only, so a dealer who wants a kit cannot be served from here; the quote builder offers both. |
| S16 | Both builders | Own look, keyboard; `quotes/quote-builder.tsx:310` | Removing a line drops the keyboard focus to the top of the page, and adding one leaves it on the button and not in the new line (WCAG 2.4.3). |
| S17 | Both builders | Own look, keyboard; `quotes/quote-builder.tsx:386` | "Work out the quote" shows the result below the button with no announcement and no move of focus or scroll; on a phone the result and "Make the quote" are off the screen (WCAG 4.1.3). |
| S18 | Both builders | `quotes/quote-builder.tsx:123` | Any change makes the worked-out amounts vanish without a word, so a person comparing two quantities loses the first total. |
| S19 | Both builders | `quote-builder`; `quotes/quote-builder.tsx:355` | Before the preview there is no main button: "Add another item" and "Work out the quote" look the same, and the coloured button then appears at the bottom left, away from the total at the right. |
| S20 | Quote builder | Own look; `quotes/quote-builder.tsx:377` | A line with no item gives one red sentence under the buttons and no mark on the field that is missing. |
| S21 | Quote builder | Own look; `quotes/quote-builder.tsx:237` | With no price tier the page is a grey sentence and nothing else; an Executive, who may set the tier, gets no link to it. |
| S22 | Both builders | Own look, leaving with a line filled in | Back leaves at once and the typed lines are lost with no question. |
| S23 | Quote page | `quote-page`; `quotes/quote-screen.tsx:126` | "All quotes", "Withdraw" and "Re-quote" look identical in one row, and on a phone the main button drops to a second row beneath them. |
| S24 | Quote page | `quote-page`; `quotes/quote-screen.tsx:269` | The sentences that explain Send and Re-quote sit under "Quote document", away from the buttons they explain. |
| S25 | Quote page | `quotes/quote-screen.tsx:145` | Re-quote acts at once and replaces the quote, with no question, while Withdraw asks for a reason. |
| S26 | Quote page, Record acceptance | Own look; `quotes/accept-dialog.tsx` | After the upload the dialog says "The signed copy is ready." but not which file, so a wrong photo is not noticed before the order is made. |
| S27 | Quote page, order page | `quote-page`, `order-page` (phone) | The total, the figure asked for most, is the last thing on the page, after six or more stacked details and eight rows per item on a phone. |
| S28 | Dealer credit | [dealer-over-limit](pictures/sales-dealer-over-limit.png); `orders/dealer-credit-screen.tsx:97` | A dealer who owes ₹12,500 on a ₹10,000 limit, with an invoice 52 days old on 30 credit days, looks like every other row; there is no "over limit" mark, no amount left and no such filter. |
| S29 | Dealer credit | `dealer-credit`; `orders/dealer-credit-screen.tsx:157` | Entering what a dealer owes, the page's main work, hides behind an unlabelled "…"; on a phone that button stands alone in the middle under the card. |
| S30 | Dealer credit | `orders/dealer-credit-screen.tsx:219` | There is no search by dealer. |
| S31 | Dealer credit | Own look as Executive; `orders/dealer-credit-screen.tsx:199` | The page has its own Company field while the top bar still says "All companies", so two controls name the company and disagree. |
| S32 | Quotes, Orders, Dealer credit | `orders-list`, [dealer-over-limit](pictures/sales-dealer-over-limit.png); `quotes/quotes-screen.tsx:96` | Amounts are aligned left, against the design system's rule, so they cannot be compared down the column; in Dealer credit one amount column is also ragged. |
| S33 | Quotes, Orders | `quotes-list`, [order-held](pictures/sales-order-held.png) | "Make a new quote from a lead on the customer's page" is a sentence with no link, and "New dealer order" exists only on the dealer's page, so neither list offers its own next step. |
| S34 | Quotes, Orders, Dealer credit | `quotes-list`; `packages/ui/src/data-grid.tsx` | They have no sorting, column choice or saved views, while Price lists and Catalogue have all three; Quotes also has no column for whose quote it is, which a team lead needs. |
| S35 | Price lists | Own look; `pricing/price-master-screen.tsx:646` | "Set the price of …" does not name the price list, so on a live list a price meant for another list goes into use at once. |
| S36 | Price lists | `price-master-executive`; `pricing/price-master-screen.tsx:365` | Prices are set one row and one dialog at a time; a yearly revision of some fifty items is some fifty dialogs, with no view of the unpriced ones. |
| S37 | Price lists | `price-master-executive` (phone); `pricing/price-master-screen.tsx:473` | On a phone the chosen list's name is cut before its version and state, and 50 items make a page about 12,000 px long. |
| S38 | Price lists | [price-draft](pictures/sales-price-draft.png); `pricing/price-master-screen.tsx:510` | Items and Kits are filled buttons here and underlined tabs in Catalogue; the filled "Items" competes with "Approve", and "Withdraw list" in solid red outweighs both. |
| S39 | Catalogue sheets | `catalogue-item-stock`; `catalogue/item-sheet.tsx:138`, `catalogue/kit-sheet.tsx:114` | "Stop selling" is solid red beside a plain "Edit", so the rare, serious action is the loudest thing on the sheet. |
| S40 | Catalogue | `catalogue-items`; `catalogue/items-screen.tsx:142` | An item shows neither its price nor its stock, so a caller opens three screens to answer "what does it cost and do we have it?". |
| S41 | Catalogue, item form | Own look; `catalogue/item-form.tsx` | The form is one long dialog, 1,894 px of content in an 826 px window on a phone, with Save at the very end. |
| S42 | Order page | `order-page` | Before confirmation it already shows Loan, Payments, Proformas and Payment reminders, all empty. |

### Low
| No. | Screen | Shown by | What a person struggles with |
|---|---|---|---|
| S43 | Order page | `inventory/reservations-panel.tsx:200` | "Stock held for orders" is an 18 px heading where its neighbours are 16 px, and some parts are in boxes and others are not. |
| S44 | Order page | Own look; `projects/start-project.tsx:63` | "Start project" is a full button inside the line of the status and the customer's name, away from the other actions. |
| S45 | Order page | Own look | The cancel dialog's two buttons read "Cancel" and "Cancel the order". |
| S46 | Order page | [order-confirmed](pictures/sales-order-confirmed.png) | The order says "Delivered" where its lines say "dispatched". |
| S47 | Quote and order lines | `quotes/quote-tables.tsx:139` | The lines table is made by hand with 14 px column heads where every grid has 12 px. |
| S48 | Quote and order totals | `quote-page`; `quotes/quote-tables.tsx:223` | The rule above Total is broken in the middle. |
| S49 | Orders | `orders-list` | Search, a routine step, is the page's only coloured button, and it needs a press where Catalogue searches as one types. |
| S50 | Quotes, Orders | `quotes-list` | At 1280 px dates and numbers break over two lines, so each row is two lines high. |
| S51 | Quotes, Orders | Measured, phone | The link that opens a record is 19 px high on a phone, against the design system's 44 px, and the rest of the card does not respond. |
| S52 | Catalogue | `catalogue-items` | Long item names spill over the row lines, and every row carries a green "Sold" that tells nothing. |
| S53 | Catalogue, Kits | `catalogue-kits`; `catalogue.kitsEmpty` | With no kits at all it says "No kits match", as if a search had been made. |
| S54 | Catalogue, item form | `catalogue.itemForm.serialPatternHelper` | The help for the shape of serial numbers is a paragraph of symbols such as `[0-9]` and `{2,4}`. |
| S55 | Price lists | `price-master-executive` | Kits have no Views or Columns while Items on the same page have both; an item never priced says "Not set" under "Last changed". |
| S56 | Builders, Quote page | `quote-builder`, own look | "Price list" is the label where the sentence below says "price tier"; and the subsidy scheme, which belongs to the whole quote, sits under "Items". |
| S57 | Dealer credit, Price lists | Own look | The green confirmation covers the row menu or the row buttons at the bottom right for a few seconds. |
| S58 | All, dark | Own look | An empty checkbox in the dark theme is filled grey and looks switched off. |
| S59 | Detail and builder pages | `screens/screen.tsx` | While they load they show the outline of a list, which is not the page that arrives. |

What holds up: no hard-coded colour in the area's components; the form dialogs I opened put focus in their first field; the credit hold, the missing tax split and the WhatsApp refusals each say in plain words what to do; every list becomes cards on a phone and none scrolled sideways; nothing needs dragging except dropping a file, which has a button.

## 4. The actions
Roles: **E** Executive, **GM** General Manager, **TL** Sales Team Lead, **LC** Lead Converter, **CC** Cold Caller, **SM** Store Manager, **IM** Inventory Manager, **PM** Project Manager, **A** Accounts, **FE** Field Engineer. The roles come from `packages/db/seeds/role-permissions.ts` and the `can…` flags of the queries; what a person sees also depends on the record's state and on whether it is theirs.

| Action | Where it sits today | Look | Roles |
|---|---|---|---|
| Make a quote | A lead's row on the customer's page; the quote panel of Converting | Ghost, small | E, GM, TL, LC, SM |
| Show (status) | Under the title of Quotes and of Orders | Field | Everyone who sees the list |
| Load more | Under each list | Secondary | Everyone who sees the list |
| Add another item, Work out the quote | Under the lines of the builder | Secondary, both | E, GM, TL, LC, SM |
| Remove (a line) | At the end of the line | Ghost | The same |
| Make the quote; Approve these lines | Bottom left, once worked out | Primary | The same |
| Back to the Agent Inbox, Start a new quote | In the note above the builder, when the lead was sized again | Secondary | The same |
| Back to the customer, Back to the dealer | Top right of each builder | Secondary | The same |
| All quotes | Top right of the quote page, first | Secondary | Everyone who sees quotes |
| Withdraw | Top right, second; confirmed in a dialog | Secondary, then danger | E, GM, TL, LC, SM |
| Re-quote | Top right, third; acts at once | Secondary, primary once expired | E, GM, TL, LC, SM |
| Send the quote; Send on WhatsApp, Record as sent | Top right, last; then a dialog | Primary | E, GM, TL, LC, SM |
| Record acceptance | Top right, last, once sent; then a dialog | Primary | E, GM, TL, LC, SM |
| Open the document | In "Quote document" | Secondary | Everyone who sees quotes |
| Search, Show all | Beside the search field of Orders | Primary, secondary | Everyone who sees orders |
| New dealer order | "Orders" on the dealer's page only | Secondary, small | E, GM, TL, LC, SM |
| Work out the order, Make the order | As in the quote builder | Secondary, then primary | E, GM, TL, LC, SM |
| All orders | Top right of the order page, first | Secondary | Everyone who sees orders |
| Cancel the order | Top right, second; then a dialog | Secondary, then danger | E, GM |
| Release the hold | Top right, third, when held; then a dialog | Secondary, then primary | E |
| Confirm the order | Top right, last | Primary | E, GM, TL, LC, SM |
| Start project | In the line under the title | Secondary | E, GM, PM |
| Extend (a hold) | Each row of "Stock held for orders" | Secondary, small | E, GM, IM |
| Move, Release (a hold) | The same rows | Secondary, small | E, IM |
| Deliver from here, Customer collects (each makes a dispatch) | Under "Dispatch", one pair for each hub with held stock | Primary, secondary | E, GM, IM, PM |
| Record a return | Under "Returns", one for each delivered dispatch | Secondary, small | E, IM |
| Record a loan | Top right of "Loan" | Secondary, small | E, GM, PM; a seller for their own customer |
| Record sanction, payout or turn-down | Bottom of "Loan" | Primary, primary, secondary | The same |
| Stop waiting for the loan | In "Loan", after a turn-down | Secondary, small | E, GM, PM |
| Issue proforma | Top right of "Payments" | Primary, small | E, A |
| Plan the payments | The same, when planning failed | Secondary, small | E, A |
| Waive | Each open payment's row | Secondary, small | E |
| Open or cancel a proforma | Each proforma's row | Secondary, small | Those who see Payments (E, GM, TL, LC, A); cancel: E, A |
| Company | Top of Dealer credit, with several companies | Field | E, A |
| Enter limit and days, Enter outstanding, Earlier entries | "…" at the end of each dealer's row | Menu | E, A |
| Open (dealer credit) | Accounts' home | Secondary | A |
| Price list (choose) | Top of Price lists | Field | All but FE and HR |
| New price list | Right of that field | Secondary | E |
| Approve, Withdraw list | Beside it, on a draft; Withdraw also on a scheduled list | Primary, danger | E |
| Items, Kits | Above the grid: buttons on Price lists, tabs on Catalogue | Primary or secondary; tabs | All but FE and HR |
| Views, Columns | Right, above the grid (not on the kits of Price lists) | Secondary | All but FE and HR |
| History | Each row of Price lists | Ghost, small | All but FE and HR |
| Set price | Each row of Price lists | Secondary, small | E |
| Search, Category, Show items no longer sold | Above the catalogue's grid | Fields | All but FE and HR |
| Import items | The same row, right | Secondary | E, GM, acting for every company |
| Add item, Add kit | The same row, right | Primary | E, GM, IM, acting for every company |
| Open an item or kit | Its name | Link | All but FE and HR |
| Edit, Edit curve | Top of the side sheet | Secondary, small | E, GM, IM, acting for every company |
| Stop selling | Beside Edit; then a dialog | Danger | The same |

The main action has four different places: top right of the page (quote, order), the row of filters (Catalogue, Price lists), the bottom left (builders) and each part's own corner (order page). The way back stands in the same row and the same look as the actions on every detail page.

## 5. What each role comes to do
The order of each list is a guess from the role's work; the evidence for each task is in brackets. No usage figures exist, since nothing is deployed.

| Role | Tasks, most frequent first |
|---|---|
| Lead Converter | Make a quote from a sized lead (SAL-03, SAL-04; `sales.quote.create`) · send it (SAL-05; `sales.quote.send`) · record the signed copy and confirm the order (SAL-05, SAL-06; [the acceptance script](../../13-client-packs/uat/lead-converter.md), steps 5 to 8) · re-quote an expired one (steps 9 and 10) · see why an order is held (SAL-07) · look up a price |
| Store Manager | The same for a walk-in customer, at the counter ([script](../../13-client-packs/uat/store-manager.md), steps 5 to 7) · look up a price and whether it is in stock (`pricing.read`, `inventory.stock.read`) |
| Cold Caller | Look up a price or an item during a call (`pricing.read`; a guess: the role makes no quotes, by its [script](../../13-client-packs/uat/cold-caller.md), step 9) · see how an own lead's quote or order stands |
| Sales Team Lead | See the team's quotes about to expire and orders held (`crm.lead.read` at team scope; a guess that this comes first) · make or send a quote for a caller |
| General Manager | See orders that wait: held, unpaid, undelivered (a guess from the PRD's persona, "Operations, SLAs, escalations") · cancel an order (SAL-06; `sales.order.cancel`) · keep the catalogue (`catalogue.write`), only when acting for every company |
| Executive | Release an order held for credit (SAL-07; `sales.credit.release`, no other role; [script](../../13-client-packs/uat/executive.md), steps 7 and 8) · set prices and approve a list (SAL-01; `pricing.write`, no other role) · waive a payment · keep the catalogue |
| Accounts | Enter what dealers owe, their limits and days (SAL-07; `sales.credit.write`; [script](../../13-client-packs/uat/accounts.md), steps 2 to 7) · issue a proforma and follow an order's payments (`finance.proforma.write`) · see which orders are held |
| Inventory Manager | Open an order to hold, move or dispatch its stock (`inventory.dispatch.write`, `inventory.stock.adjust`) · keep items, kits and pump curves (INV-01, INV-03; `catalogue.write`), only when acting for every company |
| Project Manager | Open an order to start its project or dispatch its stock (`projects.write`, `inventory.dispatch.write`) · check what was sold |
| Field Engineer | See the order of a job (`crm.account.read` at own scope; a guess, and the seeded engineer's list is empty) |
| HR Admin | Nothing in this area |

## 6. What I did not see
- **The current web interface guidelines.** The skill `web-design-guidelines` fetches them from a site this work may not reach, so its rules were applied from knowledge and from the design system.
- **States not reached:** a withdrawn or replaced quote; a quote sent on WhatsApp from a ready chat; the late quote document; an order partly delivered, invoiced or closed on its own page; the dispatch and return buttons on the order page (`dispatch/make-dispatch.tsx`, `returns/order-returns.tsx`); a scheduled price list; a price history with entries; Dealer credit filled from Tally; a pump curve with points. Their words and code were read.
- **Loading:** only the Orders grid was caught loading. The page outlines of S59 were read in code.
- **Errors:** the failed read was forced on Orders only. Price lists, Catalogue and Dealer credit were not forced to fail.
- **The new, approve and withdraw dialogs of a draft price list** were taken for the draft in light only; the new-list dialog in all three modes.
- **Roles:** each role's screens were opened in light on a desktop. The seeded caller, team lead, store manager and field engineer have no quotes or orders of their own, so their lists were empty.
- **A real screen reader, a real phone and Lighthouse** were not used; the keyboard was driven by script on the order builder and on Price lists only. For the quote builder, S16 and S17 rest on its matching code.
- **Real volumes.** The seed has 45 items, 15 dealers and at most three kits, so the cost of the missing searches is judged, not measured.
- **Next door:** the phone's top bar draws the search icon over the company switcher's arrow on every screen here (area `shell`); the quote panel of Converting belongs to `leads`, and the dispatch, loan and payment dialogs opened from the order page to `inventory` and `finance-hr`.
