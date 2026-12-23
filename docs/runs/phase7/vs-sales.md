# Quotes, orders, prices and dealer credit (vs-sales)

| | |
|---|---|
| Branch | `feat/vs-sales` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): dealers' credit figures through a new definer, and reads across companies; the second part, `vs-prices`, A too (lead to confirm) |
| Usage | the outline by the lead on the PC; the brief drafted by seat 7 (lane 543) in the cloud; both Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads and edits the brief, answers its five questions and settles the split; the build starts once `vs-kit`, `vs-shell` and the `fu-*` slices of these screens are on `main` |

## Brief
Sales staff make, send and follow quotes and orders without leaving the page to look something up; the Executive sets prices by typing down a list; Accounts sees which dealers need a call. The owner approved the direction on 23-12-2026. Nothing here moves a price, a tax or a credit rule out of `packages/domain`: the browser never adds up money.

**Read first:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`); [the design system](../../08-design-system.md) §5, §6 and §11; BLUEPRINT [§8.3](../../01-blueprint.md) and PRD [SAL-01 to SAL-07](../../02-prd.md); the audit of this area (`git show origin/docs/audit-sales:docs/14-reviews/2026-12-ux-audit/sales.md`; its findings are S1 to S59 below); and the drawing, `pages/quotes.js`, `pages/quotes.css`, `pages/sales.js` in `origin/docs/design-proposal:docs/13-client-packs/design-proposal/` with the lane `quotes` in its report (`git show origin/docs/design-proposal:docs/runs/phase7/design-proposal.md`). All of them could be read. Every name, price, tax share, limit and count in the drawing is invented: copy none of them.

A choice marked "(lead to confirm)" is this brief's own. Roles are E Executive, G General Manager, TL Sales Team Lead, CC and LC Tele-caller (Cold Calling, Lead Calling), SM Store Manager, IM Inventory Manager, PM Project Manager, FE Field Engineer, AC Accounts. Code was read on 23-12-2026 at `origin/fix/fu-sales-truth`, which this slice builds on.

### Split in two (lead to confirm)
Some fourteen screens, fifteen reads and one new right to see credit figures are more than a day's build with their pictures. They split where the menu splits, and the parts share no screen:
- **Part 1, `vs-sales`, this branch: points 1 to 7.** Quotes, who a quote is for, the two builders, a quote, Orders, an order.
- **Part 2, `vs-prices`, a branch the lead opens (`feat/vs-prices`): points 8 to 12.** Prices and items, one item, a price list typed down, Dealer credit, one dealer.

Part 2 may start after part 1's early check, on another seat; either may merge first. If both run at once, the files they share are `actions/orders.ts` and the first rows of "Where the parts meet". A builder on `feat/vs-sales` builds part 1 only.

### What it needs on `main` first
| Slice | Why | Part |
|---|---|---|
| `vs-kit` | page tabs with counts, the band, the label-and-value list, the More menu, the question with a reason, the switch, the number with minus and plus, the plain table with its phone form, empty and failed states, the loading shapes | both |
| `vs-shell`, its part one | the page header (`back`, `badge`, `primary`, `secondary`, `more`), the bar at the foot on a phone, `tabs`, `components/shell/list-filters.tsx`, the menu's Prices and items entry | both |
| `fu-sales-truth` | the base of this code: `listQuotesAcross`, `listSalesOrdersAcross`, `readAcrossCompanies()`, `/orders?show=held`, `readOrderDispatchGates`, `countUnpriced`, the failed lists | both |
| `fu-page-weight` | the lower limits and `contract-values-by-area` | both |
| `fu-sales-assistants` | `quotes.sent_at`; it is empty for a quote sent before it | 1 |
| `fu-shell-search` | `app.customer_search_ranked()`, which finds the customer in the lists' search | both |
| `fu-finance-speed` | it changes the row rules of `payment_milestones`, which point 6 reads | 1 |
| `fu-papers` | the warning before a quote with missing company details is made; it also edits the order's payments panel | 1 |
| `fu-stock-truth` | it changes `components/dispatch` and `components/returns`, shown on the order | 1 |
| `fu-money-confirm`, `fu-projects-truth`, `fu-messaging-controls` | they edit the payment dialogs, *Start project* and the WhatsApp send beside these screens: take them in if merged, wait for none | 1 |

None of them was on `main` on 23-12-2026. If `customer_search_ranked` is not there when a part starts, build that list with the search by number alone, as today, and report it.

## Part 1: quotes and orders

**1. Quotes** (`/quotes`; S1, S6, S32 to S34, S50, S51). The list opens on the quotes someone must act on, and a quote is found by the customer's name.
- **Views, in the address** (`?view=`): Follow up, Not sent, Waiting for an answer, Accepted, All, each with its count.
  - **Follow up** holds two kinds: a quote not sent or not answered that runs out within the notice window, by the same rule as Home's count (`quoteLapsingWhere()`, `packages/domain/src/queries/home/home.ts:565`); and one that ran out in the last 15 days (`WORKSHOP_DEFAULTS.quote.validityDays`, the quotes' own validity) on a lead that is still open and has no newer quote (lead to confirm). The window is **24 hours** today (`QUOTE_EXPIRY_NOTICE_MS`); the drawing says 5 days. Do not change it here: it also times the notices and Home. See question 2.
  - A lapsed draft or sent quote reads as run out everywhere, by `shownQuoteState()`; it is in no other open view.
  - The drawn "Not sent for 5 days" is a limit nobody set. The row says since when it waits.
- **Columns:** the customer with the number under it; what it needs; valid until; made by; total, at the right. "What it needs" is the first line of the quote and how many more ("<first item> and 2 more"), from the quote's own lines, so it is always true (lead to confirm). Company shows under the number only while the request is for several companies.
- **One row of filters** in the address: search "Customer or number", who made it (not shown to a reader who sees only their own), and the order, soonest to run out or newest. The page's own Company box goes: the top bar decides.
- **Kit:** page tabs with counts, the filter row, the plain table with its phone form, the badge, empty and failed states. The data grid leaves this page; it has no saved views today, so none is lost, and the column choice asked for by S34 is answered by five columns that fit (lead to confirm).
- **Empty:** "No quote needs a follow-up. A quote comes here a day before it runs out", with New quote for a person who may make one. The number of days comes from the constant.
- A quotes list with an address answers `vs-home`, which opens `/home?list=` until then.

**2. Who a new quote is for** (`/quotes/new` with no lead; **new**; S33). New quote on the list opens it, because a quote needs a lead.
- Two groups: **Ready to quote** (an open lead the person may quote, sized by today's engine where its kind of work needs a size (pumps and home rooftop), whose customer has a price list in use today, with no live quote), and **Something is missing**, which says what and offers the one step: Size it (opens the lead), Choose a price list (E only, opens the customer; others read "An Executive chooses it").
- The newest 25 of each, a search over customer and village, and a person filter for a reader of more than their own. "Ready" is `vs-leads`'s rule `quote_ready` (Qualified or past it, sized, no live quote; `packages/domain/src/crm/next-best-action.ts`) and a price list in use. Import theirs if it merged, else write the whole rule once in `packages/domain/src/sales/ready-to-quote.ts` for them to use (lead to confirm).
- **Kit:** the list of things to do with one button a row, the filter row.
- An address with a wrong lead still shows not found. `?suggestion=` works as today.

**3. The builder, one for a quote and a dealer's order** (`/quotes/new?company=&lead=`, `/orders/new?company=&dealer=`; S9, S14 to S22, S56). One form, `components/sales-builder/` (new), in place of two copies that have drifted (lead to confirm). `components/quotes/quote-builder.tsx` keeps its name and props and becomes a thin caller, because the converters' page (`components/converting/quote-panel.tsx`, `vs-leads`) opens it in place.
- **Adding a line:** one search box, "Add an item or kit by name or code". From two letters it shows at most 8 hits with name, code and price; arrow keys, Enter and Escape work; a hit adds a line and puts the focus in its quantity; the same item again raises that line. The browser no longer holds 500 options, and the silent cut at 500 (`MAX_CHOICES`, `queries/sales/quote-builder.ts:24`) ends for people.
  - **Do not change `loadQuoteBuilder()`'s choices.** The Sizing and Quote agent reads them as its candidates (`packages/domain/src/ai/sizing/read-facts.ts:378`), so a change there changes an agent. The form gets a read of its own (R4) that shares the code.
  - The kit has no search box with suggestions, and `vs-kit`'s brief names none. The lead gives it to `vs-kit`, or this slice builds `components/sales-builder/item-search.tsx` from tokens and reports it (lead to confirm the second). `components/catalogue/item-picker.tsx` stays as it is: purchasing and the tax page use it.
- **A line:** the item with its code, minus and plus around the quantity, stock (`previewLineAvailability()`, asked with the total), rate, amount, Remove. On a phone a line is a card. Removing a line puts the focus on the next line's quantity, or on the search box (S16). A quantity may have three decimals (metres) and is at most `QUOTE_MAX_QTY`; minus and plus step by 1.
- **Kits:** in a quote they are offered where a works contract exists for the kind of work (`WORKSHOP_DEFAULTS.tax.compositeSegments`: home rooftop and commercial). Everywhere else the server refuses a kit line (`quote_kit_tax_missing`), so the search leaves kits out and says so once: "Kits cannot be quoted for this work yet. Add their items." The same for every dealer's order (`order_kit_tax_missing`). This is PRICE-4, the CA's; invent no rate. "Supply and installation as one job" keeps its words and is the kit's switch.
- **The running total comes from the server.** After a change the form waits 400 ms, then calls `previewQuote` or `previewOrder`, which run the very code that makes the document. One call at a time; an answer for older lines is dropped. **While it works the last total stays, dimmed, marked "Working it out"** (S18), and the new one is announced politely (S17). No total, tax or amount is ever added up in the browser, not as an estimate either.
  - With a line that is not complete, the total is of the complete lines and says so: "Total of 2 lines. One line needs a quantity."
  - A refusal shows at its line where it names one, else in the band, and the last total stays.
- **Layout:** the header holds the total and the one main button, Make the quote or Make the order, always there and never greyed without a word (S19); on a phone they are the bar at the foot. At the right the total box: before GST, each tax, rounding, total, valid until. Under the lines: What was sized (`SizingSummary`), and the subsidy scheme under its own heading, "For the whole quote".
- **Errors** stand at the field: "Choose how many." (S20). Making it puts the focus on the first one.
- **Leaving** with lines typed asks "Leave without making the quote?" (Leave, Stay), for a link, the browser's Back and a closed tab (S22). Nothing is stored as a draft: that would be a new write.
- **No price list:** the band says it and gives E the link to the customer; a missing list links to Prices and items (S21).
- **A dealer's order adds the credit box** (**new**; S14): what they would owe with this order, the limit, and Left or Over, all three worked out by the server with the total. Over the limit, or past the credit days, the band says before anything is made: "This order will be held. An Executive must release it." It does not stop the order: the hold is the rule. The figures come from R6; a person who may not read them sees no box.
- **The agent's suggestion** (`&suggestion=`): the form opens filled, its button is Approve these lines, and `editSuggestion`, `sizedAgain` and `liveQuote` behave as now. Test it: no line of an agent's file changes.
- **Kit:** the number with minus and plus, the switch, the label-and-value list, the band, the question, the form's loading shape.

**4. A quote** (`/quotes/[entityId]/[quoteId]`; S23 to S27, S47, S48). The page says who, what it waits for and how much, in that order.
- **Header:** back to Quotes; the customer as title, the state as badge; number, day, company and maker below. The main action by state:

| State | Main | Beside it | More |
|---|---|---|---|
| Not sent | Send | Open document | Quote again, Withdraw |
| Sent | Record acceptance | Open document | Send again, Quote again, Withdraw |
| Ran out | Quote again | Open document | none: a quote that ran out cannot be withdrawn |
| Accepted | Open the order | Open document | none |
| Replaced, withdrawn | Open the newer quote, where there is one | Open document | none |

  Each shows only when `canSend`, `canAccept`, `canRequote` or `canWithdraw` says so; another reader sees who moves it on. **Send again is not possible today:** the machine sends a draft only. Leave it out; the document can be opened and handed over (lead to confirm).
- **The band:** not sent, "The document is ready. Send it."; sent, "Waits for the customer's answer. It runs out on <date>."; ran out, "This quote ran out. Quote again to give today's prices."; document missing or late, the present sentences.
- **At the right, the total first** (S27): total, valid until, price list, scheme, place of supply. Under it the customer: the name with its link, and Message for a holder of messaging where a chat exists. The page has no phone number today and gets none: calling is on the customer's page and the lead's (lead to confirm).
- **Items:** item, quantity, rate, amount. HSN and the GST of each line fold under "HSN and GST of each item" (lead to confirm). `components/quotes/quote-tables.tsx` stays exported with its props, since the Agent Inbox draws it (`vs-insight`); the change of look reaches it, so look at `inbox`'s pictures too.
- **What happened:** made (when, by whom), sent (`sent_at`), accepted (when, and how), replaced, withdrawn with the reason, ran out; each from the quote's own columns. **Who sent it and by which way are not on the quote:** they are in the activity log, which only E, G and AC read. Say "Sent" and the day; for a quote sent before `sent_at` existed, the state alone.
- **Questions:** Send (WhatsApp with the reasons it cannot, or handed over) names number, customer, total and valid-until; Record acceptance names the uploaded file and lets the person take another (S26); Quote again says that this quote is kept as replaced and prices are today's (S25); Withdraw asks why.
- **Kit:** header, band, label-and-value list, plain table, More, the question.

**5. Orders** (`/orders`; S2, S6, S8, S49 to S51). It opens on what needs a person and says who moves each order on.
- **Views, in the address:** Needs attention, On the way, Delivered, All, with counts. `/orders?show=held` keeps working: it opens Needs attention with the filter Held for credit on, and shows the same orders as the count on Home. The old `?show=<state>` addresses open All with that state.
- **Needs attention** is, for every reader alike (lead to confirm): an order not confirmed yet, held or not; a confirmed or partly delivered order with a line that waits for stock (`qty_backordered`), one whose payment before dispatch or loan still stops it, or one with a dispatch that is ready and has not left. Everything else that is confirmed is **On the way**; **Delivered** is delivered, invoiced and closed. Cancelled orders are in All.
- **What it waits for,** one badge and one line, the first that holds of: credit decision (An Executive decides); to be confirmed (the salesperson confirms); payment (Accounts records it); loan (the salesperson follows it up); stock (the store orders it); ready to leave (the store sends it). **Never an amount, a lender or a reference:** the payment and the loan come from `app.order_dispatch_payment_gate()` and `app.order_loan_gate()`, which answer yes or no to every reader of the order.
- **Since** is the time the order entered that wait where a column holds it: `credit_held_at`, `state_changed_at`, the dispatch's `state_changed_at`. For stock, payment and loan it is the confirmation's day, and says "Confirmed" (lead to confirm).
- **Columns:** customer with number; what it waits for; since; total. Filters: search "Customer or order number", who made it, held for credit.
- **New dealer order** (**new** from here; S33) opens `/orders/new` with no dealer: a search over the dealers the person may order for, each with town and price list, then point 3. `accounts.type = 'dealer'` with `crm.account.read`; a dealer with no price list says so there.
- **IM reads no leads, so sees dealers' orders only** (`fu-sales-truth`'s finding). Keep it, and let the empty sentence say so: "You see dealers' own orders here."
- **Left out:** "Download as a file". There is no such export; `reports.report.export` covers the reports, and the orders report is there.
- **Kit:** as point 1.

**6. An order** (`/orders/[entityId]/[orderId]`; S5, S12, S13, S42 to S48). One long scroll becomes a page that says the one thing it waits for, with the rest in views.
- **Header:** back to Orders; the customer, the state; number, day, company, "from quote <number>" as a link. The main action is Confirm the order on a draft that may be confirmed, Make a dispatch for a holder of `inventory.dispatch.write` once nothing stops it, else none. Beside it Start project when it applies (S44; `components/projects/start-project.tsx` is `vs-projects`'s and is used as it is, moved by its caller). More: Cancel this order, never where Confirm was (S12).
- **The band** says the first wait of point 5 with its facts. **Release the hold stands in the band,** because it is a decision and not a step (E alone); the question names the dealer, what they will owe and the limit, and asks the reason. Others read "An Executive decides". The words for over the limit, past the credit days and no limit set are the present ones. After a release: "Released by <name>: <reason>. Confirm the order."
- **Views in the address** (`?view=`), so that only the open one is read: Items; Dispatch; Payments; Papers; History, with counts where the page already knows them.
  - **Items:** lines with their stock; under them Stock held (`reservations-panel.tsx`) for a reader of stock.
  - **Dispatch:** what stops the next one, the dispatches, returns and leftovers. Hidden on a draft (S42).
  - **Payments:** payments, proformas and reminders, for `finance.read`; the customer's loan, for whoever may read it. Hidden on a draft unless a loan exists. The links to `#order-loan` in `components/dispatch/dispatch-gates.tsx`, which is `vs-stock`'s, must still land on the loan: the part after `#` never reaches the server, so the page itself opens Payments when it finds it, and that file is not changed.
  - **Papers:** the quote's document, the signed copy where the person may open it, proformas, challans. Links to what exists, not new papers. **"Print the order" is left out:** there is no such paper, and `vs-print` makes none.
  - **History:** made, held, released, confirmed, each dispatch out and arrived, returned, cancelled, with day and person where the row keeps them. It is not the activity log, and says only what these rows hold (**new**).
