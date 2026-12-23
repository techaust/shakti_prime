# The visual audit: procurement and imports

Area `procurement` of [the visual audit's brief](../../runs/phase7/ux-audit.md): vendors, quote comparison, purchase orders (list, new, edit, page, receive), goods received, and imports. Looked at on 23-12-2026 (IST), at commit `3b3732ac5`, on a freshly seeded local database and a production build. It records problems and builds nothing.

**Contents:** [1 Summary](#1-summary) · [2 Screens](#2-screens) · [3 Findings](#3-findings) · [4 Actions](#4-actions) · [5 What each role comes to do](#5-what-each-role-comes-to-do) · [6 Not seen](#6-not-seen)

In this file, `code:` paths start at `apps/web/src/`. "Baseline" means a picture in `apps/web/e2e/__screenshots__/`; "own" means a picture I took ([list](#pictures-opened)).

## 1. Summary
The five worst problems, in order:
1. **Importing vendors misinforms from start to end.** It asks for "The PIN code, post office and district", says "PIN codes added", makes second copies of vendors that have no GSTIN, and counts those new vendors as "Added to records already in the list" (P1, P30, P45).
2. **Receiving goods starts with the full quantity already filled in,** so one press puts uncounted goods into stock (P2).
3. **A new purchase order can go wrong without a word:** the hub is chosen already (the first by name), an Executive on "All companies" writes for the first company, and changing the vendor or pressing Back drops every line (P3 to P5).
4. **Procurement opens on Vendors, and the order list opens on Draft.** Nobody sees what waits for approval, is late or is due in; there is no search, filter or amount (P6, P7).
5. **Actions have no fixed place.** The main button is at the top right, under the intro, beside the search or at the foot of a form; the receipts' Status column holds buttons instead of the status; Approve shows to the one person who may not use it (P8 to P11).

## 2. Screens
Weight is the first-load limit and the last measured size in kB from `apps/web/js-budget.json`. Pictures: L light, D dark, P phone. "Own" pictures were taken for this audit and are not baselines.

| Screen | Kind of page; does it follow its kind? | How a person reaches it | Weight | Pictures | States | Score | The one change that would raise it most |
|---|---|---|---|---|---|---|---|
| Vendors, `/procurement` and `/procurement/vendors` | List. Its action is in the body, the other lists' in the header | Menu "Procurement"; third tab | 237 / 236.3 | Baseline L D P | Empty search seen; empty list, loading and error not seen | 6 | Put Add vendor in the header, and show who to call in the row |
| A vendor (side sheet, with its dialogs) | Detail in a sheet about 380 px wide, with forms opening over it | A vendor's name in the list only; it has no address | in Vendors | Baseline L D P without rates; own L D P with rates, own L P of Add a vendor and Record a quote. No baseline of any of these | Loading and error not seen | 5 | A page of its own, which orders and quotes can link to |
| Compare quotes, `/procurement/compare` | Comparison table built by hand; no other list looks like it | Fourth tab, for holders of rates | 209 / 207.9 | Baseline L D P | Empty, loading and error not seen | 5 | A way to act on the lowest rate: order it, or record a newer quote |
| Purchase orders, `/procurement/orders` | List. No search, filter, sort or columns, which Imports has | First tab | 241 / 239.8 | Baseline L D P (one company); own L P with four companies | Empty seen; loading and error not seen | 5 | Open on what needs the person: to approve, to send, late, due in |
| New purchase order, `/procurement/orders/new` | Form, wider than the 720 px rule | Header button of the list | 203 / 201.9 | **No baseline**; own L D P | Error seen; loading not seen | 4 | A checked form: hub chosen by the person, the quoted rate shown, errors at the field, a running total |
| Change purchase order, `/procurement/orders/[id]/edit` | The same form | Change draft on the order | 203 / 202.2 | **No baseline**; own L D P | Loading and error not seen | 5 | As above |
| A purchase order, `/procurement/orders/[id]` | Detail, at full width instead of 1200 px | The list, a notice, a receipt, the inventory reports | 242 / 241.1 | Baseline L D P (approved, with and without rates, email dialog); own L P as a draft | Refused approval and not found seen; loading not seen | 6 | One header: number, status, total and the next step together |
| Receive goods, `/procurement/orders/[id]/receive` | Form, wider than the 720 px rule | Receive goods on the order | 225 / 224.3 | **No baseline**; own L D P | Error and wrong serial seen; loading not seen | 5 | Start from an empty count, and show what is short before saving |
| Goods received, `/procurement/receipts` | List whose rows open nothing | Second tab | 240 / 239.4 | **No baseline**; own L D P | Loaded seen; empty list, loading and error not seen | 4 | A receipt that opens, with its items and serials, and a real Status column |
| Imports, `/imports` | List on the shared grid, with views and columns | Menu "Imports" | 250 / 249.1 | Baseline L D P | Empty, loading and error not seen | 6 | Say what each file holds and what to do next |
| New import, `/imports/new` | Form at 720 px; follows its kind | Header button, the search palette, the catalogue | 214 / 212.7 | Baseline L D P; own L P | Before a company is chosen seen; file refusals not seen | 6 | Words that name all seven kinds, with a ready-made file for each |
| An import, `/imports/[entityId]/[jobId]` | Steps on one page; the matching step is very long | The list, or after an upload | 253 / 251.8 | Baseline L D P of the matching step, left-out identity numbers and row counts; own L P of matching a vendors file, L D P of check and done. No baseline of check, adding, stopped or undone | Matching, check and done seen; adding, stopped, undone and cleared not seen | 4 | The right words for each kind, then a short matching table |

**Tokens and components.** I found no hard-coded colour in the area. The one-off parts are the section tabs (`code:components/procurement/procurement-tabs.tsx:36`) and the same tab drawn again for the states (`code:components/procurement/orders-screen.tsx:151`), the comparison table, `max-w-4xl` on two forms in place of the form width, and a bare checkbox (P22).

**Weight.** Every page is within 0.7 to 1.8 kB of its limit, so any addition has to take something out first.

**Menu.** Procurement needs one entry. Imports does not earn a daily place in the working menu: the blueprint (§11.1) puts it under Admin, and most people never add a file. I counted the links in the seeded roles' side menu: Executive 74 (Procurement is 22nd, Imports 49th), General Manager 48 (21st, 44th), Accounts 38 (12th), Project Manager 32 (11th), Store Manager 28 (15th), Inventory Manager 23 (9th). At 1280 × 800 an Executive or a General Manager must scroll the menu to reach Procurement.

## 3. Findings

### High
| No. | Where | What a person would struggle with |
|---|---|---|
| P1 | Walked with a vendors file in L, D and P; `apps/web/messages/en.json:4721`, `:4798`, `:4815`, `:4816`, `:4825`; `code:components/imports/map-step.tsx:128`, `code:components/imports/job-panels.tsx:165`, `:322` | An Executive adding vendors or opening stock is told to match a PIN code and a post office, presses "Add 2 offices" and reads "PIN codes added", so they cannot tell whether the right thing happened; the undo question also speaks of post offices. The words have no case for `vendors` or `opening_stock` and fall to the PIN code list's. Walked for vendors; read in the code for opening stock and the undo. |
| P2 | [receive, phone](pictures/procurement-receive-error-phone.png); `code:components/procurement/receive-screen.tsx:46` | "Received now" already holds everything still to come, so a person who saves without counting records goods that never arrived; only items with serials are stopped, and nothing sums up the receipt before it is saved. |
| P3 | [new order as an Executive](pictures/procurement-new-order-executive-light.png); `code:components/procurement/order-form.tsx:178` | "Deliver to" is set to the first hub by name, so an order can go to the wrong godown because nobody was asked. |
| P4 | `code:components/procurement/order-form.tsx:164`, `:304`; tried in the browser | Choosing another vendor removes every line with no question or way back, and Back leaves a part-filled order without asking. |
| P30 | Own done step in L D P, then the vendors table; `packages/domain/src/queries/imports/import-queries.ts:66` | Each file made two new vendors, yet the count said "Added as new records 0" and "Added to records already in the list 2", so the person checking a file against its counts is told the opposite of what happened. Only leads, customers and PIN codes count as new; by the code, items, opening stock and installed base are miscounted the same way. |
| P45 | The same files; `packages/domain/src/imports/vendors.ts:181` | A vendor in the file with no GSTIN is added again even when one of the same name is on the list, and the check step says nothing, so the vendor list fills with twins and orders and quotes split between them. The Add a vendor form gives no such warning either that I could find in its code. |

### Medium
| No. | Where | What a person would struggle with |
|---|---|---|
| P5 | [orders as an Executive](pictures/procurement-orders-executive-light.png), [new order as an Executive](pictures/procurement-new-order-executive-light.png); `code:app/(bos)/procurement/orders/page.tsx:42`, `code:app/(bos)/procurement/orders/new/page.tsx:29` | The top bar says "All companies" while the list and the new order are for one company, named on the form only in the grey intro, and the form has no way to change it. |
| P6 | [where the menu lands](pictures/procurement-landing-light.png); `code:app/(bos)/procurement/page.tsx:11` | "Procurement" in the menu opens the third tab, so the person who raises and receives orders must press again every time. The code comment says why (the page weight), which the person never sees. |
| P7 | Baseline `purchase-orders-list`; `code:app/(bos)/procurement/orders/page.tsx:44`; `docs/03-roadmap-appendix/phase3.md:289` | The list always opens on Draft, has no search, vendor or hub filter, sort or total, and no "late" or "waiting for approval" view, so a late order is found only by opening each status; the inventory home has to link to a report instead. |
| P8 | Own order lists, `purchase-order-sheet` and `imports-list` baselines; `code:components/shell/page.tsx:39` | The same main button moves: New import is at the top right, New purchase order drops under its long intro on the left at 1280 px, Add vendor sits beside the search, and an order's actions sit in a second row while "All purchase orders" takes the main place. |
| P9 | [receipts](pictures/procurement-receipts-light.png), [receipts on a phone](pictures/procurement-receipts-phone.png); `code:components/procurement/receipts-screen.tsx:116` | For the people who receive goods, the Status column shows "Reverse" and "Return to supplier" in place of "In stock", so the state cannot be read and an action that takes goods out of stock is the loudest thing in every row. |
| P10 | `code:components/procurement/receipts-screen.tsx:80` | A receipt number opens nothing, so nobody can look up from the list which items, serials or bins a delivery brought in. |
| P11 | Own draft order in L P; journey `apps/web/e2e/purchase-orders.spec.ts:67`; `code:components/procurement/order-actions.tsx:120`, `code:app/(bos)/procurement/orders/[id]/page.tsx:57` | The person who drafted an order is offered Approve as the main button, and only after pressing it learns that someone else must; the page does not say who, or offer to tell them. An order above the limit has the same shape (read in the code). |
| P12 | `apps/web/messages/en.json:8975`; `code:components/procurement/order-actions.tsx:117` | The reorder card says "send it for approval", but no such action exists, so the person looks for a button that is not there. |
| P13 | `code:components/procurement/order-actions.tsx:121`, `:141` | Approve and Mark sent act at one press, with no total or vendor repeated and no Undo, so a slip on a phone commits the company to an order. |
| P14 | [error on a new order](pictures/procurement-new-order-error-light.png); `code:components/procurement/order-form.tsx:104`, `:294`; `code:components/procurement/receive-screen.tsx:79`, `:203` | "Each rate is a number…" appears at the foot and marks no field, so on a long order the person hunts for the wrong line; the sentence also stays after the value is corrected, until the next save. |
| P15 | `code:components/procurement/order-form.tsx:248`, `:268` | "Use the vendor's quote" does not show the quoted rate, the unit is missing beside Quantity, and there is no line amount or total, so the order is priced only after it is saved. |
| P16 | `code:components/procurement/order-form.tsx:204`; `code:components/procurement/vendors-screen.tsx:151` | When a vendor has no items the form says to add them "on the vendor's page", with no link; a vendor has no address, so vendor names on orders and quotes cannot be links either. |
| P17 | Baseline `procurement-compare`; `code:components/procurement/compare-screen.tsx:94` | The comparison ends in a badge: the person who finds the lowest rate must start an order by hand and choose the vendor and the item again. |
| P18 | [vendor sheet](pictures/procurement-vendor-sheet-light.png); `code:components/procurement/vendor-sheet.tsx:167` | Archive, a rare action, is the only filled button and is red, while Record quote, the frequent one, is plain and below the fold; "Remove" takes an item off at one press with no question or Undo (`:286`). |
| P19 | Own and baseline order pages on a phone; `code:components/procurement/order-sheet.tsx:72` | On a phone the lines stay a table that scrolls sideways, with Rate and Amount out of view, though the design system asks for cards. |
| P20 | [orders as an Executive](pictures/procurement-orders-executive-light.png); own order list on a phone with four companies; `code:components/procurement/orders-screen.tsx:102`, `:151` | The Executive meets a button, section tabs, company buttons and seven state tabs before the first order; on a phone these take about 590 px of an 860 px screen, and the chosen company looks like a main button. |
| P21 | `code:components/procurement/orders-screen.tsx:102`, `code:components/procurement/compare-screen.tsx:95` | The company is chosen in three ways: the top bar, a row of buttons, and a list box. |
| P22 | Measured at 400 px; `code:components/procurement/order-form.tsx:268` | The checkbox is 13 px and its label 20 px high, under the 24 px of WCAG 2.2 (2.5.8, unless its spacing excuses it) and the design system's 44 px on a phone. |
| P23 | Tried in the browser; `code:components/procurement/order-form.tsx:283` | After Remove, the keyboard's place is lost to the top of the page, so a keyboard user starts again. |
| P24 | Tried in the browser; `code:components/procurement/order-form.tsx:307`, `code:components/procurement/receive-screen.tsx:216` | Back follows the browser's history: with the form opened straight from a link it left the BOS for a blank page, and on the receive screen the scanned serials go without a question (the loss is read in the code). |
| P25 | Baselines `imports-list`, `imports-new-items`; `apps/web/messages/en.json:4639`, `:4681`, `:4642` | Every page speaks of "leads or customers" though seven kinds of file are taken, and the list has no column for the kind. |
| P26 | Baseline `imports-job`, own vendors file; `code:components/imports/map-step.tsx:150` | Matching is one full-width box per field (about 2,000 px long, 2,600 px on a phone), required fields are not marked, and columns of the file that match nothing are never listed, so data is left behind unnoticed. |
| P27 | Own check step in L D P; `code:components/imports/reconciliation.tsx:28` | Rows that need correcting can be neither corrected here nor downloaded: "Download as CSV" gives counts only, so the person copies row numbers by hand. |
| P28 | Own check step in L D P; `apps/web/messages/en.json`, `imports.reconcile` | "What happened to each row" shows before anything has been added, with a zero beside "Added as new records", and pushes the rows that need correcting below the fold. For a missing vendor name it says "choose a value for every row", which that step does not offer. |
| P29 | Own done step, baseline `imports-row-counts`; `code:components/imports/job-panels.tsx:343`, `:308` | "Undo this import" is the only filled button after a vendors file, and there is no way on to the vendors it added; opening stock, installed base and PIN codes have none either. |
| P31 | Own New import as a General Manager and an Executive; `code:app/(bos)/imports/new/page.tsx:58`; `packages/db/seeds/role-permissions.ts:377` | The Inventory Manager, who keeps vendors and stock, cannot open Imports, and the General Manager, who can, is offered only leads and customers; so every vendor or stock file waits for an Executive. This is how the permissions are set, for the owner to weigh. |
| P32 | `code:components/imports/job-panels.tsx`, `code:components/imports/map-step.tsx` | An import left half done has no way to be thrown away, so it stays in the list as "Columns to match". |

### Low
| No. | Where | What a person would struggle with |
|---|---|---|
| P33 | Own empty order list; `apps/web/messages/en.json:8973` | "No purchase orders are Draft for this company." reads oddly and offers no next step; vendors and receipts also lack the one action the design system asks for. |
| P34 | [where the menu lands](pictures/procurement-landing-light.png) | The page called "Procurement" is the Vendors tab, while the other three tabs carry their own names. |
| P35 | Own and baseline pages on a phone; `code:components/procurement/procurement-tabs.tsx:36` | The four tabs break onto two lines each, and the states onto three rows. |
| P36 | `code:app/(bos)/procurement/orders/[id]/page.tsx:78`, orders/new, edit and receive | The tabs vanish on an order and its forms, with no trail back to the section; the browser tab says "Purchase order" without its number. |
| P37 | Baseline `purchase-order-sheet-no-rates`; own order page as a Store Manager | With no action allowed, an empty row leaves a gap above the status. |
| P38 | Baseline `procurement-compare` | "Items down, vendors across" describes the table, not its use; "7 days" has no label, and "This company" repeats in every cell. |
| P39 | [receipts](pictures/procurement-receipts-light.png), baseline `procurement-vendors` | A missing invoice number is blank on receipts, while vendors repeat "Not recorded" up to four times a row; Received breaks onto four lines. |
| P40 | `code:components/procurement/vendor-sheet.tsx:183` | The kind of vendor (supplier or contractor) is asked for on the form and then shown nowhere in the list or the sheet. |
| P41 | `code:app/(bos)/procurement/orders/order-form-data.ts:10` | The vendor box holds the first 200 vendors and says nothing about the rest, and it cannot be searched by a part of the name. |
| P42 | Own forms; `code:components/procurement/order-form.tsx:156`, `:300`, `code:components/procurement/receive-screen.tsx:116` | These two forms are about 900 px wide with buttons at the left, while the import form is 720 px with buttons at the right. |
| P43 | `code:app/(bos)/procurement/orders/loading.tsx:4` | The forms and the order page load behind a list's grey rows, so the page jumps when it arrives (read in the code). |
| P44 | Every own phone picture | The company's name touches the search icon in the top bar, and "All companies" overlaps it; for the `shell` area. |

**What already works.** An order's rates are absent, not hidden, for people who may not see them; the next step of an order is the filled button in every state seen; a wrong serial is explained beside the box and keeps the keyboard there; cancelling, closing, reversing and archiving each ask first; no page scrolled sideways at 400 px; light and dark matched on every screen seen.

## 4. Actions
Roles by the seeded grants: **EX** Executive, **GM** General Manager, **IM** Inventory Manager, **AC** Accounts, **SM** Store Manager, **PM** Project Manager, **FE** Field Engineer (own scope). "All" means everyone who reaches Procurement: those seven.

| Screen | Action | Where it sits today | Variant | Roles that see it |
|---|---|---|---|---|
| All four lists | Purchase orders, Goods received, Vendors | Tabs under the intro | Tab | All |
| All four lists | Compare quotes | Fourth tab | Tab | EX, IM, AC |
| Orders, Goods received | Choose a company | Row of buttons under the tabs, for more than one company | Primary when chosen, else secondary | EX; anyone in two companies |
| Vendors | Add vendor | Body, right of the search; under it on a phone | Primary | EX, IM |
| Vendors | Find a vendor, Show archived vendors | Body, left | Field, checkbox | All |
| Vendors | Open a vendor | Its name | Link | All |
| Vendor sheet | Edit | Top | Secondary, small | EX, IM |
| Vendor sheet | Archive | Top, beside Edit | Danger, filled | EX, IM |
| Vendor sheet | Edit people; Add item | Right of their headings | Secondary, small | EX, IM |
| Vendor sheet | Remove (an item) | Each item | Secondary, small; no question | EX, IM |
| Vendor sheet | Record quote | Right of its heading | Secondary, small | EX, IM |
| Vendor sheet | Withdraw (a quote) | Each quote | Small, asks first | EX, IM |
| Vendor sheet, Compare | Open quote | Each quote with a file | Not seen | EX, IM, AC |
| Compare quotes | Company, Category, Load more items | Body, above and below the table | List boxes, button | EX, IM, AC |
| Orders | New purchase order | Header; under the intro at 1280 px and on a phone | Primary | EX, IM |
| Orders | Open a reorder draft | Card above the states | Underlined text | All |
| Orders | Seven states | Second row of tabs | Tab | All |
| New and edit order | Add an item | Lines, a list box that adds when chosen | Field | EX, IM |
| New and edit order | Remove (a line) | Each line, under the checkbox | Ghost, small; no question | EX, IM |
| New and edit order | Save draft, Save changes; Back | Foot, left | Primary; secondary | EX, IM |
| Order | All purchase orders | Header, right | Secondary | All |
| Order: draft | Approve | Second row, left | Primary; no question | EX, IM (their own draft too, then refused) |
| Order: draft | Change draft | Second row | Secondary | EX, IM |
| Order: approved | Send by email | Second row, when the vendor has an email | Primary, opens a dialog | EX, IM |
| Order: approved | Mark sent | Second row | Secondary, or primary with no email; no question | EX, IM |
| Order: sent, partly received | Receive goods | Second row | Primary | EX, IM |
| Order: once approved | Download PDF | Second row | Secondary | EX, IM, AC |
| Order: draft, approved, sent | Cancel order | Second row | Secondary, asks for a reason | EX, IM |
| Order: partly received, received | Close order | Second row | Secondary, asks for a reason | EX, IM |
| Receive goods | Use camera; take a serial off | On the serial box; on each serial | Secondary; icon | EX, IM |
| Receive goods | Save receipt; Back | Foot, left | Primary; secondary | EX, IM |
| Goods received, and an order's receipts | Reverse | In the Status column | Secondary, asks for a reason | EX, IM |
| Goods received, and an order's receipts | Return to supplier | In the Status column; opens Inventory's return form | Secondary | EX, IM |
| Imports | New import | Header, right; also the search palette | Primary | EX, GM |
| Imports | Views, Columns | Above the grid, right | Secondary | EX, GM |
| Catalogue | Import items | Beside the grid; opens New import | Not seen here | People who may do both, in every company |
| New import | Choose a file; Read the file; Cancel | In the form; foot, right | Secondary; primary; secondary | EX, GM |
| An import | All imports | Header, right | Secondary | EX, GM |
| An import: matching | Check the rows | Foot, right, about 2,000 px down | Primary | EX, GM |
| An import: check | Change the columns; Add … | Under the counts, right | Secondary; primary | EX, GM |
| An import: check, done | Download as CSV | Under the counts table | Secondary | EX, GM |
| An import: adding | Carry on adding | In the panel, when it stalls | Not seen | EX, GM |
| An import: done, stopped | Undo this import | Under the counts, first of the row | Danger, filled; asks first | EX, GM |
| An import: done | Start another import | Beside Undo | Secondary | EX, GM |
| An import: done | See the leads, customers or catalogue | Last of the row; missing for four kinds | Primary | EX, GM |

**Actions of this area that live elsewhere:** the reorder levels that raise the drafts are only on an item's stock card in Inventory (`code:components/procurement/reorder-rules.tsx`), and nothing in Procurement leads there. No company setting appears in this area.

## 5. What each role comes to do
Evidence: the grants in `packages/db/seeds/role-permissions.ts:133` to `:167` and `:377`, the roles and INV-04, INV-08, IMP-01 and IMP-02 in [the PRD](../../02-prd.md), and the purchase order design in [phase3](../../03-roadmap-appendix/phase3.md) §7.2. No usage has been measured, since nothing is deployed, so **every order of frequency below is a guess**.

| Role | Comes to do, most frequent first | Evidence |
|---|---|---|
| Inventory Manager | 1. Receive goods and scan serials. 2. Check the morning's reorder drafts, add rates. 3. Send approved orders, chase late ones. 4. Approve others' orders under ₹2,00,000 with GST. 5. Record and compare quotes. 6. Reverse a receipt or return goods. 7. Keep vendors | All `procurement.*` grants; INV-04 and INV-08; the reorder check runs daily at 06:00 IST and tells this role |
| Executive | 1. Approve orders at or above ₹2,00,000, or drafted by the only Inventory Manager. 2. See spending and late orders. 3. Add files: at cutover all seven kinds, seldom after | `procurement.po.approve`; `poApprovalFromRupees`; IMP-02 |
| Accounts | 1. Check a vendor's invoice against the order and the receipt. 2. Download the order's PDF. 3. Read rates | `procurement.rate.read` with no write; no screen sets the order, receipt and invoice side by side. The first job is a guess |
| General Manager | 1. See what is late or due in, without rates. 2. Add leads or customers from a file | `inventory.stock.read`, `imports.write`, no `procurement.rate.read` |
| Project Manager | See when a project's goods arrive | `inventory.stock.read` only; an order names no project, so the page may not answer it (guess) |
| Store Manager | See what is due at the store | `inventory.stock.read` only; cannot receive goods |
| Field Engineer | Probably nothing: the menu entry shows because of their own-stock grant | `inventory.stock.read` at own scope; `code:nav.ts:317` (guess; not signed in as) |

The other roles have no entry to the area. The Store Manager, Project Manager and General Manager see the whole of Procurement with nothing to act on.

## 6. Not seen
- **The reorder card with a draft in it.** The seed makes none; its words were read in the code (P12).
- **Loading and error states of every page,** beyond the refusals named above: I read their code and did not force them. There is no retry button in the shared failure message.
- **Empty vendors, receipts, comparison and imports lists:** the seed fills them.
- **An order partly received, received, closed or cancelled, and the cancel and close dialogs;** a receipt saved with serials; the camera; a DCR certificate box; a reversed receipt. Read in the code only.
- **The dialogs Edit people, Add item, Withdraw and Archive,** and the bottom of a long vendor sheet.
- **Whether a warning about a second vendor of the same name shows on the Add a vendor form:** I did not save one.
- **Imports while adding, stopped, undone or cleared,** the undo question, and an opening stock or installed base file. The undo's words were read, not seen.
- **The Field Engineer's view,** and the other roles without the area. The Accounts order page was read by its buttons, not pictured.
- **A screen reader and 200 % text.** I checked the tab order on one approved order (it follows the page), the keyboard's place after Remove, sizes at 400 px and headings. Nothing in the area is dragged but the file box, which has a button.
- **The published web interface guidelines** which the skill `web-design-guidelines` reads from the internet: this session may not reach that site, so the design system and WCAG 2.2 were used.
- **Real data volumes.** Lists held at most six rows, so long lists and a comparison with many vendors were not judged.

### Pictures opened
**Baselines, each in `desktop-light`, `desktop-dark` and `phone` (39):** `procurement.spec.ts/` `procurement-vendors`, `procurement-compare`, `procurement-vendor-sheet-no-rates`; `purchase-orders.spec.ts/` `purchase-orders-list`, `purchase-order-sheet`, `purchase-order-sheet-no-rates`, `purchase-order-email-dialog`; `imports.spec.ts/` `imports-list`, `imports-job`, `imports-upload`, `imports-identity-left-out`; `catalogue.spec.ts/imports-new-items`; `uat.spec.ts/imports-row-counts`.

**Own, in this folder (8, seeded records only):**
- [where the menu lands](pictures/procurement-landing-light.png)
- [a vendor with its rates](pictures/procurement-vendor-sheet-light.png)
- [purchase orders as an Executive](pictures/procurement-orders-executive-light.png)
- [a new order as an Executive](pictures/procurement-new-order-executive-light.png)
- [an error on a new order](pictures/procurement-new-order-error-light.png)
- [an error on receiving, on a phone](pictures/procurement-receive-error-phone.png)
- [goods received](pictures/procurement-receipts-light.png)
- [goods received, on a phone](pictures/procurement-receipts-phone.png)

**Own, opened but not kept here:** the new, edit and receive forms in all three; the draft order and its refused approval in light and on a phone; the order list for each role; the vendor and quote forms; and the vendors file at each step. The draft orders and the import were made for this audit through the screens, not seeded, so their pictures are described and not committed.