- **At the right:** total; for `finance.read` also paid and still to pay; for a dealer's order the credit box of point 3 (the same read) while it is a draft. IM, PM and SM have no `finance.read` and see the total alone.
- The page reads nine things at once today for one picture; after this it reads the order, its waits and the open view.
- **Words:** one word for one thing, "delivered" for goods that arrived and "sent" for goods that left (S46); the cancel question's buttons are "Keep the order" and "Cancel the order" (S45); one size of heading (S43).
- **Kit:** header, band, page tabs, plain table, label-and-value list, the question with a reason, the record's loading shape (S59).

**7. Shared by both builders and both records.** The lines table with its totals is one part (`components/sales-builder/lines.tsx`), with the kit's table head (S47), one unbroken rule above the total (S48), and amounts at the right. `help/quotes.md`, `help/orders.md` and the guides that name a changed button say the new words.

### Part 1: reads
Checked against `packages/domain/src/queries` on `fu-sales-truth`: none of the "missing" ones exists there.

| # | What | Today | Cost |
|---|---|---|---|
| R1 | Quotes by view, customer, maker and order, with the first line and how many more | `listQuotesAcross()` filters by company and state, newest first only | measured: 51 open quotes, soonest to run out, 10 ms for E, 3 ms for LC, on `quotes_open_valid_until_idx`; one maker's newest 51, 2 to 5 ms with no index of its own. From the code: the first line by `quote_lines_quote_position_unique`, 50 look-ups a page |
| R2 | The counts of the five views | missing | measured: the open views 3 to 4 ms for E, 2 ms for a team lead and LC; Accepted and All read every quote the person may see, 8 to 11 ms for E, 5 to 7 ms for the others. The ran-out half of Follow up is from the code: the lead's newer quote by `quotes_opportunity_idx` |
| R3 | Leads ready to quote, and those with something missing | missing. `loadConvertingBoard()` is nearest but is one owner's, needs `calls.log` and stops at its limit | from the code: `opportunities_queue_idx` or `_entity_owner_idx`, `sizings_opportunity_kind_latest_idx`, `quotes_opportunity_idx`. The engine's version is judged in TypeScript (`isStaleSizing()`), so read a bounded page of open leads, newest change first, and sort them after. Measure at 50,000 leads; if a team reader's page costs more than 100 ms, keep to leads changed in the last 90 days and say so on the page |
| R4 | The form's facts without the 500 choices; the choices only of lines already filled in | `loadQuoteBuilder()`, `loadOrderBuilder()` return all | less than today: two reads of up to 500 rows go |
| R5 | Priced items and kits by name or code, 8 at most, on the customer's live list | missing (`searchItems` knows no price) | measured on 4,500 priced items: 7 ms for a part of a code, 13 ms when every item matches. No index is needed. Kits are a second small read, by `price_list_items_list_kit_unique` |
| R6 | A dealer's credit with this order, for the person who may make it | missing. `app.dealer_credit_position()` answers `sales.credit.write` (E, AC), or whoever may confirm the one order it leaves out; G, TL, LC and SM get a refusal before an order exists | measured: the position it calls takes 1 ms for one dealer; two more look-ups for the check of the caller |
| R7 | Orders by view, customer and maker, with what each waits for and since when | `listSalesOrdersAcross()` has company, state, held and number | measured for the first 51 that need attention, with the payment gate: 7 ms for E, 12 to 14 ms for a team lead and LC. What 50 rows wait for, both gates: 8 ms |
| R8 | The counts of the four views | missing | measured with 1,600 orders confirmed and still to send, E over every company: 30 ms on stock and dispatch alone, 74 ms with the payment gate, **126 ms with the loan gate too**; a team lead 157 ms, LC 125 ms, IM 91 ms. Planning adds 15 ms. The counts by state alone: 15 ms |
| R9 | An order's history, its paid sum, and its papers | the rows exist; no read gathers them. `OrderPaymentsDto` carries no sum | from the code: one order's few rows each, by `dispatches_order_idx` and `payment_milestones_order_seq_unique`. The sum is SQL's, in the domain |

- **How the times were taken:** on 23-12-2026, on this slice's own local Postgres 17 with `main`'s schema, 20,000 quotes on 5,000 leads, 20,000 dealers' orders of 200 dealers with three lines each, 5,000 items on three lists, in one company, under each role's row security, the second run of each query. Made-up rows; the proposed SQL, not the finished queries. The script is not kept: measure again with `quotes-explain.ts`, `orders-explain.ts` and `catalogue-explain.ts` in `packages/domain/tests/spike`. Where a cell says "from the code" nothing was measured.
- **R8's gates** are one function call an order, only for orders still to send. If the finished count is over 200 ms for E, show Needs attention's count without the loan and say in the report what is left out, or ask the lead for one definer that answers for many orders.
- **R1, R2, R7 and R8 for a team reader of several companies** go through `readAcrossCompanies()`: one read a company, counts added, pages merged. Four companies are four transactions.
- **The search by customer** takes at most 200 accounts from `app.customer_search_ranked()` and reads their quotes or orders by `quotes_account_idx` and `sales_orders_account_idx`; the number search stays beside it. Reported by `fu-shell-search`: 6 to 109 ms for E, 33 to 67 ms for a caller, at 70,000 customers. Measured here: the newest 51 quotes of 200 customers, 4 ms. Say on the page when 200 was the limit, as orders do.
- **R6 is a new definer,** `app.dealer_order_credit(entity, account)`: for a person who holds `sales.order.create` over that dealer (`app.scope_ok('crm.account.read', …)` with the create grant), in a company of the request. It returns the limit, credit days, what they owe with confirmed orders, and the oldest unpaid invoice's number and date. That is what the held order already tells the same people, asked a step earlier. `creditStanding()` adds the order, so the box and the confirmation can never disagree. It calls the body of `app.dealer_credit_position()`, never a second copy of the rule. **It is a new right to see a dealer's credit figures** (lead to confirm; question 3). If it is refused, the box shows no figure: only "This order may be held for credit".

### Part 1: early check (Tier A)
Commit before any screen, then stop with `report: vs-sales early check`:
1. The definer of R6 with its migration, and its tests **first**: E, G, TL, LC, SM each for a dealer in and out of their reach; CC, IM, PM, FE, AC and an agent refused; a dealer of another company; a customer who is no dealer; both pools; the same answer as `dealer_credit_position()` for hand-entered and Tally dealers; SALE-5 on and off.
2. R1, R2, R7, R8: each view and its count agree for E, a team lead of two companies, LC, SM and IM; a wrong company; `?show=held` equals Home's count; Follow up equals Home's lapsing count for its first kind; no amount, lender or reference in any row's DTO.
3. R3: each reason a lead is not ready; a stale sizing; a customer with no list; a live quote.
4. R4 and R5: only priced, live items of that customer's list; a group list and a company's own; kits left out where they are refused; `%` and `_` typed; and **`loadQuoteBuilder()` unchanged** (the agent's tests pass untouched).
5. R9 with and without `finance.read`.
6. `EXPLAIN (ANALYZE)` at 20,000 quotes and orders for E and LC, and the reader-parity list.

### Part 1: journeys and pictures
- **Change, none losing a check:** `quotes`, `orders`, `uat`, `sizing-agent`, `whatsapp-quotes`, `reservations`, `collections`, `loans`, `dispatch-gates`, `converting`, `finance`, `returns`, `projects`, `customers` (each only where these screens moved).
- **New in `quotes.spec.ts`:** a quote made from the list by keyboard alone (search, quantity, total heard, made); a change keeps the last total until the new one comes; leaving asks; a kit refused in words; a quote again that asks first; a failed list that comes back.
- **New in `orders.spec.ts`:** a dealer chosen from Orders, over the limit before it is made, held, released from the band, confirmed; the order opened by SM without money; the old `#order-loan` link.
- **Pictures** in light, dark and phone: Quotes (Follow up, empty), who a quote is for, both builders (empty, filled, an error, over the limit), a quote in each of the five states, the send and acceptance questions, Orders (Needs attention), an order held and confirmed, each of its views. They replace `quotes-list`, `quote-builder`, `quote-page`, `quote-send-dialog`, `sizing-suggestion-builder`, `converting-quote`, `orders-list`, `order-page`, `order-builder`, `order-loan-paid-out`, `collections-order-reminders`, the three `reservations-*` and the two `finance-order-payments-*`. Counts in a picture must be seed rows only.
- **Weight:** the limits `fu-page-weight` leaves do not rise: `/quotes` 192 kB, `/quotes/new` 191, a quote 208, `/orders` 193, `/orders/new` 190, an order 212. Dropping the data grid from the lists pays for the tabs; the item search, the questions, and each view of an order load when used. No new address is made in part 1, so no line of `js-budget.json` is added.

## Part 2: prices, items and dealer credit

**8. Prices and items** (`/price-master`; S7, S35, S38, S40, S52, S53). One page answers "what does it cost and do we have it?", which today takes three.
- **Views** Items, Kits, Price lists, each with an address: `/price-master`, `/price-master/kits`, `/price-master/lists`. `/catalogue` and `/catalogue/kits` are sent there, with their search kept, since imports, Ask and old links open them. The `nav.ts` entry `catalogue` stays, for its grants and help, and points to `/price-master` (one line, `vs-shell`'s file; lead to confirm).
- **Items:** the item with code and unit; stock; a column for each price tier in use; "Not priced" in words. Filters: search, category, not priced, no longer sold. Order by name, code or last change; the saved views and columns stay, on the data grid.
  - **The columns are the tiers in the database** (`price_tiers`), so a fourth needs no change. Their names stay "Retail", "Dealer", "Commercial"; the drawing's "Farmer" is the owner's word to give (question 1).
  - **Whose price:** for a company, its own list where one is in use, else the group's, by the rule of `livePriceList()`. With All companies chosen, the group's, and a line names the companies with a list of their own (lead to confirm).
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
- **Typing:** a box saves when it is left or on Enter, which goes to the box below; Escape puts back what was there. Only a changed, valid price is sent, each by `pricing.price.set` with its own idempotency key: **no new command** (lead to confirm). "Saved" stands beside the box for a moment and is announced once for a run of boxes, never as a toast over the next one (S57). A refused or lost save keeps what was typed, marks the box and offers Try again; leaving with one unsaved asks.
  - An emptied box goes back to its price, with "A price cannot be taken away. Type the new one."
  - A price that was typed stays in its row until the view is opened again, so that a row never jumps away under the hand.
  - Two people at once: the last one saved wins, as today, and both are in the log. The answer brings the stored price back into the box.
- **Only a draft is typed down.** On a list in use or scheduled the boxes are text, and Set a price on the item's page asks first, because a slip there reaches quotes at once (lead to confirm).
- **Approve** is the main action. Its question names the list, the day it starts and the number of items with no price, and its button says it: "Approve with 3 not priced". **Withdraw the list** is under More. A list whose start day has passed cannot be approved: the band says so and offers a new list.
- **"Price today"** is the price the list in force today gives for the same tier and company, by `livePriceList()`'s rule; the drawn "the list before" is kept only in the audit trail.
- On a phone each item is a card with the box in it; the list's name, day and state are never cut (S37).

**11. Dealer credit** (`/dealer-credit`; E, AC; S28 to S32). It opens on the dealers who need a call.
- **Views** Needs attention, Entered by hand, All dealers, with counts. **Needs attention:** over the limit, past the credit days, an order held, or no limit set while something is owed (lead to confirm the last). **Entered by hand:** a dealer whose figure does not come from Tally.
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

## Both parts

### What the drawing shows and the product cannot do
| The drawing | Why not | Instead |
|---|---|---|
| "8 free in Jaipur" in the builder and on the order | availability is a company's; counts are for `inventory.stock.read` | in stock, partly or out of stock; a count only for a reader of stock |
| "4 due on 29-12-2026", "Due in on 26-12-2026" | availability answers no expected day (`expected_on` is always null) | the state of the stock alone; a day from the purchase orders would be a change of that definer, not asked here |
| "Can be made in Jaipur" for a kit | the same | how many kits the company's stock makes, for a reader of stock |
| A kit on a dealer's order; "With installation" on a farmer's kit | no tax rule for it until PRICE-4 is answered | the items one by one, with the reason |
| "Not sent for 5 days", follow up 5 days before | nobody set these | the notice window in the code; since when it waits |
| Send it again | a sent quote cannot be sent | open the document |
| "Pooja calls today at 12:30" on a quote | it is the lead's, not the quote's | a link to the lead, once `vs-leads` has its page |
| Call on a quote and an order | these pages hold no phone number | the customer's page |
| Print the order; Download as a file | no such paper, no such export | left out |
| Who sent a quote, and how | in the activity log alone | the day it was sent |
| Monthly dues from Tally | only today's are kept | entries by hand |
| Paid, for the store | needs `finance.read` | the total alone |
| Kavita's quotes in several companies | a caller works in the companies of the request | as the top bar says |

**New functions of the drawing built here:** who a quote is for, the item search, the running total, the credit box before an order, choosing a dealer from Orders, what an order waits for, an order's history (part 1); prices of every tier with stock, an item's and a kit's own page, prices typed down, the dealers' views, a dealer's own page (part 2). **None is a new command.**

**Findings not answered here:** S10's rule stays as `fu-sales-truth` leaves it; S34's saved views on Quotes and Orders are left out (point 1); S58 is `vs-kit`'s tick box. The fix slices answered S1 to S4 and S11.

### Files owned
**Part 1**
- `apps/web/src/app/(bos)/quotes/**`, `apps/web/src/app/(bos)/orders/**`
- `components/quotes/**`, `components/sales-builder/**` (new); in `components/orders`: `orders-screen`, `order-screen`, `order-builder` and their tests
- the parts only the order's page shows: `components/finance/{order-payments-panel,order-reminders-panel,payment-dialogs,rows-table}.tsx`, `components/dispatch/{order-dispatches,make-dispatch}.tsx`, `components/returns/order-returns.tsx`, `components/loans/order-loan-panel.tsx`, `components/inventory/{reservations-panel,availability}.tsx`
- `screens/{quotes,orders,order-filter}.ts`, `actions/{quotes,orders}.ts`
- `packages/domain/src/queries/sales/{list-quotes,list-orders,order-dto,quote-dto,order-facts}.ts` and new files beside them; `sales/ready-to-quote.ts` (new); one migration; their contracts and tests; `tests/spike/{quotes,orders}-explain.ts`
- `e2e/{quotes,orders}.spec.ts` with `setup/{quotes,orders}.ts`; the words under `quotes`, `orders` and `holds.availability`; `help/{quotes,orders}.md`

**Part 2**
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
| `components/quotes/quote-builder.tsx` | `vs-leads` (`quote-panel.tsx`) | here; name and props kept |
| `components/quotes/{quote-tables,sizing-summary}.tsx` | `vs-insight` (`quote-suggestion-panel.tsx`, which its brief claims and `vs-settings` gives to us: theirs) | here; name and props kept |
| `components/catalogue/item-picker.tsx` | `vs-stock` (`quote-form`, `vendor-links-form`), `vs-settings` (`rate-dialog`) | part 2; props kept |
| `components/catalogue/use-spec-text.ts` | `vs-stock`, `vs-settings` (activity) | part 2; names kept |
| `components/inventory/reservations-panel.tsx` | `vs-stock` moves its `ChangeDialog` to a file of its own, its only edit | part 1 |
| `components/finance/rows-table.tsx` | `vs-settings` (payment terms) | part 1; props kept, as `vs-money` proposes |
| `components/dispatch/dispatch-table.tsx`, `components/returns/return-table.tsx` | `vs-stock` owns them, and keeps names and props | used as they are |
| `components/projects/start-project.tsx` | `vs-projects` owns it | used as it is |
| `components/dispatch/dispatch-gates.tsx` (`OrderDispatchChecks` stands on the order), `actions/reservations.ts` (`previewLineAvailability`) | `vs-stock` owns both | used as they are; ask it to keep the names and props |
| the `holds` words | `vs-stock` (the item's stock page) | part 1: `holds.availability`; a changed sentence of `holds.reservations` is told to `vs-stock` |
| `reservations`, `returns`, `dispatch-gates` and `loans` specs | `vs-stock`, `vs-settings` | part 1 mends only the steps on the order's page |
| `queries/home/home.ts` | `vs-home` | read only; if R14 shares a function with `homeCredit()`, it moves to `queries/sales/dealer-credit.ts` and Home imports it |
| `components/screens/list-failure.test.tsx` | `vs-leads`, `vs-stock` | own cases only |

### Do not touch
- `packages/ui`, `packages/tokens`, the shell, the header and the filter row (`vs-kit`, `vs-shell`): a missing part is reported.
- **Any price, tax, sizing or credit rule:** `packages/domain/src/{tax,sales,sizing}` but for the new file, `quote-facts.ts`, `quote-builder.ts`'s choices, `credit-check.ts`, `workshop-defaults.ts`. No command changes, and no state machine.
- Every agent file (prompts, `agent-defaults.ts`, `provider.ts`, `models.ts`, `packages/domain/src/ai`, eval sets), the voice commands and their contracts.
- `components/converting`, `components/customers`, `components/leads` (`vs-leads`): their Make a quote and New order links keep their addresses. `components/inventory` but for the two files above, the rest of `components/dispatch` and `components/returns`, `/inventory/**`, `components/procurement`, `components/imports` (`vs-stock`). `components/tax`, payment terms, the activity log (`vs-settings`). `components/targets`, `queries/sales/targets.ts`, reports (`vs-insight`). Payments due (`vs-money`). The printed quote and proforma (`vs-print`). Home (`vs-home`).
- `docs/10-status.md`, `docs/11-decisions.md`, `CHANGELOG.md`.

### Review checklist
- **Money:** search the diff for any sum, difference or percentage worked out in `apps/web`. The builder's total equals the document made from the same lines, to the paisa, for an item, a kit and three decimals. An answer that comes late never replaces a newer one.
- **Rights:** every screen opened as each of its roles, and by address by one who may not. A dealer's figures reach only whoever R6 or `sales.credit.write` names. No DTO holds an amount, lender, phone, cost or supplier rate its reader may not have, even unshown. The counts of a team lead of two companies equal the sum of each company's.
- **The definer** checks its caller in its body, sets `search_path = ''`, is granted to both pools and to nobody else, and calls the one credit rule.
- **Counts agree** with the lists they open and with Home.
- **Agents:** `loadQuoteBuilder()` gives what it gave; the suggestion's form approves and refuses as before.
- **Nothing serious on one press:** release, cancel, withdraw, quote again, approve, stop selling, and a price on a live list each ask, and the button names what happens.
- **Old addresses:** `/orders?show=held`, `/orders?show=<state>`, `#order-loan`, `/catalogue`, `/catalogue/kits`, `/dealer-credit?company=`, `/quotes/new?…&suggestion=`.
- **By keyboard and by voice reader:** the item search, focus after add and remove, the total and the saved prices announced, not once a letter.
- **Nothing invented** from the drawing: names, prices, tax shares, five days, limits.
- The ten points of `visual-build.md` for every screen and role, with each difference from the drawing named.

### Questions for the lead
1. **Retail or Farmer?** The product, BLUEPRINT §8.3 and PRD SAL-01 say Retail; the drawing says Farmer. Retail stays until the owner says otherwise. The names stand in three places: `price_tiers.name` (seeded "Retail price"), `priceMaster.tiers` and one error sentence.
2. **Follow up: a day or more?** 24 hours is the notice window for quotes that run out, and Home's. Five days, as drawn, would be the owner's number and one change for the notice, Home and this view together.
3. **May the people who make a dealer's order see the limit and what the dealer owes before it is made?** Today they see it only once the order is held.
4. **Who builds the search box with suggestions?** `vs-kit` if it can take one more part; purchasing would use it too.
5. **The split, the name `vs-prices`, and Tier A for both:** part 1 for R6 and reads across companies; part 2 for reads across companies over credit and prices.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-sales <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-sales blocked` with the question. When only one point is stopped, build the others and say so in `done`.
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

## Review
