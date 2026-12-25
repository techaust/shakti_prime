# Quotes and orders (vs-sales)

| | |
|---|---|
| Branch | `feat/vs-sales` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): dealers' credit figures through a new definer, and reads across companies. The second part is [vs-prices](vs-prices.md), A too (mark 1, ruled: yes) |
| Usage | the outline by the lead on the PC; the brief drafted by seat 7 (lane 543) in the cloud; both Opus 5.6 at high, 23-12-2026; the early check built by seat 9 (lane 749), the screens and journeys by seat 18 (lane 856), the fix round by lane 1002, all Opus 5.6 at high; the role fix by seat 18 (lanes 1123 and 1176) |
| State | lane 1176, 25-12-2026: joined with Stock, `join/two` once at `187def5d7`, and checked; 32 domain tests of the assistants fail here and are mended on `join/two` since |
| Next step | the lead: the read; then the prep (the newer `join/two`, a fresh database, new migration numbers, the baselines), and `fix/fu-goods-and-money` after it |

## Brief
Sales staff make, send and follow quotes and orders without leaving the page to look something up; the Executive sets prices by typing down a list; Accounts sees which dealers need a call. The owner approved the direction on 23-12-2026. Nothing here moves a price, a tax or a credit rule out of `packages/domain`: the browser never adds up money.

**Read first:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`); [the design system](../../08-design-system.md) §5, §6 and §11; BLUEPRINT [§8.3](../../01-blueprint.md) and PRD [SAL-01 to SAL-07](../../02-prd.md); the audit of this area (`git show origin/docs/audit-sales:docs/14-reviews/2026-12-ux-audit/sales.md`; its findings are S1 to S59 below); and the drawing, `pages/quotes.js`, `pages/quotes.css`, `pages/sales.js` in `origin/docs/design-proposal:docs/13-client-packs/design-proposal/` with the lane `quotes` in its report (`git show origin/docs/design-proposal:docs/runs/phase7/design-proposal.md`). All of them could be read. Every name, price, tax share, limit and count in the drawing is invented: copy none of them.

A choice marked "(mark n, ruled: …)" is this brief's own, with the answer of [visual-borders](visual-borders.md#2-the-marked-choices) section 2, which holds where this page says otherwise. Roles are E Executive, G General Manager, TL Sales Team Lead, CC and LC Tele-caller (Cold Calling, Lead Calling), SM Store Manager, IM Inventory Manager, PM Project Manager, FE Field Engineer, AC Accounts. Code was read on 23-12-2026 at `origin/fix/fu-sales-truth`, which this slice builds on.

### Split in two
Some fourteen screens, fifteen reads and one new right to see credit figures are more than a day's build with their pictures. They split where the menu splits, and the parts share no screen (mark 3, ruled: yes):
- **Part 1, `vs-sales`, this branch: points 1 to 7.** Quotes, who a quote is for, the two builders, a quote, Orders, an order.
- **Part 2, `vs-prices`, a branch the lead opens (`feat/vs-prices`): points 8 to 12.** Prices and items, one item, a price list typed down, Dealer credit, one dealer.

Part 2 is written whole in [vs-prices.md](vs-prices.md); the numbers of the points, the reads and the questions run on across the two files.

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
  - **Follow up** holds two kinds: a quote not sent or not answered that runs out within the notice window, by the same rule as Home's count (`quoteLapsingWhere()`, `packages/domain/src/queries/home/home.ts:565`); and one that ran out in the last 15 days (`WORKSHOP_DEFAULTS.quote.validityDays`, the quotes' own validity) on a lead that is still open and has no newer quote (mark 4, ruled: yes). The window is **24 hours** today (`QUOTE_EXPIRY_NOTICE_MS`); the drawing says 5 days. Do not change it here: it also times the notices and Home. Question 2: a day, the notice's own window, until the owner says otherwise.
  - A lapsed draft or sent quote reads as run out everywhere, by `shownQuoteState()`; it is in no other open view.
  - The drawn "Not sent for 5 days" is a limit nobody set. The row says since when it waits.
- **Columns:** the customer with the number under it; what it needs; valid until; made by; total, at the right. "What it needs" is the first line of the quote and how many more ("<first item> and 2 more"), from the quote's own lines, so it is always true (mark 5, ruled: yes). Company shows under the number only while the request is for several companies.
- **One row of filters** in the address: search "Customer or number", who made it (not shown to a reader who sees only their own), and the order, soonest to run out or newest. The page's own Company box goes: the top bar decides.
- **Kit:** page tabs with counts, the filter row, the plain table with its phone form, the badge, empty and failed states. The data grid leaves this page; it has no saved views today, so none is lost, and the column choice asked for by S34 is answered by five columns that fit (mark 6, ruled: yes).
- **Empty:** "No quote needs a follow-up. A quote comes here a day before it runs out", with New quote for a person who may make one. The number of days comes from the constant.
- A quotes list with an address answers `vs-home`, which opens `/home?list=` until then.

**2. Who a new quote is for** (`/quotes/new` with no lead; **new**; S33). New quote on the list opens it, because a quote needs a lead.
- Two groups: **Ready to quote** (an open lead the person may quote, sized by today's engine where its kind of work needs a size (pumps and home rooftop), whose customer has a price list in use today, with no live quote), and **Something is missing**, which says what and offers the one step: Size it (opens the lead), Choose a price list (E only, opens the customer; others read "An Executive chooses it").
- The newest 25 of each, a search over customer and village, and a person filter for a reader of more than their own. "Ready" is `vs-leads`'s rule `quote_ready` (Qualified or past it, sized, no live quote; `packages/domain/src/crm/next-best-action.ts`) and a price list in use. The rule is written, whole, by `vs-shared` in `packages/domain/src/sales/ready-to-quote.ts`: import it (mark 7, ruled: written once, in `vs-shared`).
- **Kit:** the list of things to do with one button a row, the filter row.
- An address with a wrong lead still shows not found. `?suggestion=` works as today.

**3. The builder, one for a quote and a dealer's order** (`/quotes/new?company=&lead=`, `/orders/new?company=&dealer=`; S9, S14 to S22, S56). One form, `components/sales-builder/` (new), in place of two copies that have drifted (mark 8, ruled: yes). `components/quotes/quote-builder.tsx` keeps its name and props and becomes a thin caller, because the converters' page (`components/converting/quote-panel.tsx`, `vs-leads`) opens it in place.
- **Adding a line:** one search box, "Add an item or kit by name or code". From two letters it shows at most 8 hits with name, code and price; arrow keys, Enter and Escape work; a hit adds a line and puts the focus in its quantity; the same item again raises that line. The browser no longer holds 500 options, and the silent cut at 500 (`MAX_CHOICES`, `queries/sales/quote-builder.ts:24`) ends for people.
  - **Do not change `loadQuoteBuilder()`'s choices.** The Sizing and Quote agent reads them as its candidates (`packages/domain/src/ai/sizing/read-facts.ts:378`), so a change there changes an agent. The form gets a read of its own (R4) that shares the code.
  - The kit has no search box with suggestions, and `vs-kit`'s brief names none. The lead gives it to `vs-kit`, or this slice builds `components/sales-builder/item-search.tsx` from tokens and reports it (mark 9, ruled: the kit builds it, since four slices ask; do not build one here). `components/catalogue/item-picker.tsx` stays as it is: purchasing and the tax page use it.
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

  Each shows only when `canSend`, `canAccept`, `canRequote` or `canWithdraw` says so; another reader sees who moves it on. **Send again is not possible today:** the machine sends a draft only. Leave it out; the document can be opened and handed over (mark 10, ruled: yes, no Send again).
- **The band:** not sent, "The document is ready. Send it."; sent, "Waits for the customer's answer. It runs out on <date>."; ran out, "This quote ran out. Quote again to give today's prices."; document missing or late, the present sentences.
- **At the right, the total first** (S27): total, valid until, price list, scheme, place of supply. Under it the customer: the name with its link, and Message for a holder of messaging where a chat exists. The page has no phone number today and gets none: calling is on the customer's page and the lead's (mark 11, ruled: yes).
- **Items:** item, quantity, rate, amount. HSN and the GST of each line fold under "HSN and GST of each item" (mark 12, ruled: yes; the fold is the kit's). `components/quotes/quote-tables.tsx` stays exported with its props, since the Agent Inbox draws it (`vs-insight`); the change of look reaches it, so look at `inbox`'s pictures too.
- **What happened:** made (when, by whom), sent (`sent_at`), accepted (when, and how), replaced, withdrawn with the reason, ran out; each from the quote's own columns. **Who sent it and by which way are not on the quote:** they are in the activity log, which only E, G and AC read. Say "Sent" and the day; for a quote sent before `sent_at` existed, the state alone.
- **Questions:** Send (WhatsApp with the reasons it cannot, or handed over) names number, customer, total and valid-until; Record acceptance names the uploaded file and lets the person take another (S26); Quote again says that this quote is kept as replaced and prices are today's (S25); Withdraw asks why.
- **Kit:** header, band, label-and-value list, plain table, More, the question.

**5. Orders** (`/orders`; S2, S6, S8, S49 to S51). It opens on what needs a person and says who moves each order on.
- **Views, in the address:** Needs attention, On the way, Delivered, All, with counts. `/orders?show=held` keeps working: it opens Needs attention with the filter Held for credit on, and shows the same orders as the count on Home. The old `?show=<state>` addresses open All with that state.
- **Needs attention** is, for every reader alike (mark 13, ruled: yes): an order not confirmed yet, held or not; a confirmed or partly delivered order with a line that waits for stock (`qty_backordered`), one whose payment before dispatch or loan still stops it, or one with a dispatch that is ready and has not left. Everything else that is confirmed is **On the way**; **Delivered** is delivered, invoiced and closed. Cancelled orders are in All.
- **What it waits for,** one badge and one line, the first that holds of: credit decision (An Executive decides); to be confirmed (the salesperson confirms); payment (Accounts records it); loan (the salesperson follows it up); stock (the store orders it); ready to leave (the store sends it). **Never an amount, a lender or a reference:** the payment and the loan come from `app.order_dispatch_payment_gate()` and `app.order_loan_gate()`, which answer yes or no to every reader of the order.
- **Since** is the time the order entered that wait where a column holds it: `credit_held_at`, `state_changed_at`, the dispatch's `state_changed_at`. For stock, payment and loan it is the confirmation's day, and says "Confirmed" (mark 14, ruled: yes).
- **Columns:** customer with number; what it waits for; since; total. Filters: search "Customer or order number", who made it, held for credit.
- **New dealer order** (**new** from here; S33) opens `/orders/new` with no dealer: a search over the dealers the person may order for, each with town and price list, then point 3. `accounts.type = 'dealer'` with `crm.account.read`; a dealer with no price list says so there.
- **IM reads no leads.** Border 33 replaces what stood here: `fu-orders-without-prices` lets them open every order of their companies without its prices, and every new read of an order keeps that rule. They see every view and its count, and never a rate, amount, total, limit or anything one could be worked out from.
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
- **At the right:** total; for `finance.read` also paid and still to pay; for a dealer's order the credit box of point 3 (the same read) while it is a draft. PM and SM have no `finance.read` and see the total alone; IM sees no amount at all (border 33).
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
- **R6 is a new definer,** `app.dealer_order_credit(entity, account)`: for a person who holds `sales.order.create` over that dealer (`app.scope_ok('crm.account.read', …)` with the create grant), in a company of the request. It returns the limit, credit days, what they owe with confirmed orders, and the oldest unpaid invoice's number and date. That is what the held order already tells the same people, asked a step earlier. `creditStanding()` adds the order, so the box and the confirmation can never disagree. It calls the body of `app.dealer_credit_position()`, never a second copy of the rule. **It is a new right to see a dealer's credit figures** (mark 15 and question 3: advice yes, since the same people read it a step later, once the order is held; **the owner's to confirm**, and built by the advice until they do). If it is refused, the box shows no figure: only "This order may be held for credit".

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

## Edges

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
| Paid, for the store | needs `finance.read` | the total alone |
| Kavita's quotes in several companies | a caller works in the companies of the request | as the top bar says |

**New functions of the drawing built here:** who a quote is for, the item search, the running total, the credit box before an order, choosing a dealer from Orders, what an order waits for, an order's history. **None is a new command.**

**Findings not answered here:** S10's rule stays as `fu-sales-truth` leaves it; S34's saved views on Quotes and Orders are left out (point 1); S58 is `vs-kit`'s tick box. The fix slices answered S1 to S4 and S11.

### Files owned
- `apps/web/src/app/(bos)/quotes/**`, `apps/web/src/app/(bos)/orders/**`
- `components/quotes/**`, `components/sales-builder/**` (new); in `components/orders`: `orders-screen`, `order-screen`, `order-builder` and their tests
- the parts only the order's page shows: `components/finance/{order-payments-panel,order-reminders-panel,payment-dialogs,rows-table}.tsx`, `components/dispatch/{order-dispatches,make-dispatch}.tsx`, `components/returns/order-returns.tsx`, `components/loans/order-loan-panel.tsx`, `components/inventory/{reservations-panel,availability}.tsx`
- `screens/{quotes,orders,order-filter}.ts`, `actions/{quotes,orders}.ts`
- `packages/domain/src/queries/sales/{list-quotes,list-orders,order-dto,quote-dto,order-facts}.ts` and new files beside them; `sales/ready-to-quote.ts` (new); one migration; their contracts and tests; `tests/spike/{quotes,orders}-explain.ts`
- `e2e/{quotes,orders}.spec.ts` with `setup/{quotes,orders}.ts`; the words under `quotes`, `orders` and `holds.availability`; `help/{quotes,orders}.md`

**Where the parts meet, and with the others.** Each adds or changes only its own lines:

| File | Who else | Rule |
|---|---|---|
| `messages/en.json`, `i18n/client-namespaces.ts`, `packages/domain/src/index.ts`, the reader-parity list, `screens/contract-values-by-area`, `e2e/setup/seed.ts` | every area | own keys and lines only |
| `components/quotes/quote-builder.tsx` | `vs-leads` (`quote-panel.tsx`) | here; name and props kept |
| `components/quotes/{quote-tables,sizing-summary}.tsx` | `vs-insight` (`quote-suggestion-panel.tsx`, which its brief claims and `vs-settings` gives to us: theirs) | here; name and props kept |
| `components/inventory/reservations-panel.tsx` | `vs-stock` moves its `ChangeDialog` to a file of its own, its only edit | part 1 |
| `components/finance/rows-table.tsx` | `vs-settings` (payment terms) | part 1; props kept, as `vs-money` proposes |
| `components/dispatch/dispatch-table.tsx`, `components/returns/return-table.tsx` | `vs-stock` owns them, and keeps names and props | used as they are |
| `components/projects/start-project.tsx` | `vs-projects` owns it | used as it is |
| `components/dispatch/dispatch-gates.tsx` (`OrderDispatchChecks` stands on the order), `actions/reservations.ts` (`previewLineAvailability`) | `vs-stock` owns both | used as they are; ask it to keep the names and props |
| the `holds` words | `vs-stock` (the item's stock page) | part 1: `holds.availability`; a changed sentence of `holds.reservations` is told to `vs-stock` |
| `reservations`, `returns`, `dispatch-gates` and `loans` specs | `vs-stock`, `vs-settings` | part 1 mends only the steps on the order's page |
| `queries/home/home.ts` | `vs-home` | read only; if R14 shares a function with `homeCredit()`, it moves to `queries/sales/dealer-credit.ts` and Home imports it |
| `components/screens/list-failure.test.tsx` | `vs-leads`, `vs-stock` | own cases only |

### The borders that name this area
From [visual-borders](visual-borders.md#1-borders), read on 23-12-2026; each holds over this page.
- **1** `vs-shared` has `ready-to-quote.ts`, `use-held.ts`, the open leads and the picture viewer: import them.
- **4** `quote-suggestion-panel.tsx` is `assistants`'. **5** `dispatch-gates.tsx` and its actions are `stock`'s; its name and props stay. **6** `reservations-panel.tsx` is ours, and `stock` only moves `ChangeDialog` out; `actions/reservations.ts` is `stock`'s.
- **15** `rows-table.tsx`: `money` first, then this slice, then `settings`. **19** The buttons that open a paper take `print`'s names ("Open the quotation"), in our screens.
- **21** The loan dialogs, their actions and `queries/crm/loans.ts` are `customers`'; the order's panel is ours and uses the dialogs, so their props stay. **23** `actions/finance.ts` is ours. **25** In the shared message groups change only the keys these files read. **26** The help files `quotes.md` and `orders.md` are ours.
- **30** The form header that stays, with a count of changes, and the bar at the foot are `shell`'s. **33** `fu-orders-without-prices` comes first, and shapes the lists and the order's page.
- **Section 3:** the held orders' index and their top three are `home`'s, the lists and counts ours; `companyPaperGaps()` is `fu-papers`'; `app.customer_search_ranked()` is `fu-shell-search`'s, and nobody writes another; the function of a dealer against the limit is `prices`', the definer `app.dealer_order_credit` ours.
- **Journeys:** ours are `quotes` (with `shell`) and `orders` (with `prices`); the others belong to their area, and this slice changes only the steps on its own screens, taking the file as `main` has it.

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
- **Nothing serious on one press:** release, cancel, withdraw and quote again each ask, and the button names what happens.
- **Old addresses:** `/orders?show=held`, `/orders?show=<state>`, `#order-loan`, `/quotes/new?…&suggestion=`.
- **By keyboard and by voice reader:** the item search, focus after add and remove, the total announced, not once a letter.
- **Nothing invented** from the drawing: names, prices, tax shares, five days, limits.
- The ten points of `visual-build.md` for every screen and role, with each difference from the drawing named.

### Questions for the lead
- **2.** **Ruled: a day, the notice's own window; the owner may still change it.** **Follow up: a day or more?** 24 hours is the notice window for quotes that run out, and Home's. Five days, as drawn, would be the owner's number and one change for the notice, Home and this view together.
- **3.** **Mark 15: built by the advice, yes; the owner's to confirm.** **May the people who make a dealer's order see the limit and what the dealer owes before it is made?** Today they see it only once the order is held.
- **4.** **Mark 9: the kit.** **Who builds the search box with suggestions?** `vs-kit` if it can take one more part; purchasing would use it too.
- **5.** **Marks 1 and 3: yes.** **The split, the name `vs-prices`, and Tier A for both:** part 1 for R6 and reads across companies; part 2 for reads across companies over credit and prices.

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

### 23-12-2026, seat 9: the early check of part 1 (in the cloud, worktree `vs-sales`)
Built: the definer, the reads and their tests, with their plans. No screen, no command, no copy. Skills loaded: none; the brief names none for these reads.

**What was built, a commit each**
| Point | Read or function | Where |
|---|---|---|
| R6 | `app.dealer_order_credit()`, sharing `app.dealer_credit_figures()` with `app.dealer_credit_position()`; `readDealerOrderCredit()`; `previewSalesOrder()` answers `credit` | the migration `dealer_order_credit_rls`; `queries/sales/order-credit.ts` |
| R1, R2 | `listQuoteView()`: five views with their counts | `queries/sales/quote-views.ts` |
| R7, R8 | `listOrderView()`: four views with their counts, what each order waits for and since when | `queries/sales/order-views.ts` |
| R3 | `listQuoteLeads()`: ready, and something missing | `queries/sales/quote-leads.ts` |
| R4, R5 | `loadQuoteForm()`, `searchQuoteItems()`, `loadSalesOrderForm()`, `searchOrderItems()` | `queries/sales/{quote-builder,order-facts,price-choices}.ts` |
| R9 | `readOrderHistory()`, `readOrderPaid()`, `readOrderPapers()` | `queries/sales/{order-record,order-readers}.ts` |

Shared by the views: `queries/sales/{customer-matches,view-parts}.ts`. Contracts: `dto/{quote,quote-lead,sales-order,order-record}.ts`. DATABASE and SECURITY name the definer. Imported and not written again: `quoteReadinessOf()`, `app.customer_search_ranked()`, `readAcrossCompanies()`.

**Tests added: 55.** `dealer-order-credit` 11, `order-credit` (unit) 5, `orders` 4, `quotes` 6, `quote-views` 7, `order-views` 8, `quote-readiness` 5, `order-record` 9; the grants list, and `reader-parity` holds each new read on both pools.

**Plans**, `EXPLAIN (ANALYZE)` under `app_user` with row security on, local Postgres 17 (execution time):
| Read | Volume | Result |
|---|---|---|
| Quote views | 20,000 quotes | E 0.3 to 29 ms a view, counts 56 ms; LC 0.3 to 10.5 ms, counts 10 ms; 200 customers found 6 ms |
| Order views | 20,000 orders, 1,600 to send, both gates | E Needs attention 27, On the way 106, counts 135 ms; a team lead 24, 185, 190 ms; LC 32, 26, 21 ms; Delivered, All and Held 6 to 14 ms. The target is 200 ms: a team lead is near it |
| Leads for a quote | 50,000 leads | the whole read, middle of 20 runs: E 66, G 57, TL 54, LC 74 ms (target 100 ms) |
| Priced items | 5,000 on one list | 5 to 6 ms for a part of a name or code, 13 ms when all match; kits 0.1 ms |
| One order | one row by its key | history 1.8, paid 0.2, papers 4 ms |

Kept in `tests/spike/{quotes,orders,open-leads,catalogue}-explain.ts`. Each removes its rows; `catalogue-explain.ts` keeps its 5,000 items archived, as before.

**Checks**
All through the lock, on the final code; only this report changed after them.
- `pnpm test:security`, in full, 32 minutes: db 118 files, 3,858 passed; domain 197 files, 3,119 passed; web 75 files, 863 passed and 3 skipped (none of them this slice's); 4 tasks of 4. It ran on 54332, where the migrations, the seed, single test files and the four plan scripts had run before it: not on a fresh database.
- `pnpm typecheck`: 12 of 12. `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`: clean. `pnpm db:docs` and `machines:docs`: nothing left to write.
- Unit tests, all packages: domain 4,404, contracts 382, db 240 and web 2,756 passed (1 skipped), and every other package green **but `@shakti/ui`: 2 failed, 251 passed**, both in `cn-classes.test.ts` over the class `brightness-94`. This slice changes nothing in `packages/ui` or `apps/web`: the merged state of the line (`e7da7ae98`) has it, and `e77d556f6`, on `main`, teaches the table that class. Not taken in here and not tried here.
- `check-doc-links.py`: bad 0. Before this report it named one orphan, `docs/runs/phase7/vs-kit.md`, which this slice did not write.

**The owner's to confirm, built by the lead's advice**
- Mark 15: whoever may make a dealer's order reads the dealer's limit and dues before it is made. This is a new right. If the answer is no, `app.dealer_order_credit()` and `credit` in the preview go, and nothing else.
- Question 2: Follow up starts a day before a quote runs out, the notice's own window. Question 1 (Retail) went to [vs-prices](vs-prices.md); nothing here rests on it.

**Questions for the lead**
1. `app.order_dispatch_payment_gate()` refuses SM and CC, where the brief says it answers every reader. No right was widened: their page says `paymentsKnown: false`, and an order waiting for a payment shows its next wait or stands under On the way. May they be told yes or no, without an amount?
2. Border 33: see below. The Inventory Manager's views, counts and history need definers of their own once that branch is in.

**Border 33 is not held.** `fix/fu-orders-without-prices` was last looked at on `a7b950f7c` (21:26 UTC). Its fixes are written up in its run file, but the commit that adds them says the suite and the journeys are still to run, and no `report: fu-orders-without-prices fixes` was pushed. So it was not merged. Its rule is kept by refusal: the Inventory Manager gets `forbidden` from `listOrderView()` and from the three reads of R9, and no figure from R6. Once it is in, their views, counts and history come from definers on `app.order_dispatcher_entities()`, with no total.

**Taking it, or `main`, in needs a fresh database.** Both now have a migration 0451 of their own, and that branch runs to 0454, so this slice's one migration moves after the last of them, with a later journal time; 54332 has it applied at its old place. A trial merge with that branch conflicts in the journal, the 0451 snapshot, `docs/data/erd.md`, `packages/domain/src/index.ts`, `reader-parity.test.ts` and `orders-explain.ts`.

**Decisions the brief did not settle**
- R6: a dealer out of reach, archived, of another company, or no dealer at all gives no row, so nothing tells them apart. Accounts and the Inventory Manager get none through it.
- Quote views: soonest to run out first in the open views, newest first in Accepted and All, so in Follow up those that ran out come first. The search also finds a village, and a phone by its last four digits or more. A quote or an order of a customer the reader no longer reads is neither listed nor counted.
- Order views: Delivered is dispatched, invoiced and closed. A refused loan that is not waived still waits for the loan. The loan gate is asked only of orders with a loan.
- Leads for a quote: each read looks at the 200 leads changed last whose quote is due, shows 25 of each kind and says when there are more. The limit of 90 days was not needed.
- The searches: the customer's price list is worked out on the server each time, never taken from the page. Kits are offered exactly where a kit line is taken. `quote-builder.ts` was split inside so that the form and the builder share one body; what `loadQuoteBuilder()` answers is unchanged, and its tests and the sizing agent's pass untouched.
- History: only what the order's rows keep, with no amount. A hold later lifted by the confirmation is not in it, and a dispatch, a return and a cancellation have no person, since their rows name none. A return shows only to a reader of the company's stock.
- Still to pay leaves out payments waived or cancelled. Papers lists a file only when it is ready and the reader may open it.
- The migration's file is numbered after 0450 as told; the journal's own index runs on without a gap, since the migrator needs that.

**Not done:** every screen, journey and picture, which wait for `vs-shell`.

### 24-12-2026, the lead's answers to the early check

Read, and very good. **1:** yes: whoever reads an order is told that a payment is awaited, never how much; build it for the Store Manager and the cold caller by the gate's own answer, yes or no, in this area's next lane. **2:** border 33 is on the merge line with migrations 0453 and 0454; the Inventory Manager's views, counts and history are built on `app.order_dispatcher_entities()` once it is on `main`, with no total. **Mark 15** (whoever may make a dealer's order reads the dealer's limit and dues before it is made) is asked of the owner today, with the advice yes; it stays built meanwhile. Every decision the brief did not settle stands. The screens wait for `vs-shell`.

### 24-12-2026, seat 18, lane 856: what the branch held, against the brief
Read before anything was changed: every commit between the early check and `d7092bf64`. Two seats' work, with no report of its own. Everything below was read in the code; nothing had been run by this lane yet.

| Point | On the branch | Still to do |
|---|---|---|
| The lead's answer 1: a payment is awaited, yes or no | done: migration 0456, `readOrderWait()`, the gate for every reader of the order, its tests | moves after `vs-shell`'s migrations |
| The lead's answer 2: the Inventory Manager's views, counts and history | done: `listOrderViewWithoutPrices()`, `readOrderHistoryWithoutPrices()`, on the dispatcher's definers, with no total | the same |
| 1 Quotes | the list, five views with counts, search, maker, order, empty and failed | the pages were never run: the pictures beside the drawing, the phone, much and little |
| 2 Who a quote is for | both groups, the step for each gap | the same |
| 3 The builder | one form, `components/sales-builder/`; the item search is the kit's; the total from the server; the credit box | a refusal at its own line; the pictures; the weight |
| 4 A quote | header, band, facts, items, what happened, the four questions | the pictures of its five states |
| 5 Orders | four views, what each waits for, since when, `?show=held`, without prices | the pictures |
| 6 An order | header, band, five views, the side, the loan link | a reader with neither payments nor loan has an empty Payments view: to be looked at |
| 7 Shared parts, help | the lines are one part; `help/quotes.md`, `help/orders.md` | the guides checked once more |
| Journeys | `quotes`, `orders` and twelve other specs changed, as `wip` commits | **none was run**; the order held, confirmed and each of its views have no picture; the store's view of an order; a list that fails and comes back |
| The frame | an earlier `vs-shell` (`739783873`) | `bfd94f74e`: `useSayError()` and `useErrorWords()`, the leave guard's new form, the smaller room for scripts |

### 24-12-2026, the owner: mark 15 is yes

Whoever may make a dealer's order (`sales.order.create`) sees that dealer's credit limit and what they owe before making it, for that dealer and on that page; nothing else of the money area opens to them. SECURITY says so, and a test by role holds it.

### 24-12-2026, seat 18, lane 856: the screens and the journeys of part 1 (in the cloud, worktree `vs-sales`)
Built: points 1 to 7. Skills loaded: none; the brief names none for this part.

**What was built**
| Point | Where |
|---|---|
| 1 Quotes | `(bos)/quotes/page.tsx`, `components/quotes/quotes-list.tsx`, `screens/quote-list.ts` |
| 2 Who a quote is for | `(bos)/quotes/new`, `components/quotes/quote-leads.tsx` |
| 3 The builder | `components/sales-builder/**`; its callers `components/quotes/{quote-form,quote-builder}.tsx` and `components/orders/{order-form,order-dealers}.tsx` |
| 4 A quote | `components/quotes/quote-screen.tsx`, `screens/quote-record.ts` |
| 5 Orders | `(bos)/orders/page.tsx`, `components/orders/orders-list.tsx`, `screens/order-list.ts` |
| 6 An order | `(bos)/orders/[entityId]/[orderId]`, `components/orders/order-*.tsx`, `loan-link.tsx`, `items-to-pack.tsx`; the payments, proformas, reminders and held stock in the kit's table; `screens/order-record.ts` |
| 7 Shared | `components/sales-lists/**`, `help/{quotes,orders}.md`, the words in `messages/en.json` |

**The lead's two answers and the owner's** are built: whoever reads an order is told a payment is awaited, yes or no; the Inventory Manager's views, counts and history run on the dispatcher's definers with no total (migration `order_views_without_prices_rls`); mark 15 is held by role in `packages/db/tests/security/dealer-order-credit.test.ts` and said in SECURITY §3.2.

**Decisions the brief did not settle**
- A draft's Payments view is hidden unless a loan exists, as the brief says. A loan could then not be recorded before the order is confirmed, so "Record a loan" stands under More on a draft, for whoever may record one.
- On a phone a list is short rows (name, amount at the right, two lines under them), as the drawing has it, and not the kit's labelled cards. The kit has no such part: ours is `components/sales-lists/short-rows.tsx`.
- An order's payments name their share under the payment and the day under the rule, a proforma its day and maker under the number, a held item its hub and bin under the name: with the order's own column beside them the tables did not fit at 1,280 px, and a button lay over the total. A row has one button; Cancel proforma is under More.
- The band's button to a view goes while that view is open.
- `rows-table.tsx` keeps its props; Settings, Payment terms draws it too, so its table changes look with it (`vs-settings`).

**What differs from the drawing**, beside the table "What the drawing shows and the product cannot do"
- "Ran out" stands where the drawing has "Expired"; central and state GST are lines of their own; amounts keep their paise; the button is "Open the quotation" (border 19).
- A refusal stands in the total's box and the band, not at its line: no domain error names a line.
- A held order's band is purple for whoever can release it, by the kit's rule for a decision; the drawing has it yellow.
- An order has no empty Payments view to draw: everyone who opens an order in full may read its payments or its loan.

**For the shell and the kit** (nothing changed there)
1. On a phone the bar of a form's page has no line of its own for the total, so Cancel is hidden there and Back is the way out.
2. On a phone the space above the Back link is larger than drawn.
3. The kit has no short-row list for phones (above).
4. The colour of a held order's band (above).
5. `e2e/support/snap.ts` lays a table that holds a changing value out from its heads alone. The kit's column of buttons has a head of one pixel, so in such a picture the button stands outside the table (`order-page-payments`); in the browser it stands in its place.

**Two shared test lists became shorter,** with the coordinator's agreement: `components/shell/page-actions.test.ts` (`orders/order-screen.tsx`, `quotes/quote-screen.tsx`) and `style-rules.test.ts` (`components/quotes`). Both list screens still to convert, and these are converted.

**Plans**, `pnpm --filter @shakti/domain spike:orders`, `EXPLAIN (ANALYZE)` under `app_user` with row security on, 20,000 orders of which 1,600 still to send, on a database the suites and the journeys had used (execution time; the target is 200 ms)
| Read | E | TL | LC | SM | IM, no prices |
|---|---|---|---|---|---|
| Needs attention | 34 | 35 | 37 | 16 | 6 |
| On the way | 158 | 185 | 25 | 14 | 26 |
| Delivered, All, Held for credit | 10 to 19 | 8 to 18 | 9 to 15 | 12 to 16 | 1 to 3 |
| 200 customers found | 8 | 8 | 11 | 6 | |
| The counts of the four views | 165 | **197** | 26 | 12 | 107 |
| Dealers to choose from, by name; 50 found | 10; 1 | 7; 1 | 3; 1 | | |
| Salespeople to choose from | 2 | 0.1 | | | |
| One order: history; paid; papers | 2; 0.2; 5 | | 2; 0.3; 6 | | |

**Open point: a team lead's counts, 197 ms of 200.** The orders are found in some 35 ms; the rest goes to the orders still to send, 1,600 here: the lines of each, and `app.order_dispatch_payment_gate()`, a function asked once for every order that neither stock nor a ready dispatch settled. The time grows with the orders still to send and not with all orders. No cheap way was seen: the gate would have to answer for many orders at once, a definer of its own. The plans of the dealers and of the salespeople are new in the script.

**Checks on this code**
- `pnpm test:security` in full, on a fresh database with the two migrations at 0461 and 0462, before any journey: 4 tasks of 4; db 122 files, 3,918 passed; domain 215 files, 3,507 passed; web 80 files, 914 passed and 3 skipped. **It was not run again after the last changes:** those are to screens, words, help and journeys, and in `packages/domain` to the form of two reads (`order-views.ts`, `salespeople.ts`), whose own tests were run again.
- Typecheck of `web` and `@shakti/domain`; unit tests of `web` 3,265 passed, 1 skipped, and its component and message tests again after the last change; domain 4,442, contracts 382 and db 242 passed before it.
- `pnpm build`, and every page inside its script limit, none raised: an order 211.2 of 212 kB, a quote 194.9 of 208, `/quotes` 189.2 of 192, `/orders` 188.0 of 193, the two forms 182.8 of 191 and 190. The builder's own part comes with the form.
- `pnpm lint` over the whole repository, `pnpm format:check`, `pnpm copy-lint`: clean. `check-doc-links.py`: bad 1, in `fu-label-files.md`, another slice's file that came with `vs-shell`.
- `feat/vs-shell` is taken in at `6c1708547` ("report: vs-shell pictures").

**Journeys on a fresh database, one project a database**
| Project | Specs | Result |
|---|---|---|
| Computer, light | `quotes`, `orders`, `sales-start` | 38 passed |
| | `collections`, `converting`, `customers`, `dispatch-gates`, `dispatch`, `finance`, `loans`, `orders-without-prices` | 64 passed |
| | `projects`, `reservations`, `returns`, `sizing-agent`, `uat`, `whatsapp-quotes` | 47 passed |
| | `shell`, `leave-guard` | 76 passed, 10 skipped, 2 failed: the frame's journey looked for an order's number as the page's title, which is now the customer (points 4 and 6). Mended; "changing company" again, 24 passed |
| | `reconciliation`, `job-costs`, `margins`, `incentives`, `error-words`, outside the list but near an order's page | 45 passed. `reconciliation` was mended before its run: the same title, and the payments now stand in the Payments view |
| Computer, dark | `quotes`, `orders`, `sales-start` | 38 passed |
| | the first eight of the fourteen, as above | 64 passed |
| | the other six and `reconciliation` | 50 passed |
| Phone | `quotes`, `orders`, `sales-start` | 38 passed |
| | the first eight of the fourteen, as above | 64 passed |
| | the other six and `reconciliation` | 50 passed |

The sign-ins of the set-up are in every count. The five failures of the used database passed at the first try, `returns` among them, and none needed a second one.

`order-views.test.ts` on the same database, before the seed: 12 of 12. Its searched customers now have a name no other data holds, and the two cases that read every view to its end have time for a used database.

**The screens beside the drawing,** each looked at on a computer and a phone, in light and dark
| Screen | States looked at |
|---|---|
| Quotes | follow up, every quote, little, nothing found, nothing to follow up, a list that did not load (its unit test alone) |
| Who a quote is for | both groups, a search that finds |
| The builder, a quote | empty, filled, the search open, a quantity missing, a refusal, no signal |
| A quote | not sent, ready, sent, accepted, ran out, replaced, withdrawn; More; the questions before sending and accepting |
| Orders | needs attention, on the way, delivered, all, held, nothing found; the Store Manager's and the Inventory Manager's |
| Who an order is for, and its form | the dealers, empty, over the limit |
| An order | not confirmed, held, confirmed, sent, cancelled; its five views; the questions before a release and a cancel; without money and without prices |

**Scores, by the ten points of `visual-build.md`, given by the builder; the review gives its own**
| Point | Score | What keeps it from 10 |
|---|---|---|
| 1 Tokens and shared parts only | 9 | the phone's short rows are ours, since the kit has none |
| 2 The one layout of its kind | 10 | |
| 3 One place for actions, one main action, nothing serious on one press | 9 | a draft whose credit is in order again shows both Confirm the order and Release the hold |
| 4 Reached from the menu, with the way back | 10 | |
| 5 Plain words; empty, loading and failed states drawn and seen | 9 | a list that did not load has a unit test and no picture |
| 6 axe clean, WCAG 2.2 AA | 9 | axe finds nothing in the journeys; no screen reader was listened to |
| 7 Weight and Lighthouse | 8 | an order's page has 0.8 kB left of 212; Lighthouse was not run here |
| 8 Journeys with pictures looked at | 9 | the pictures were made outside the Linux image, and `order-page-payments` shows a button cut by the picture's own layout |
| 9 Beside the drawing, every difference named | 9 | a phone's form has no Cancel beside its total |
| 10 The design critique | see below | |

| Screen | Critique | What keeps it from 10 |
|---|---|---|
| Quotes | 9 | on a phone the third filter must be found by sliding the row |
| Who a quote is for | 9 | a long list of what is missing pushes nothing up by worth, only by date |
| The builder, both forms | 9 | a refusal is not at its line, since no error names one; the notice on missing company details stands before the items |
| A quote | 9 | on a phone the two buttons are set a little tighter to keep to one line |
| Orders | 9 | the reason and the person who moves it on take two lines a row |
| Who an order is for | 9 | a dealer whose price list is not in use says so, and the button to make the order stays |
| An order | 9 | on a phone the fifth view is partly out of sight; the payments, proformas, reminders and loan make one long view |

**Open points**
1. **What a person read is what happens** (the lead's note below): the release of a credit hold and the cancelling of an order do not send what the person saw. For this slice's fix round, on `fix/fu-read-then-done`; not built here.
2. **The two migrations, 0461 and 0462, move again at integration:** `feat/vs-shell` and `main` have gone on since, with new ones of their own.
3. **A team lead's counts,** 197 ms of the target of 200, with the plans above.
4. **An order's page has 0.8 kB left** of its limit: what is added to it next has to load when it is used.
5. **`e2e/support/snap.ts`** (point 5 for the shell and the kit) leaves a table's button out of a picture; until it is mended the pictures of an order's payments hold that.
6. **The Linux pictures** are to be made at integration: this branch changes no baseline, and the pictures of these screens on `main` show the old ones. New names stand in `quotes`, `orders` and `sales-start`.
7. **Not run here:** Lighthouse, and a screen reader.

### 24-12-2026, the lead: what a person read is what happens

`fix/fu-read-then-done` has looked at every command a person starts (its run file, section 3). High rows of this area: **the release of a credit hold (tried: the debt grew from ₹40,000 to ₹9,00,000 meanwhile), an order cancelled that somebody has just confirmed.** On that branch the commands take `seen` and refuse, with who changed what; the helper comes first (`report: fu-read-then-done helper`). In this slice's fix round the screens send what they showed, keep what was typed, show what changed and ask again. If the round is over before the branch is there, say so in the report and leave it: the last round there does it.

### 24-12-2026, the lead: to seat 20

Understood: the look goes on. Its last commit has the subject `review: vs-sales data verdict`.

### 24-12-2026, the lead: the data's verdict, and the fix round

A verdict to build on: every role, every company, 390 reads and every sum to the paisa. Into this slice's fix round, each with the reviewer's case as its test:

- **2.** What was read is what is made: `sales.order.create` and `sales.quote.create` get the total shown and refuse another, with the new total to read. This goes the way of the shared helper once `fix/fu-read-then-done` is on `main` (its helper's mends are being made); the total is a fact the page shows, so nothing stands against building it now.
- **3 and 4** as already asked, by the same way.
- **5.** The question of a release says today's figure, the box's own; the band names the day of its own.
- **6.** Both tests.
- **7.** The brief holds: the limit and the exposure of a held order go to whoever may read the dealer's credit box or decide a release. Everybody else reads "waits for credit" and no figure. The line in SECURITY is put right with it.
- **1** is the lead's at the merge: whichever of the two gates comes second is written with this slice's three callers.

Seat 1's review of the screens is being written beside this; its findings come into the same round when they stand here. `report: vs-sales fixes`.

### 24-12-2026, the lead: the screens' review, into the same fix round

What the page says is what is stored, or it says that it does not know. S1 to S9 and the low ones now, by the reviewer's fixes, with these words where a choice was left:

- **S1.** A lost answer is not a refusal. The page asks for the document by the press's own key: there, it opens it ("The order was made"); not there, it says so and the next press makes it; no answer to that either, it says "We don't know yet if the order was made" and offers *Look again*, never *Make*. The key lives through a refresh, so a person who reloads is led to the same. The same for a quote, a quote again and every question that makes or ends something here.
- **S2.** After every refusal and every lost answer the record is read again before the page offers anything. One hook does it for this area, and it is written so the other areas can take it (name it in the report); payments and the loan of an order are part of it.
- **S3.** What is not known yet is said as not known, and no main button stands on it.
- **S4.** What was typed stays in the box and is judged as typed; nothing is rounded at the press.
- **S5.** One price in a line, and a word when it changed. **S6.** The lines are held while the document is being made. **S7.** "1,000" is a number.
- **S9.** A kit comes with the switch on.
- **A second quote for a lead** with one not sent yet: the form says so and offers the first, however it was opened.
- **The three rules nothing holds** and the case of `finance.read` get their tests; those a journey asserts need no second one.
- The unnamed differences: the size, its day and the price list on *Who a quote is for*; the contact and *Call* on an order; the counts of the three views, unless a count is dear: then say what it costs.

This and the data's findings make one round: `report: vs-sales fixes`. Seat 1 looks at the screens again, seat 20 at the data.

### 25-12-2026, the lead: the comma is mended in the kit

S4 and S7 (a comma typed as a point, "1,000" as a number) are one fault of the kit's `typedNumber()`, found in Stock as well. `feat/vs-stock` mends `packages/ui/src/number-value.ts` for the whole product: a comma counts only where it groups thousands, any other is refused in words. Do not mend that file here: build the builder's lines on it (what was typed stays in the box, is judged as typed, and nothing is rounded at the press), and take the file from `feat/vs-stock` once `report: vs-stock ready` stands there.

### 25-12-2026, lane 1002: the fix round of part 1 (in the cloud, worktree `vs-sales`, Opus 5.6 at high)

Both reviews are in: the data's findings 2 to 7 and the screens' S1 to S9 with the low ones, by the lead's words. Finding 1 is left for the merge and made no harder. `main` was taken in at 23547e136, since the shared helper of [fu-read-then-done](fu-read-then-done.md) had landed; the slice's migrations are now 0477 and 0478, unchanged. Neither function they redefine (`app.dealer_credit_position()`, `app.order_dispatch_payment_gate()`) has moved on `main` since. This round adds no migration.

#### The data's findings
| # | What was built | Test, and what it said on the old code |
|---|---|---|
| 2 | `sales.order.create` and `sales.quote.create` take `seen.grandTotal` and price in the same transaction; another total is refused with the new one (`src/sales/shown-total.ts`). The form keeps the lines, shows both totals and asks again | `sales-as-read.test.ts`: the reviewer's 67,200.00 and 84,000.00, a changed tax rate, an approval that commits while the press is under way |
| 3 | `sales.credit.release` works the debt out again under the dealer's lock; a larger debt, other terms or another unpaid invoice are refused, a smaller debt passes | the same file: a second order confirmed since, and one still open on a second connection. With the dealer's lock taken out one case fails |
| 4 | `sales.order.cancel` takes the state that was read | the same file, committed and still open |
| 5 | The question says today's figure, the box's own; the band names the day it was held | `order-screen.test.tsx`; the journey of a held order |
| 6 | Both company checks have a test | `order-views.test.ts`, `order-record.test.ts`; with each check taken out 2 and 1 fail |
| 7 | Reason, limit, exposure, invoice and days of a hold are in the answer only for whoever reads the dealer's credit box or decides a release | `sales-as-read.test.ts` by role, with a voice session and an agent |

With `assertAsRead()` made to do nothing and the filter of finding 7 off, 10 of the 11 cases failed.

**Where the hold's figures go otherwise:** nowhere. No route of `/api/v1`, export, notice, print, event or read of an assistant carries them. It is the query that leaves them out, not the policy, and SECURITY §3 now says so.

**Who calls the two commands of finding 2**

| Caller | Shows a total | Rule |
|---|---|---|
| The form of an order, the form of a quote (also inside Converting, and "Change" on a suggestion) | yes | `seen` is required; a person's press without it is refused with `conflict` |
| Approve on a suggestion in the Agent Inbox | only when the card sends it | `ApproveInboxItemInput.seen` is optional. Without it the runner marks the call `approvedAsProposed`, which one place sets |
| The Sizing agent when it is Automatic | nobody reads one | an agent principal may leave it out |
| Quote again | its question says that today's prices are used | `sales.quote.requote` prices by itself and takes no total |
| An accepted quote, by a person or on WhatsApp | the quote's own | the order is copied from the quote's lines and priced no more |

`/api/v1`, the field app, the voice agent, imports and the shop call neither command. The contract changes: `seen` is required in `CreateSalesOrderInput`, `ReleaseCreditInput` and `CancelSalesOrderInput`, optional in `CreateQuoteInput`, `ApproveInboxItemInput` and `EditInboxItemInput`; `CreditHoldDto.reason` may be null.

#### The screens' findings
| # | What was built |
|---|---|
| S1 | A lost answer is looked for by the press's own key: there, it opens; not there, the page says so and the next press uses the same key; no answer to that, "We don't know yet if the order was made" and *Look again* alone. The tab keeps the key, so a reload is led to the same. Orders, quotes, approving a suggestion, and every question on the two pages |
| S2 | After each refusal and each lost answer the record is read again before a step is offered, and the page says what it is now, who changed it and when. The payments and the loan of an order are part of it |
| S3 | "Looking at what it waits for" and "We could not read what this order waits for" stand where "Nothing stops this order" stood; neither has a main button |
| S4, S7 | What is typed stays and is judged as typed. "2.5" pieces is refused in words, "1,000" and "1,00,000" are numbers, "2,5" is not. By the rule of the kit, below |
| S5 | A line shows one price, the one its amount is of, and says when it moved since the item was added |
| S6 | The lines are held while the document is made |
| S8 | A view's count is of what its tab opens; `show` goes along only to the views that have it |
| S9 | A kit starts as one job; *Try again* stands only under a lost answer |
| Low | *Release* follows the credit of today; "The first 8 are shown"; minus, box and plus stay on one line at 320 px; a payment's amount leads its row on a phone; a scheme alone asks before it is lost; *Waive* names the amount; a lead with an unsent quote says so and offers it; a dealer's draft is cancelled in words of its own; the total comes first on a phone; size, day and price list on *Who a quote is for*; contact and *Call*; the three counts |

**The hooks for the other areas,** all in `apps/web/src/components/screens`: `RecordWatch` with `RecordNotice` around a record's page and `useRecordCommand()` in place of `useCommand()` (`record-watch.tsx`); `usePress()` for a form that makes something (`use-press.ts`); `useFollowing()` for a record that is answered and read again (`use-following.ts`).

**What the counts cost:** one statement by the order's own index for each page opened (`orderViewSizesQuery`). The counts of the lists' tabs cost a second one only while a filter is on.

**The rules nothing held** each have a test that fails without them: *Load more* keeps the rows, the total that is worked out is dimmed and not read out, a late answer about a document is dropped, and what is paid is not asked for without `finance.read`. To test the first and the third they stand in hooks of their own (`use-paged-rows.ts`, `use-quote-document.ts`).

#### What reaches every command
Kept as small as they can be, each for one finding:
- `idempotency/store.ts`, **S1:** a claim takes a shared advisory lock on its key. A query may only read, and a running call's row is invisible to it; without the lock "still running" would be told as "not made", which is the finding itself. A repeat still waits on the row, as before. `findIdempotentCall()` beside it is new.
- `command/run-command.ts` and `context.ts`, **finding 2:** `approvedAsProposed`, passed as `inImportBatch` is. Nothing else in the runner differs from `main`; the rest of my copy of the helper is gone, and `as-read.ts`, `use-as-read.ts`, `question.tsx`, `changed-facts.tsx` and the masking are `main`'s, word for word.

**The answers to the early check, looked up:** a payment awaited is told to the Store Manager and the cold caller as yes or no (`readOrderWait`, `PAYMENT_WAITS` in `queries/sales/order-views.ts`; the test "say that a payment is awaited to whoever reads the order, and never how much"). They are built.

**S4 and S7 stand on the kit's own rule now.** `report: vs-stock ready` stands on `feat/vs-stock`, so from there came, word for word, `commas.ts`, `number-value.ts` with its test, `choices.test.tsx`, the two lines of the kit's `package.json` and the line of the design system. `number-stepper.tsx`, `controls-gallery.tsx`, `design.spec.ts` and the gallery's sentence came too. Theirs and mine differ in one class of the stepper: at 320 px the plus stays beside the box (`max-w-20 min-w-12 grow basis-12`), and at 200 % text it goes below, as before. The lines of a quote or an order read a number with `withoutCommas()`; my own rule for commas and the stepper's `typed` are gone. A western "123,456" is refused in words now. With the typed text dropped 1 test fails, with every comma dropped 4.

#### Found by the journeys and mended
- An early press on a quote whose total was refused said "Read the total first"; it now gives the refusal's own reason.
- While nobody knew if the quote was made, the total was asked for again and put a second red line and *Try again* beside *Look again*. One thing to do is left.
- An order changed meanwhile still said "Refresh the page" under the band that had just read it again.
- Three reads were missing from the lists of the suites (the path of a suggestion's approval, both pools, several companies).
- The stepper held on one line ran 36 px past a phone's edge at 200 % text; the kit's own journey found it.
- On a phone a payment led with "₹0.00 Paid"; the amount leads now.
- `salespeople.test.ts` failed on a database of earlier runs, since the choice stops at 200 people; its people now come first by name.

#### Checks
| Check | Result |
|---|---|
| `pnpm test:security` on `postgres`, made new and empty, before any seed, with every command and migration of the round | db 123 files, 3,982 passed. domain 3,755 passed, 3 failed: the three lists of reads above, mended. Turbo then stopped before web |
| The same again at the end, on the `postgres` the first run had filled | domain 3,755 passed, 3 failed: `salespeople` (mended, passes there now), and `leave-withdrawal` and `inbox-rights`, which this branch does not touch and which pass on a fresh database |
| The suites on a fresh copy of the 478 migrations, with the last domain code | domain 223 files, 3,758 passed; web 84 files, 1,004 passed, 3 skipped; db 3,981 of 3,982, the one that needs `pg_cron` passing on `postgres` |
| Unit tests | web 353 files, 3,630 passed, 1 skipped; ui 306; contracts 392; domain 4,551 |
| Typecheck of contracts, db, domain, ui, web; whole `pnpm lint`; `format:check`; `copy-lint` | typecheck, format and copy clean. The whole lint found one fault in the last new test; mended, and `apps/web/src/components`, `packages/ui` and the two changed journeys linted again, clean |
| `pnpm build`; `js-budget` | passed; every page within its budget (139 pages), no limit moved |
| `pnpm db:generate`, `db:docs` | no change |
| `check-doc-links.py` | 1 bad path, in `fu-label-files.md`, another slice's |

**Journeys, each project on a fresh database and seed:** 22 specs, desktop light 207 passed and 3 passed on the second try (the disk of the VM was full in that minute), desktop dark 183, phone 185, none failed. At 320 px light and dark and 400 px dark 50 each. After the kit's number rule came in, the seven specs that use it again: 105 in each project, and 35 at 320 px.

**For the prep:** `main` has moved on by the merge of `vs-home` since it was taken in; Git shows one conflict, in `en.json`, and no migration of its own. `postgres` on 54332 is used up; the whole suite wants it made new. The disk of this VM stood between 0 and 3 GB free: a suite that ran on a full disk wrote half a log and still ended with code 0, so its run was thrown away and made again.

**Plans, at volume** (`EXPLAIN (ANALYZE)`, the orders and the leads spikes; the slowest role of each):

| Read | Time |
|---|---|
| Orders, the views: Needs attention, On the way, Delivered, All | 29.9, 180.7, 11.5, 12.8 ms |
| The counts of the four views | 202.3 ms (Sales Team Lead), 142.8 (Executive), 122.0 without prices |
| Orders held; 200 customers found | 12.7; 11.0 ms |
| The counts beside an order's views (new) | 4.7 ms |
| An order's history, paid sum, papers | 1.7, 0.2, 3.8 ms |
| Who an order is for, 50 dealers | 7.0 ms |

#### Looked at: computer, 400 and 320 px, light and dark
| Screen | Score | What keeps it from 10 |
|---|---|---|
| Quotes | 9 | on a phone the second filter is partly out of sight |
| Who a quote is for | 9 | the same filter; at 320 px a row is six short lines |
| The builder of a quote | 9 | on a phone two notices stand before the first item; a refused total gives its reason twice, above and in the total's own box |
| The form of a dealer's order | 9 | on a phone the credit box is below the lines, though the warning is above them |
| A quote | 9 | on a phone the items begin under the fold |
| Orders | 9 | on a phone the fourth view and the filters slide |
| Who an order is for | 9 | *Make order* stands beside a dealer who has no list. No journey pictures this page; it was opened and looked at by hand |
| An order | 9 | Payments, proformas, reminders and loan are one long view; a cancelled order that changed under the reader has two bands |
| The questions | 8 | cancelling a confirmed order reads as one paragraph of all that could follow, sixteen lines at 320 px. The words are those of `fu-told-before` on `main` and were left; saying only what this order has needs its project and visits in the read |

By the ten points: 1 Tokens and shared parts 9 (the phone's short rows are ours). 2 One layout 10. 3 Actions 9 (*Look again* has the main button's place). 4 Menu and way back 10. 5 Words and states 9 (a list that did not load has a test and no picture). 6 WCAG 9 (axe is clean in every journey; no voice reader was heard). 7 Weight 8 (an order's page 209.1 kB of 212, the payment terms 187.6 of 188; Lighthouse was not run). 8 Journeys 9 (pictures made outside the Linux image). 9 The drawing 9 (a phone's form has no Cancel beside its total). 10 The critique: the table above.

**Linux pictures to make at integration,** each in the three projects:
- New, of this round: `quote-builder-unsure`, `quote-builder-unsent`, `order-page-changed`, `order-release-question`, `order-cancel-question`.
- New, of part 1: `quote-start`, `quote-builder-filled`, `-error`, `-refused`, `-offline`, `quote-page-sent`, `-withdrawn`, `-replaced`, `-ran-out`, `-accepted`, `quote-send-question`, `quote-accept-question`, `quotes-follow-up`, `quotes-follow-up-empty`, `order-builder-held`, `order-page-held`, `-items`, `-dispatch`, `-payments`, `-papers`, `-history`.
- To remake: `quotes-list`, `quote-builder`, `quote-page`, `quote-send-dialog`, `orders-list`, `order-builder`, `order-page`, `order-without-prices`, `order-loan-paid-out`, `finance-order-payments-accounts`, `finance-order-payments-converter`, `collections-order-reminders`, `reservations-order-holds`, `reservations-converter-lines`, `sizing-suggestion-builder`, `sizing-suggestion-card`.

#### Open, for the lead
1. **Approve in the Agent Inbox** does not send the total its card shows. The card is `vs-insight`'s: `approveSuggestion` wants `seen: { grandTotal }`, which the contract takes already. Until then the runner's typed rule holds.
2. **After a release** the next confirmation passes once, whatever the debt is by then. The release is of the debt that was read; the confirmation asks nothing. This is the rule on `main` and a decision, so it is left.
3. **`sales.dealer_terms.set` and `sales.dealer_outstanding.record`** do not take the dealer's lock, so a limit changed in the same moment is not waited for. They are `vs-prices`'s.
4. **Accounts read no figures** on the order's own page by finding 7, while the brief's checklist names whoever holds `sales.credit.write` as well: a question.
5. **Not in this round,** of the rows of [fu-read-then-done](fu-read-then-done.md): `sales.quote.accept`, `.withdraw` and `.send`, `crm.loan.reject`, `crm.account.tier.set`.
6. `readOrderContact` is close to the visit's contact read in `project-visits.ts`; one of the two could serve both.
7. **The question that cancels a confirmed order** (the 8 above): shorten it to what the order has, or keep the words agreed with `fu-told-before`?
8. The checks of a dispatch share a file with the certificate dialog, about 15 kB on each order's page: a cut for `vs-stock`.

`SalesOrderReasonInput` is gone, since nothing used it. Skills loaded: none; the brief names none.

### 25-12-2026, the lead: seat 10's check, ruled

**All twelve before the merge,** N1 to N4 and N10 each with a test that fails without it, and a journey for the two that block: a closed tab, and the press after *Look again*.

- **N1:** the form names every order of this dealer in this company that is not confirmed yet, made by anybody the reader may see, with its number, day and total, and the way to open it. Making another stays possible, knowingly.
- **N2:** one owner of the doubt. Whoever settles it (the press, *Look again*, a reload) settles it for the button too: found or none, the old key is spent, and the next press is a press of its own. No sentence says that something was done unless the answer belongs to this press. The stale red line goes with it.
- **N3:** a second look a moment later before "nothing was saved" is said. Where an earlier press is opened in place of this one, the page says so and names what differs: *Your earlier order of 2 had been made. This page shows it.*
- **N4:** an answer is told only when every company in it, however deep, is one of the request. Held by a test over all commands, not a list of 25.
- **N6:** the person's id is part of the name, and nothing of the last person is read.
- **N8:** words of its own: it may be saved already, and where to look.
- **The typed reason** of a question whose answer was lost is kept while nobody knows, as in *Cancel a proforma*.
- **Start project and Make a dispatch** move to the same way (`usePress()`); for the dispatch take only the button's part, since `feat/vs-stock` owns the screen.

Seat 2 looks at the data beside this (lane 1113): read its findings before you report; medium and worse join this list. The screens this area scored under 9 are scored again by whoever checks. `main` is not taken in yet: the lead says when.

### 25-12-2026, the lead: seat 2's look at the data, into the same round

D1, D2 and D3 as proposed, each with its case. Of the word for the join: **SECURITY's sentence gives the rule.** Why an order is held is told to those who may see the dealer's credit or release it; everybody else who reads the order reads that it waits, and for whom. `homeHeldOrders()` on `main` follows at this slice's join, with its test by role.

When N1 to N12 and D1 to D3 are in: take in `origin/join/two` by one merge commit, this slice's migrations behind its last one; its copy of the prices' dealer-credit migration falls away (0482 there). The gate and its three callers meet `feat/vs-stock`'s `app.order_payment_gate_now()` when Stock stands on `join/two`: look whether it does before you begin the join. Then the whole checks and `report: vs-sales ready`.

### 25-12-2026, the lead: from the walk through the joined product

Seat 1 walked all areas as the people of the group will ([joined-walk](https://github.com/techaust/shakti_prime/blob/review/joined-walk/docs/runs/phase7/joined-walk.md) on `review/joined-walk`, and in `join/two` when you take it in). Into this round, each with its case:
- **W30:** a held order’s sentence is of today’s figures, on the order, on Home and on Dealer credit alike; an order the dues have brought inside its limit says so and offers what comes next.
- **W33:** *New dealer order* stands on Orders, and the form shows what is left of the dealer’s limit before the press.
- **W34:** the question of a cancellation says what **this** order has (one pump held, a visit tomorrow at 10:00, a customer to be called) and nothing of what it has not; on a phone with twice the text the reason and the buttons are in reach.
- **W5:** a sizing without a pump says that a quote needs one, and not that the pump cannot lift the water.
Who is told of what (W7, W9, W14, W32, W35) is `fix/fu-next-person`’s.

### 25-12-2026, seat 18, lane 1123: the role fix (in the cloud, worktree `vs-sales`, Opus 5.6 at high)

The lead's list is in: N1 to N12, D1 to D3, the typed reason, *Start project* and *Make a dispatch*, Home's held orders, W5, W30, W33 and W34. `origin/join/two` was taken in once, at **`b74a84a49`** (merge commit `c47e700fb`). Seat 2's findings were read again before this report: nothing medium or worse beyond the list.

#### What was built
| # | What | Test |
|---|---|---|
| N1 | The form of a dealer's order names every order of that dealer in that company that is not confirmed yet and that the reader may see: number, day, total, the way to open it. Another can still be made | `unconfirmed-orders.test.tsx`; the journey of the closed tab (`orders.spec.ts`) |
| N2 | One owner of the doubt: whoever settles it settles it for the button. "Done" is said only of this press, and the red line goes with the doubt | `record-watch.test.tsx`, `use-press.test.ts`; the press after *Look again* (journey) |
| N3 | A second look a moment later before "nothing was saved". An earlier press opened in place of this one is named, with what differs | `use-press.test.ts`; the journey of the late press |
| N4 | A repeated or looked-up answer is refused when any company in it, however deep, is outside the request | `stored-answer.test.ts`, over every command of the registry |
| N5 | The builders split into two columns only where there is room | measured, below |
| N6 | The person's id is part of the name a press is kept under | `use-press.test.ts` |
| N7 | A *Quote again* that was found is spent | with N2 |
| N8 | Leaving while nobody knows has its own words | none of its own |
| N9 | The amount goes below before the number box gets too narrow | measured, below |
| N10 | A suggestion already decided opens with what became of it, the quote and the lead | `suggestion-decided.test.tsx`; the journey in `sizing-agent.spec.ts` |
| N11 | Name, dates and totals keep inside 320 px with the font at 32 px | measured, below |
| N12 | A wait that is not known is said as not known | `order-views` and `order-screen` tests |
| D1 | Whoever decides a release reads its figures without the right to make orders (migration `0500_credit_release_position`) | `sales-as-read.test.ts` |
| D2 | A page from before this version is told to refresh | `support.test.ts` |
| D3 | A dispatcher of another company gets null from the payment gate | `finance.test.ts` (db) |
| Home | `homeHeldOrders()` gives the reason by SECURITY's sentence | `home-day.test.ts`, by role |
| W30 | The order, Home and Dealer credit speak from today's figures. An order the dues brought inside its limit says so and offers *Confirm the order* | `sales-as-read`, `home-day`, `dealer-standings`; `order-screen`, `dealer-parts`, `waiting` |
| W5 | A sizing with no pump chosen says that a quote needs one | `quote-readiness`, `sizing.test.tsx` |
| W33 | *New dealer order* stands on Orders, and the form shows what is left of the limit; both stood already | an assertion in `orders.spec.ts` |
| W34 | The cancel question says what this order has: the stock held, the project, the visit with its hour, whether the customer is told | `order-cancel-ends.test.ts`, `cancel-ends.test.tsx`, and `projects.test.ts`, which holds the question's answer to what then happens, for seven kinds of project |

N1 to N4, N10 and D1 to D3 were each seen failing with their mend taken out and put back: N1 in the query (3 tests) and in its journey, N2 (3), N3 (2), N4 (1), N10 in its journey, D1, D2 and D3 (1 each).

**With large text,** measured with Chromium's font at 32 px, at 1280 and 320 px, on a quote, an order, a draft and both forms: nothing is wider than the screen. The look found three faults that are mended here too:
- On a computer the items of a quote and of an order were one letter wide beside the total (N5 named only the builder). The three record pages now split by the room they have (`screens/record-columns.tsx`).
- The buttons of a page's header ran 24 px over the edge (`shell/page.tsx`, one class).
- In the cancel question the words that arrive pushed the reason and the buttons out of sight on a phone. The button in use is kept in view (`cancel-ends.test.tsx`). At 400 px reason and buttons are then in view together; at 320 by 640 px the box and both buttons are, its label partly.

The first two, N5, N8, N9 and N11 have no test of their own: the sizes were measured, the words read.

**The list of commands that are held to what was read** (it came with the join): quote create, order create and cancel, credit release, loan reject, and approve and edit in the Agent Inbox ask for it; quote send, accept and withdraw are refused by their state already. A loan's *Reject* now sends what its form showed. `crm.account.tier.set` waits for `feat/vs-customers`, whose unmerged work holds its dialog.

#### Checks
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 |
| `pnpm lint`, whole repository | clean |
| `format:check`, `copy-lint` | clean |
| Document links | 3 bad, none of this file: `fu-label-files.md` 1, `vs-buying.md` 2 |
| Unit tests | web 4,746, contracts 401, ui 307, db 259, tokens 218, tally-connector 151, voice-agent 72, voice 51, copy-lint 20, domain 4,861 of 4,862: `tax/periods.test.ts` ran over its 5 s in the full run and passed alone |
| Build, `js-budget` | 189 pages within budget, no limit changed: an order 192.4 of 212, a quote 196.4 of 208, the forms 182.1 and 182.2 of 190 and 191, Quotes and Orders 187.3 of 192 and 193, Dealer credit 189.3 of 193, Home 183.3 of 185 |
| `pnpm test:security --continue` on 54332 | **db 4,057 passed; web 1,070 passed, 3 skipped; domain 4,751 passed, 2 failed, 1 unhandled error** |

**The three of the domain suite:**
- `projects.test.ts` read the sentence that W34 replaced. Mended and stricter; the file passes alone, 32 of 32. The whole domain suite was not run again after it.
- `customer-edits.test.ts` ("puts back no GSTIN…") fails here still, alone too: its invented GSTIN has a wrong check digit, which is checked since the join. **Not mended here:** `join/two` has the mend since.
- `opportunity.test.ts` left a refusal unheard once and passed when its file ran again. `join/two` has a mend for that too.

**Journeys.** The projects ran one after another, each on its own database: `e2e/.auth` and the results are fixed folders of the tree. The port was read from each log. 15 files, and in light also `shell` and `leave-guard`.

| Run | Light | Dark | Phone |
|---|---|---|---|
| First, fresh database | 175 passed, 1 failed, 1 passed on its retry | 118 passed | 118 passed |
| Again, after the large-text mends, on databases used once or more | 176 passed, 1 failed | 117 passed, 1 failed | 117 passed, 1 failed |
| `sales-start` alone, after its mend | 34 passed | 34 passed | 34 passed |

- The first failure in light: my journey of a dispatch with a lost answer looked for the wrong sentence. Mended; `dispatch.spec.ts` then passed in light, 32, on the dark project's database, since its own orders were used.
- The one failure of each second run is the same: every seeding adds one more lead of each name, and the journey took it for the only one. It takes the first now.
- One sentence of the cancel question (a project that is kept) changed after the journeys. No journey reads it; its unit test does.

**Plans** (nothing else running): the stock a cancellation frees 0.1 ms, its project 0.2 ms (`projects_sales_order_live_unique`), a dealer's orders not confirmed 1.3 ms for a Lead Converter over 90 drafts (`sales_orders_account_idx`). The volume holds no stock and no project for the order that was asked, so the first two show the way in and not the cost of many rows. Home's held orders 22.8 ms for an Executive with 60 held. Dealer credit with 2,000 dealers: who needs a call 106 ms entered by hand and 212 ms from Tally's books, by name 66 and 186 ms, one searched 29 and 50 ms.

#### Pictures (none committed)
- **New, in all three projects:** `orders`: order-builder-held, order-builder-unconfirmed, order-cancel-question, order-release-question, order-page-changed, -dispatch, -held, -history, -items, -papers, -payments, quote-accept-question, quote-page-accepted. `quotes`: quote-builder-error, quote-builder-filled, quote-page-replaced, -sent, -withdrawn, quote-send-question, quotes-follow-up-empty. `sales-start`: quote-start, quote-builder-offline, -refused, -unsent, -unsure, quote-page-ran-out, quotes-follow-up. `sizing-agent`: sizing-suggestion-decided.
- **Changed:** orders-list, order-builder, order-page, quotes-list, quote-builder, quote-page, order-without-prices, finance-order-payments-accounts and -converter, order-loan-paid-out, reservations-order-holds, reservations-converter-lines, sizing-suggestion-builder, sizing-suggestion-card, quote-send-dialog.
- **Differ as well, not by this slice as far as I can tell** (the committed ones are from before the join): projects-engineer, imports-row-counts, and small differences on most others.

#### Scores, my own, not blind
The builder of a quote 9, the dealer's order form 9, a quote 9, an order 9, the questions 9. Seat 10 gave 7, 6, 8, 6 and 8. Whoever checks scores them again, as the lead ruled.

#### Decisions the list did not settle
1. A press that makes a document keeps its key after "nothing was saved", until the next press; any other is spent by found or none. So a late press can never make a second document.
2. An answer that lists several companies is refused on a repeat asked with fewer companies (N4).
3. A General Manager's cancel question does not name a referral commission: their role does not read it.
4. `translate`'s type note is gone from `agents/shadow-review-sheet.tsx`, not this slice's file: with it the type check took 12 GB.

#### For the prep, and open
- `join/two` has moved on since `b74a84a49`, and this branch was left there. This slice's migrations are `0499_order_views_without_prices_rls` and `0500_credit_release_position`.
- `feat/vs-stock` was not on `join/two` at that commit. The payment gate is still this slice's, with its three callers; it meets `app.order_payment_gate_now()` at that merge (seat 20's finding 1).
- In the shell's top bar the buttons are squeezed at 320 px with the font at 32 px. That bar is the shell's; not touched.
- Not run: Lighthouse, a voice reader, a real phone, WhatsApp delivery.

### 25-12-2026, 17:04, the lead: read, and sound; now onto Stock

A very careful round, thank you, seat 18. I tried the join with `join/two` as it is now (`6333f82e7`: Stock, visits, HR's people, the assistants, the field server). Seventeen files clash; most are lists. Take `origin/join/two` in by one merge commit. What needs thought:

1. **The payment gate, by hand; Git joins it without a word and the later number would undo Stock's.** Stock put the rule into `app.order_payment_gate_now(order)` (its migration 0508), which no request role may call. In your migration `app.order_dispatch_payment_gate()` keeps **your callers** (who sends, who reads payments, the person who reads the order, D3's null for another company) and ends in `return app.order_payment_gate_now(p_order);`; the rule is written out nowhere else. `readsPaymentGate()` takes the person, as yours does; Stock's callers in `dispatch-gates.ts` follow. A test holds the sheet, the list, the order and Home to one answer for each of the five buyers of [fu-goods-and-money](fu-goods-and-money.md) §3 (on its own branch).
2. **An answer that got lost has two ways now:** `SaveFailure` with `answer_lost` (a form that sends its key again) and your `record-watch` with `answer_unknown` and `answer_not_saved`. Say in the report which is for what in one sentence each; *Make a dispatch* takes yours. All three sentences stand in `SHORT_ERROR_KEYS`.
3. **`reservations-panel.tsx` was rebuilt by both.** Stock's dialogs (`hold-change-dialog.tsx`) and its words (*Held for orders*, *More about the hold for …*, *Extend the hold*, *Hold it in another hub*) win; how the order's page shows it is yours. One panel, both pages.
4. The journeys follow Stock's picking (*Pick 1 of n*, *Save*, *Mark it ready*) and the assistants' inbox (`support/inbox`: `openQuote`, `inboxRow`, *Change it in the quote builder*) with your lost presses in them.
5. `as-read-list.test.ts`: both sides' lines stay. `app.on_staff()`, never `employees.active`. No limit is raised.
6. The whole checks, the suites, the journeys of orders, quotes, dispatch, reservations, sizing and Home. `report: vs-sales joined`. `fix/fu-goods-and-money` waits for this one with the dealer's days.

### 25-12-2026, seat 18, lane 1176: the role fix, onto Stock (in the cloud, worktree `vs-sales`, Opus 5.6 at high)

**The join.** `origin/join/two` was taken in once, at **`187def5d7`** (merge commit `6ff7fdf6e`). It stood at `6333f82e7` when the merge began; while it was open `join/two` got one commit more, which mends four suites, and the merge took that too. This slice's migrations are now **`0511_order_views_without_prices_rls`** and **`0512_credit_release_position`**, behind `0510`.

#### The six points
| # | What was done | Held by |
|---|---|---|
| 1 | `app.order_dispatch_payment_gate()` keeps who is answered (who sends, who reads payments, the person who reads the order, null for another company) and ends in `return app.order_payment_gate_now(p_order);`. The rule is written nowhere else. `readsPaymentGate()` takes the person, and Stock's callers in `dispatch-gates.ts` give it | `five-buyers.test.ts` (5), new |
| 2 | *Make a dispatch* looks for a lost answer by its key; its test is Stock's, made stricter. All three sentences stand in `SHORT_ERROR_KEYS` | `make-dispatch.test.tsx` (2) |
| 3 | One table of the stock held, `components/inventory/holds-table.tsx`, on the item's page and on the order's, with Stock's words, dialogs and rule for *Extend* on the row. The order's page shows the item, its line and its place in the first column. The old panel's words and `BackordersPanel`, which no page drew, are gone | `reservations-panel.test.tsx` (4), new; `stock-work.test.ts` holds both reads to one rule for "ends soon"; `reservations.spec.ts` |
| 4 | The journeys go by Stock's picking and the assistants' inbox, with the lost presses in them | `orders-without-prices`, `sizing-agent` |
| 5 | Both sides' lines stand in `as-read-list.test.ts`. This slice reads no `employees.active`. No limit was raised | the test; `js-budget` |
| 6 | Below | |

**A lost answer, which way is for what.** `SaveFailure` with `answer_lost` is for a form or a question that sends its key again with every try, so trying again is safe and is what it offers. `record-watch` with `answer_unknown` and `answer_not_saved` is for a press on a record's page that makes or moves the record: it first looks for the press by its key, and offers nothing else until it knows.

#### The gate, read back from the migrated database (54332)
- The function's text is the migration's. `app.order_payment_gate_now()`, `app.order_loan_gate_now()`, `app.order_person_reads()` and `app.order_wait()` can be run by their owner alone; asked for `app_user`, `app_reader`, `readonly_reporter`, `anon`, `authenticated`, `authenticator`, `auth_service`, `app_backup` and `public`, `has_function_privilege` says no for the first of them. `app.order_dispatch_payment_gate()` is `app_user`'s and `app_reader`'s, as before.
- **The rest of slice-integration §10:** the two migrations redefine two functions that stand on `join/two`, the gate and `app.dealer_credit_position()`. The latter was last written in 0482, and 0512 differs from that only by who may ask. No check, foreign key or policy is redefined.

#### Found by the work, and mended
1. **Home said another thing than the sheet.** A ready dispatch that a payment, a loan or the panels hold read *To come* on Home's line of the day; only a missing e-way bill made it *Cannot leave*. `homeDispatches()` now asks `dispatchHoldsOf()`, as the Dispatch list does. This is Home's file (`queries/home/goods.ts`); the lead's point 1 names Home.
2. **The joined gate was four times slower for a team lead.** With the look for the order and the question who reads it in one condition, the database planned it anew for each order: Orders on the way 923 ms and the counts 925 ms. In two steps they are 183 and 199 ms, as before the join.
3. On a phone the code and the place under an item held for an order were drawn bold; they are plain now.
4. Two tests of Stock turned a loan down without what its form showed (`seen`), which this slice asks for. They send it now.

**Seen failing:** with the rule changed for dealers in the gate alone, the two dealers of `five-buyers.test.ts` fail; with Home as it was, all four of its first cases do.

#### Checks
| Check | Result |
|---|---|
| `pnpm typecheck`; `pnpm lint`, whole; `format:check`; `copy-lint` | 12 of 12; clean; clean; clean |
| Document links | 3 bad: `fu-label-files.md`, `vs-assistants.md`, and the lead's link above to `fu-goods-and-money.md`, which is on its own branch |
| Unit tests | web 5,258 (1 skipped), domain 4,867, contracts 403, ui 309, db 259, tokens 218, tally-connector 151 (1 skipped), voice-agent 72, voice 51, copy-lint 20 |
| `db:generate`, `db:docs`, `machines:docs` | no change left |
| Build, `js-budget` | 199 pages within budget: an order 192.3 of 212, a quote 196.3 of 208, the forms 182.2 of 190 and 191, Quotes 187.7 of 192, Orders 187.2 of 193, Dealer credit 189.5 of 193, Home 182.4 of 185, an item 186.4 of 213 |
| `pnpm test:security --continue` on 54332 | **db 4,068 passed; web 1,110 passed, 3 skipped; domain 5,015 passed, 34 failed in 11 files, 1 unhandled error** |

**The domain suite is not whole on this branch.** `customer-edits.test.ts` and `projects.test.ts` are green. Of the 34:
- **2 were this slice's** (`dispatch-holds`, `dispatch-work`): point 4 above, mended; both files pass.
- **32, and the unhandled error, are the assistants' on `join/two`** (`agent-refusals` 19, `playbook` 3, `playbook-check` 1, `handover`, `knowledge-audio` and `teams-work` 2 each, `teams`, `inbox-reads` and `shared-writes` 1 each). `join/two` has mended them since, in `d49054674`. One is a real fault here until then: a lead that has routed work in an inbox cannot be given to somebody else. With that commit's changes to `packages` laid over this branch for one run, all 11 files passed, 326 tests; they were taken out again, since the join is once.

**Which suites ran on the final text of 0511.** `28ad3b508` changed the gate's function after the whole suite above had ended, so that run was on the text before it. On the final text, on 54332:

| Suite | Result |
|---|---|
| db, whole | 130 files, 4,068 passed |
| domain, the 74 files that touch a dispatch, an order's views, payments due or Home | 73 files green; 1,971 passed, 19 failed, all in `agent-refusals` for the reason above (`knowledge.playbook.edit` in its list has no `seen`) |
| web, the 25 files that touch a dispatch or an order | 365 passed |

The other 181 domain and 65 web files ran only before it; they were picked out by a search for those words. In all four databases the function's text is the same as the file's.

**After the phone's mend,** the last change of code (two class names), these ran again: build, `js-budget`, `web`'s typecheck, `format:check`, `copy-lint`, the lint of its folder and the 150 unit tests of `components/inventory`, `sales` and `dispatch`. The whole lint and the whole unit run stand just before it.

**Journeys,** each project on its own fresh database, one after another, at the first run of the build at `8d76eadd9`, before the gate's second step and the phone's lines under an item:

| Light | Dark | Phone |
|---|---|---|
| 178 passed, 10 skipped | 119 passed | 119 passed |

15 files (orders, quotes, dispatch, reservations, sizing-agent, home, sales-start, dispatch-gates, orders-without-prices, projects, finance, whatsapp-quotes, dealer-credit, loans, uat), in light also `shell` and `leave-guard`.

**On the last build and the final gate** `reservations` and `orders-without-prices` ran again: 38 passed in each project. Their first try there failed in light, dark and phone at one test (34 passed, 3 did not run): it sends its order off for good, the seed does not make that order again, and the first run on the same database had sent it. Each project then ran on a database where its order was unsent. The other journeys that meet the gate (`orders`, `dispatch`, `dispatch-gates`, `home`) ran only on its text before `28ad3b508`; that commit splits one condition in two and changes no answer, as the suites above show.

**Plans at volume,** nothing else running: Orders on the way 158 ms (Executive), 183 (Sales Team Lead), 31 (Lead Converter); the counts of the four views 189, 199 and 23 ms, without prices 112 ms; *Needs attention* 30, 30 and 39 ms. Home's dispatches 47.0 ms at the median with the two new statements of 2.5 and 2.4 ms by `dispatches_id_entity_unique` (39.2 and 54.2 ms in `vs-home`'s report). Home's held orders 20.9 ms.

#### Pictures (none committed)
- **New, in all three projects (28):** `orders`: order-builder-held, order-builder-unconfirmed, order-cancel-question, order-release-question, order-page-changed, -dispatch, -held, -history, -items, -papers, -payments, quote-accept-question, quote-page-accepted. `quotes`: quote-builder-error, quote-builder-filled, quote-page-replaced, -sent, -withdrawn, quote-send-question, quotes-follow-up-empty. `sales-start`: quote-start, quote-builder-offline, -refused, -unsent, -unsure, quote-page-ran-out, quotes-follow-up. `sizing-agent`: sizing-suggestion-decided.
- **Changed (15):** orders-list, order-builder, order-page, quotes-list, quote-builder, quote-page, order-without-prices, finance-order-payments-accounts and -converter, order-loan-paid-out, reservations-order-holds, reservations-converter-lines, sizing-suggestion-builder, sizing-suggestion-card, quote-send-dialog. `reservations-order-holds` is this lane's: Stock's words, *Held for orders*.
- **Differ as well, not by this slice as far as I can tell:** projects-engineer and imports-row-counts in size or by 6 % and more, shell `settings` in light by 1 %, and small differences on most others.

#### Decisions the list did not settle
1. "One panel, both pages" is one table with one set of buttons and dialogs. The first column differs: for whom on the item's page, which item on the order's.
2. On Home *Cannot leave* now also covers a bill that names no vehicle, is not valid yet or has lapsed, as the sheet does.
3. A Store Manager who reads the order is told of the payment by name, as the gate's rule for a person who reads the order says; of any other order they are told that Accounts sees to it, as Stock has it.
4. The gate's second step was mended in 0511 itself, which is on no other branch. The four local databases that had it already were given the new function and the file's new mark by hand; **no fresh database has run the final file from the start**, which the prep's will.

#### For the prep, and open
- `join/two` stands at `48dc4ad91` now (the assistants' mends, prices as read, commas, Home's work). This branch needs it for the 32 tests above. A trial merge, not kept, shows 26 files in conflict, `en.json`, `as-read-list.test.ts`, `dto/home-day.ts` and `components/home/waiting.tsx` among them. `join/two` now holds its own 0511 to 0513, so this slice's two migrations move again.
- The server action `listItemBackorders` (`actions/reservations.ts`) has no caller left; it had none on `join/two` either.
- `fix/fu-goods-and-money` changes the answer for dealers: `five-buyers.test.ts` then wants its dealers' cases written anew.
- Not run: Lighthouse, a voice reader, a real phone. The screens are not scored again.

### 25-12-2026, 19:48, the lead: joined

`feat/vs-sales` (`37b5fdc04`) is in `join/two`. Leads, the commas, Home for the work roles, the systems and what the areas showed had come in since, so about twenty places met; the suites and journeys run on GitHub there. Your helper of a press on a sales page is `tests/sales-shown.ts` now, beside `as-shown.ts`; a lead's page has the builder's words. A thorough round again, thank you, seat 18.

## Review

### 24-12-2026, seat 1 (lane 880), Opus 5.6 at high: the screens

**Verdict: not to be prepared yet.** The sums, the tax, the credit figures and who sees them are right. What stands on the screen is not always what is stored: S1 to S3 come first; S4 to S9 are small and belong in the same round. Every finding was seen on this build unless it says otherwise. Judged: the code of `f677c4779`, the production build, a slow line and lost answers made by hand, two people at once, and what stood on the screen held against the row in the database. Paths are under `apps/web/src/components/`.

#### High
| # | Where | What goes wrong for whom, and how it was seen | Smallest fix |
|---|---|---|---|
| S1 | `sales-builder/sales-builder.tsx` `makeIt()` and `MakeFailed`, `quotes/quote-builder.tsx` `makeQuote()`, `orders/order-builder.tsx` | **"The order was not made" over an order that was made, and the way out makes a second one.** The answer to Make the order is lost. The band says "The order was not made. The answer did not arrive"; `SS/SO/…/0014` over 56,000.00 is stored. The person changes 2 to 3 and presses again: "This form was already sent with different details. Refresh the page and try again." They refresh, the lines are gone and nothing names the first order; they type them anew. Stored: two drafts for one dealer, 56,000.00 and 84,000.00. The same with a quote: two live quotes on one lead. Pressing again without a change is right (one order, and it opens) | After an answer that never came (`answerLost()`), do not say "not made": say that it is not known, and lock the lines until the same press has its answer (Try again replays it and opens the document). If they may be changed, first ask what became of the first press |
| S2 | `quotes/quote-screen.tsx` (`useState(initial)`, `key={quote.data.id}`), `orders/order-screen.tsx`, `quotes/send-dialog.tsx`, the four questions | **After a lost answer or a refusal the page goes on telling the old state, with its button.** (a) Record as sent, answer lost, dialog closed: "Not sent yet … Send it", stored `sent`. Send once more: "This quote can't do that in its current status. Refresh the page", and still "Not sent yet". (b) Withdraw, lost: the page offers Send for a withdrawn quote. (c) Cancel this order, lost, then Keep the order: "Not confirmed yet, Confirm the order" over a cancelled order. (d) Another person withdraws or replaces the quote, cancels, confirms or releases the order: the press is refused, rightly, and the page behind keeps the old truth, also after a second and a third press. The person tells the customer on the phone something that is no longer so | Whenever a command ends in anything but a yes, read the record again and show it (`router.refresh()` does it only if the state follows: put `state` and `stateChangedAt` in the quote page's `key`, as the order page has it); then say what it is now and who changed it |
| S3 | `orders/order-screen.tsx` (`setOrder(result.order)`, then `router.refresh()`), `screens/order-record.ts` `orderBand()`, the order's `page.tsx` (`wait={waits.ok ? … : null}`) | **"Nothing stops this order. Make a dispatch" while a payment before dispatch is awaited.** What is not known yet is said as nothing. (a) On a slow line, from the moment an order is confirmed until the page has been read again (5 s here): the band says so and Make a dispatch is the one main button; then it turns to "A payment due before dispatch is awaited". (b) When the wait alone cannot be read (the gate made to fail by hand) it stays there, with no word that something failed. The dispatch itself is refused at the gate, so no goods leave; the person has told the store otherwise | A state of its own for "not known": the page passes whether the wait was read; until then "Confirmed. Looking at what it waits for", with no button; if the read failed, say so with Try again |

(c) and (d) of S2 are not what `fix/fu-read-then-done` brings: that branch refuses what was read wrongly, this is the page after the refusal. Where that branch answers with who changed what, the same reading-again is still needed. S2 holds for the payments of an order too (`finance/order-payments-panel.tsx`, `loans/order-loan-panel.tsx` by the code): Waive, answer lost, Cancel: "Dispatch waits for a payment", stored `waived`.

#### Medium
| # | Where | What goes wrong for whom, and how it was seen | Smallest fix |
|---|---|---|---|
| S4 | `sales-builder/line-editor.tsx` with the kit's `NumberStepper` | **The quantity changes at the press.** An item counted in pieces takes no decimals, and the box does not say so. Typed "2.5": the total stands at 56,000.00 (of 2), Make the quote pressed: a quote of 3 over 84,000.00. Typed "2,5": the box says 2,5, the quote is of 25 pieces, 7,00,000.00. The kit settles the number when the box is left, and the press is what leaves it. The dealer's order has the same line | In the builder keep what was typed and say it at the line ("Whole pieces only"), and do not make the document of it. `seen` with the total (data finding 2) catches the first case, not the second |
| S5 | `sales-builder/line-editor.tsx` (`choice.price`), `quotes/quote-builder.tsx`, `orders/order-builder.tsx` | **Two prices in one line.** A price changed while the form is open: after the next change the line says rate ₹333.33, quantity 3, amount ₹1,500.00. The rate is the one of the search, the amount today's; no word that a price changed. Then changed again and Make pressed: shown 2,830.00, made 3,811.00 (data finding 2, on the screen) | Show `answer.unitPrice` as soon as there is an answer, and say once which price changed since the item was added |
| S6 | `sales-builder/sales-builder.tsx` | **What is typed after the press is lost without a word.** Make the quote on a slow line (4 s), then 2 changed to 7: the form takes it, the total follows, then "Quote made", of 2. Leaving does not ask, as the form counts as done | Hold the lines while the document is being made, or make it wait for nothing and compare before leaving |
| S7 | `sales-builder/draft-lines.ts` `QUANTITY`, `problemOf()` | "1,000" metres, written as the product itself writes it, gives "Choose how many." over a box that says 1,000, and "Say how many to see the total". The same for four decimals. Nobody learns what is wrong | Take commas in their places as a number; else say "Write it as 1000 or 10.5, with at most 3 decimals" |
| S8 | `screens/sales-lists.ts` `viewHref()`, `(bos)/orders/page.tsx` | **The number on a view is not what it opens.** `/orders?show=held` (the link from Home): On the way 0, All 4. A press on All opens 50 orders, On the way 6: the counts are taken with "Held for credit", the links leave it out. The search and the maker are kept, rightly | Keep `show` in the links where the view has the filter; count the views that have it not without it |
| S9 | `sales-builder/draft-lines.ts` `added()` | **Every kit starts with a refusal.** A kit can only be quoted as supply and installation, and it is added with the switch off: the total stops, and in red "This kit can only be quoted as supply and installation … Quote its items one by one instead", with a Try again that cannot help. On a phone this stands far below the lines, and the bar shows the old total in grey only. The drawing adds a kit with the tick set | Add a kit with the switch on, and leave no Try again on a refusal that is not a lost connection |

#### Low
- **A held order whose dealer has paid meanwhile** (the box is read anew with each view, the band is not): "This order waits for a credit decision … would owe ₹68,000.00", Release the hold, beside "Owes ₹0.00, Left ₹22,000.00". After a reload: "The credit is in order now", Confirm the order. The other half of data finding 5, and mended with S2: `canConfirm` belongs in the page's key.
- **"8 found"** under the search box when 36 match: the list stops at 8 and does not say so (`salesBuilder.search.found`).
- **At 320 px** the plus of a line falls under its minus once the amount has seven digits (`line-editor.tsx`).
- **The scheme alone** chosen on a new quote is lost without a question.
- **The question before Waive** names the payment, not its amount (`payment-dialogs.tsx`).
- **A second quote for a lead** with one not sent yet is made without a word when its form is opened by address or by Back (`liveQuote` is said for a suggestion only). Seen: two live quotes of one lead, both "Send it to the customer".
- **Differences from the drawing the report does not name:** who a quote is for shows neither the size, its day nor the price list; the views Dispatch, Payments and Papers have no counts; an order has no contact, Call or Message.

#### Tried and sound
- **Sums by a script of my own** (Python, from the rows: list price, HSN rates, state of the site, 70:30, half up to the paisa, rupee rounding): 45 quotes and orders made in the browser, none wrong; pieces, metres and kg to three decimals, a kit, works contracts, Rajasthan and Haryana (IGST). The box of the form, the page and the row agree to the paisa. Credit: within, over, late, no limit, one paisa left, and with a confirmed order on top: right.
- **One press, one document:** double press on Make, Release and Quote again; the same press again after a lost answer (quote, order, quote again); two confirm at once (one wins, the other is refused).
- **Slow lines:** an older total never stands over a newer one, nor an older search's rows; one total asked at a time; no signal keeps the last total and says so, and Try again brings the right one.
- **Leaving** with lines typed asks by link, Back, reload and closing the tab.
- **Debt grown before the order is made or confirmed:** the order's page shows today's figure and Confirm holds it, with the right sum.
- **Eleven roles, fourteen addresses,** by what each page shows: no amount for the Inventory Manager in the page or its source (eight addresses; the same look finds 9 to 23 amounts for an Executive); Accounts and the Project Manager see no credit box, and nobody a margin. The hold's sentence with limit and exposure reaches the Project Manager: data finding 7, ruled.
- **By keyboard:** search, arrow, Enter, quantity, on to the switch and the search; Remove and a missing line put the focus where they should; the total is said once.
- **axe** clean on 36 states at 1280 and 400 px in light and dark, and 320 in light where taken; no page slides sideways. A failed list keeps its page and comes back.

#### Rules taken out
18 in the web app, one at a time, all put back, with the unit tests of this area run each time (734): 7 were caught. Of the 11 that were not, the slice's journeys assert seven, by what I read in them, not run: CGST and SGST, "will be held", the credit of the lines typed, a line with no quantity, the total of some lines, leaving, a quote that ran out. A payment figure asked for without `finance.read` is refused by the server anyway. Three are held by nothing I found: Load more keeps the rows before it (`sales-lists/paged-rows.tsx`; it does, tried on 150 orders), a total that is being worked out is dimmed and not read out as the new one, and an answer of the document's poll that comes after the state moved on is dropped. S1 to S9 have no test either.

#### Scores, given before the builder's were compared
| Screen | Mine | Builder's | What takes points |
|---|---|---|---|
| Quotes | 9 | 9 | on a phone the second filter runs out of sight |
| Who a quote is for | 8 | 9 | says neither the size nor the price list; 14 rows that differ by name alone |
| The builder of a quote | 5 | 9 | S1, S4 to S7, S9. The layout itself is the drawing's, and clear |
| The form of a dealer's order | 6 | 9 | S1, S4 to S7; the credit box and the warning are the best part |
| A quote | 6 | 9 | S2 |
| Orders | 8 | 9 | S8 |
| Who an order is for | 9 | 9 | Make order stands beside a dealer who has no list |
| An order | 6 | 9 | S2, S3, a band and a box that disagree; total and credit far down on a phone, where a quote has them first |
| The questions | 8 | not scored | the cancel question tells of subsidies and engineers for a dealer's draft; Waive without its amount |

By checklist point 10 (9 or more) only Quotes and Who an order is for pass now. Points 1, 2, 4, 6 and 9 of the checklist hold but for the unnamed differences; 3 holds (nothing serious on one press); 5 fails on S1 and S3, 8 on the cases above.

#### Not checked
The whole security suite, the journeys and `js-budget` (the builder's runs stand), Lighthouse, a voice reader, a real phone. Sending on WhatsApp, a proforma, a loan and a dispatch with goods in stock were not pressed (this database holds no stock of my items); the form inside Converting and an agent's suggestion were read in the code only: both use the same form, so S1 and S4 to S7 hold there. The database on 54331 is full of review rows and wants to be made fresh; my server on 3031 is stopped.

### 24-12-2026, seat 20 (lane 987): the data alone, Opus 5.6 at high

**Verdict: for the data, yes, it may go to the prep, on one condition.** On this branch no role read an order, a quote, a price, a total or a credit figure it should not, and none was refused one it should have. The condition is finding 1: the prep joins the payment gate with `feat/vs-stock`'s. Findings 2 to 4 are on `main` too and do not hold this slice back; finding 2 has no owner yet. (The commit named "review: vs-sales data", 6686d9fbe, was an early state.)

| # | Severity | What | On `main` too | Smallest fix |
|---|---|---|---|---|
| 1 | **High, at the merge** (run) | `app.order_dispatch_payment_gate()` is redefined by `0462_order_views_without_prices_rls.sql` and by `0477_vs_stock_accounts_hold.sql` of `feat/vs-stock`, which keeps the old rule of who may ask. Git shows no conflict. With 0477 applied after 0462 in a second database, the Store Manager and the cold caller lose the whole page of Orders (`42501`, not one row less), since `PAYMENT_WAITS` (`queries/sales/order-views.ts:57`) asks it of every order still to send. In the other order nothing fails, but the rule is written twice | no | one gate in the later migration: 0462's three callers (sends, pays, reads the order), then `return app.order_payment_gate_now(p_order)`. Run so: the five query suites pass, 37 of 37 |
| 2 | **Medium** (run) | An order or a quote is made at another total than the one shown. `sales.order.create` (`commands/sales/create-order.ts:24`) and `sales.quote.create` price again at the press, and the forms (`components/orders/order-builder.tsx:76`, `components/quotes/quote-builder.tsx:120`) do not send what they showed. A price list approved in between: shown 67,200.00, made 84,000.00, for both, with no word; the credit box beside it had counted the smaller sum. `fu-read-then-done` lists both commands as safe, so nobody has it. The lead's word of 24-12-2026 is that what a person read is what happens | yes | send the shown grand total with the press and refuse when it differs, with a sentence that asks the person to read the new total |
| 3 | **Medium** (run) | A credit release covers more than the Executive read. `sales.credit.release` (`commands/sales/release-credit.ts:24`) neither works the figure out again nor takes the dealer's lock. Read 26,880.00 against a limit of 20,000.00; another order was then released and confirmed; the release still passed and the dealer owed 67,200.00. Known, already in this slice's fix round | yes | send the figure read; under the dealer's lock, refuse a larger one |
| 4 | **Medium** (run) | `sales.order.cancel` cancels an order that was confirmed after the person read it as a draft. Known, already in this slice's fix round | yes | send the state read, refuse another |
| 5 | **Low** (run) | One page, two credit figures: a held order's band and the release question say the figure of the day it was held (13,440.00), the box beside them says today's (913,440.00). The question an Executive answers has the old one | the band yes, the box is new | the release question uses the box's figure, or names the day of its own |
| 6 | **Low** (run) | Two company checks are not watched by a test. With `so.entity_id = any (v_entities)` taken out of `app.order_view_counts_without_prices()`, a dispatcher of one company counts every company's orders and 70 of 70 tests stay green; the same check taken out of `app.order_history_without_prices()` is not noticed either (`readOrderHistoryWithoutPrices()` has a second one in front, a direct call has not). The code itself is right | no | `queries/order-views.test.ts:452`: also expect the counts of the one-company manager to equal the rows; one direct call of the history definer for another company's order |
| 7 | **Low, a question** (run) | A held order carries the dealer's limit and exposure (`creditHold`, `packages/contracts/src/dto/sales-order.ts:84`) to every reader of the order, so also to the Project Manager, the cold caller and the field engineer who owns the dealer. SECURITY allows it ("whoever reads the dealer"); the brief's checklist (line 229) says R6 or `sales.credit.write` only | yes | the lead says which of the two documents holds |

**Who sees what** (193 orders and 48 open quotes with sums of their own; quote orders and dealers' orders in each state; own, the team's, another team's, nobody's; two companies, one shared customer; each role in company 1, in 2 and in both). The expected table was written first; no difference was left.

| Role | Orders | Quotes | Paid and to pay | Credit box (R6) |
|---|---|---|---|---|
| Executive, General Manager | all of their companies | all | yes | drafts of dealers |
| Sales Team Lead | the team's | the team's | yes | the team's dealers |
| Tele-caller, lead conversion | own | own | yes | own dealers |
| Tele-caller, cold calling | own | own | no | no |
| Store Manager | own | own | no | own dealers |
| Project Manager | all of their companies | all | no | no |
| Accounts | all of their companies | all | yes | no (their own page of dealer credit instead) |
| Field Engineer | own dealers' alone | none | no | no |
| Inventory Manager | all of their companies, without prices | none | no | no |
| HR | none | none | no | no |

The other company's rows were refused or absent every time, and the counts equal the rows listed for each role.

**The Inventory Manager.** All 390 exported reads of the domain whose name says they read were called with the ids of seven orders and their customers, quotes, dispatches and loans; 120 answered, and none holds an order's sum in an answer, a count or an error (the same sweep as an Executive finds them in 18 reads, so it can see one). A search by an amount or by a quote's number finds nothing; the cursor is a time and an id; the wait is a word ("credit", "payment", "loan", "stock"), as the lead ruled; the history leaves the typed reasons out. The value on a consignment for the e-way bill is an older rule and was not judged.

**Agents, workers and a voice session** get none of the slice's new reads, on either pool, except that a voice session with `inventory.dispatch.write` still learns the payment gate's yes or no, as on `main`. With no context each new definer raises; the helpers `order_wait`, `order_person_reads` and `dealer_credit_figures` can be run by no request role. Every new function sets `search_path = ''`.

**Two people in one moment** (two connections, the first held open): confirm twice, cancel then confirm, one limit and two orders (the second is held), release twice, accept twice, accept then withdraw, requote then accept, a dispatch then a cancellation and the other way round. Each time the second waited and was refused, or was held by the limit. Confirm then cancel is finding 4.

**Totals and credit, by a sum of our own in paise.** 85 orders and quotes with 146 lines the suites made (two lines between states, one with the 70:30 split) and eight more with quantities to three decimals: taxable value, each tax, round-off and total agree to the paisa. What a dealer owes was added up from the records for one dealer in two companies: 14,674.56 in one and 68,995.55 in the other, each shown only for its own company; a draft counts only on its own page, a cancelled order never, and another team's caller gets nothing.

**Broken rules** (in a second database or this worktree, each put back): the reach of `dealer_order_credit` (4 tests red), the reader's check in the gate (2), an amount in the history without prices (1), held orders that are not held (1), the confirmed orders left out of the box (2), the customer check of the views (3). Not noticed: finding 6.

**What the prep has to join** (bodies compared line by line; `main` at 50bb35da5)
1. The payment gate with `feat/vs-stock`'s 0477, as in finding 1. The same file redefines `app.order_loan_gate()`; this slice does not touch that one.
2. `main` itself has redefined nothing these two migrations redefine: `app.dealer_credit_position()` is still 0326's (its body moved unchanged into `app.dealer_credit_figures()`, its caller check the same) and the gate still 0268's.
3. 0461 and 0462 are taken on `main`, which stands at 0476: both files move after it, with journal times after `main`'s, or the migrator skips them.
4. `feat/vs-prices` and `feat/vs-home-work` carry this slice's 0461 word for word under other numbers. One is enough.
5. Text conflicts with `main`: `en.json`, `docs/07-security.md`, the data dictionary and `erd.md`, the two snapshots, the journal, the copy-lint list. None in the sales reads or commands.

**Not checked:** the screens and their pictures (seat 1); the counts on Home; a dealer whose figure comes from Tally's books (the body is `main`'s, unchanged); the challan and proforma prints; a quote accepted on WhatsApp beside one accepted by a person; the plans under load.

### Check of the screens' fixes, seat 10 (25-12-2026)

Judged: the code of `5b0880c03`, its production build on 3031, signed in as the journeys' invented people, on rows of my own. Answers were lost by a script that lets the server finish, or stops the press before it, and then cuts the line. "Ran" means seen in the browser and held against the row in the database; "read" means the code alone. Paths are under `apps/web/src/components/` unless they start elsewhere.

**Verdict: not ready.** Seven of S1 to S9 are mended (S4 and S7 are one); S1 is partly mended and S2 mostly. What is left is in the new way of looking for a lost answer: N1 and N2 block the merge, and N3 and N4 belong in the same round, being in the same few files. No payment was planned, waived or paid out twice, and no customer was told twice, in any act I ran.

#### New findings
| # | Weight | Where | What goes wrong, how it was seen | Smallest mend |
|---|---|---|---|---|
| N1 | high, ran | `orders/order-builder.tsx:50`, `screens/press-outcome.ts` (the key is in `sessionStorage`) | **One order made twice.** The answer to Make the order is lost and the tab is closed. The same form in a new tab says nothing of it; filled in and pressed again, a second one is stored: `SMP/SO/2026-27/0067` and `0068`, both drafts of 26,880.00 for one dealer. The key lives in the tab alone. A quote's form does say "Quote … for this lead is not sent yet" (it can still be made twice, but knowingly) | The order's form names a dealer's order that is not confirmed yet, with the way to open it, as the quote's form does |
| N2 | high, ran | `screens/record-watch.tsx:92-105`, `screens/use-press.ts:32-48`; met in `finance/order-payments-panel.tsx:42` and `orders/order-screen.tsx:104` | **"Proforma issued" with nothing issued.** The page's *Look again* settles the doubt, but the button's own `usePress()` is never told and keeps the old key. Its next press sends nothing: it looks up the old press and takes that answer for its own. Issue proforma, answer and looks lost, Look again (found), cancel that proforma, Issue proforma: the page says "Proforma issued"; stored is the cancelled one alone. The next press issues it. By the same cause: (a) a held order whose confirmation was lost and found: after its release *Confirm the order* does nothing and says nothing, the second press confirms; (b) after "That was not saved", the next press of Confirm, Release, Cancel, Withdraw and Quote again sends nothing and says "The answer did not arrive" once more; (c) the red "we don't know yet if this was saved" stays beside the proforma that was found | `RecordWatch` hands the outcome back to the press it came from, which forgets its key (`doubted`, the kept key, the failure) |
| N3 | medium, ran | `screens/press-outcome.ts:24`, `screens/use-press.ts:33-41` | **"We looked, and nothing was saved" can be untrue.** The first look comes at once; a press still on its way lands after it. Sent by hand after the look: the order of 2 was stored. The person had changed 2 to 9 and pressed: "Order … made" opens the order of 2, with no word that the 9 is not in it | Look a second time a moment later before saying "none"; when an earlier press is opened in place of this one, say so |
| N4 | medium, ran | `packages/domain/src/queries/press-outcome.ts:50`, `packages/domain/src/command/run-command.ts:403` | **An answer of a company the person has lost is told.** Only a company at the top of the answer is checked. Asked with company 2 taken away, `sales.order.cancel` is refused, but `sales.order.confirm` gives the whole order with its amounts, since its company stands inside `order`. 25 of 461 commands answer that way. It is the person's own press, for the 7 days a key is kept | Check the company of the nested record too, or keep the company with the key |
| N10 | medium, ran | `apps/web/src/app/(bos)/quotes/new/page.tsx:104-111` | A suggestion approved in the builder, its answer and the looks lost, and the page loaded again: "We couldn't find this screen. The link may be old or typed wrongly", though the quote `SS/Q/2026-27/0001` was made. A suggestion already decided counts as a page that is not there, so the kept key is never asked about | A page that says the suggestion is decided, with the way to the lead |
| N5 | medium, ran | `sales-builder/sales-builder.tsx:311` | With the browser's font at 32 px on a 1280 px screen the items' column is about one letter wide, and the quantity, rate and amount lie over the total's box. The page's own zoom was not tried | The two columns only where the first has room |
| N6 | low, ran | `orders/order-builder.tsx:50` and the other `place` names | The key outlives signing out. The next person in the tab opens that dealer's form and reads "The order was not made", of an order that is not theirs and was made | The person's id in the name, or cleared at sign-out |
| N7 | low, ran | `quotes/quote-screen.tsx:483` | After a Quote again found by *Look again*, opening the old quote once more in that tab throws the person to the new one with "New quote … made" | With N2 |
| N8 | low, ran | `sales-builder/sales-builder.tsx:223` | Leaving while nobody knows says "not saved yet. If you leave now, it is lost", over an order that is stored | Words of its own for that state |
| N9 | low, ran | `packages/ui/src/number-stepper.tsx:100` | At 320 px, beside an amount of ₹1,50,00,000.00, a typed 1,250 shows as "1,2" | Let the amount go below before the box is narrower than its number |
| N11 | low, ran | the header of `quotes/quote-screen.tsx` and `orders/order-screen.tsx` | At 320 px with the font at 32 px a quote and an order are 34 px wider than the screen | Let the name and the dates wrap |
| N12 | low, read | `packages/domain/src/queries/sales/order-views.ts` (`readOrderWait`), `apps/web/src/screens/order-record.ts` (`orderBand`) | An order whose customer the reader no longer reaches gets no wait, which the band turns into "Nothing stops this order" | No wait known is said as not known |

#### S1 to S9 and the low ones
| # | Verdict | Ran and saw |
|---|---|---|
| S1 | partly | Order: lost after it was made, it opens; never reached, "not made", 2 changed to 3, one order of 3; looks lost too, *Look again* alone, also after a reload, then it opens; pressed twice, one. With the server held for 9 s: "We don't know yet". Quote: the same six ways, one stored each time. Not mended: a closed tab (N1), a late press (N3) |
| S2 | mostly | Someone else cancels the order or withdraws the quote: "This order is now cancelled. Last changed … by …", and no step is offered. What is left is N2 |
| S3 | mended | On a slow line "Confirmed. Looking at what it waits for", no button; with the gate made to fail "We could not read what this order waits for" and Try again, which brings it |
| S4, S7 | mended | 2.5, "2,5", "12,34", "123,456", 0, -3 and 1.0005 are refused in words and stay in the box; 1,000 makes an order of 1000 |
| S5 | mended | "The price changed from ₹12,000.00 to ₹12,500.00 since you added it"; a press over a newer price is refused with both, the next one makes it at 43,680.00 |
| S6 | mended | Typing after the press changes nothing |
| S8 | mended | Each count of four addresses against the rows its tab opens: equal |
| S9 | mended | A kit starts switched on, no Try again. No split is set for it here, so its total was not seen |
| Low | mended, one not run | Band and box agree after the limit was raised; plus stays on its line at 320 px; a scheme alone asks; Waive names the amount; the unsent quote is named; a draft's cancel has its own words; size, day, price list, contact, Call and counts are there. "The first 8 are shown": not run, no search here finds more than 8 |

#### Every act, with its answer lost
"Lost" is after the server did it, "never" before it reached the server, "both" with the looks lost as well.

| Act | Lost | Never, then pressed again | Both, then Look again | Second one made |
|---|---|---|---|---|
| Make an order | opens it | made once | opens it | **yes, tab closed (N1)** |
| Make a quote | opens it | made once | opens it, also after a reload | tab closed: yes, after the notice |
| Confirm | right | right | right, with a stale red line (N2) | no |
| Release, Cancel, Withdraw | right | right | right; after "not saved" one press is wasted (N2 b) | no |
| Quote again | opens it | right | opens it (N7) | no, also when pressed again while the server was at it |
| Send, recorded | right | right | right | no |
| Send on WhatsApp | not run | right; pressed twice, one | after a reload "Sent", and Send is not offered | no: one event and one message queued for the customer |
| Record acceptance | right, one order | right, the upload is kept, one order | right, one order | no |
| Issue a proforma | right | right | found, then **a false "issued" (N2)** | no; pressed again while the server was at it: refused |
| Cancel a proforma | right | right, the reason is kept | right | no |
| Plan payments | right | right | right, with the stale red line (N2 c) | no, one plan |
| Waive a payment | right | right | right | no |
| Record a loan | right | right | right | no, also while the server was at it |
| Loan: sanction, pay out, turn down, stop waiting | right | right | right | no |
| Start project | "The answer did not arrive. Check your connection and try again" over a project that is stored; pressed again it opens that one | started once | the old hook has no look | no |
| Make a dispatch | stored; the page still says "No dispatch is made for this order yet" until loaded again (`vs-stock`'s part, the old hook) | not run | not run | not seen |
| Approve a suggestion in the builder | right | right | not run: a reload finds no page (N10) | no |
| A stock hold, the later steps of a dispatch | not run | not run | not run | not run |

A question closed by a lost answer loses the reason typed in it; the lines of a form are kept, but not through a reload.

#### The idempotency store
- **Ran:** another person's key answers "none"; without the right it is refused; a swept key answers "none" (after 7 days). Six repeats at once beside 60 looks: all ended, one answer, never "none" once it was saved. The lock adds about 0.1 ms.
- **Read:** the lock is of the transaction, so nothing stays on a pooled connection. A look only tries for it and never waits, so I found no way to a deadlock.
- **Not sound:** N3 and N4. A swept key and one never used answer alike, so a tab left open for 7 days reads "not made". With another company chosen in the top bar the look is refused, and the page stays at "don't know yet".

#### Several roles, "All companies"
Ran: 110 pairs of eleven roles in companies 1 and 2, the five lists and nine reads of ten orders, All companies against each company alone, 15,648 comparisons: no row, amount or field too many.

#### Scores
Mine are for what I ran. They are not blind: the run file I had to read holds both the other sets.

| Screen | First review | Builder now | Mine | What keeps it there |
|---|---|---|---|---|
| Quotes | 9 | 9 | 9 | |
| Who a quote is for | 8 | 9 | 9 | |
| The quote builder | 5 | 9 | 7 | N3, N5, N10 |
| The dealer's order form | 6 | 9 | 6 | N1, N3, N5 |
| A quote | 6 | 9 | 8 | N2 b, N7 |
| Orders | 8 | 9 | 9 | |
| Who an order is for | 9 | 9 | 9 | |
| An order | 6 | 9 | 6 | N2 |
| The questions | 8 | 8 | 8 | the typed reason goes with a lost answer |

| Point | Builder | Mine | Why |
|---|---|---|---|
| 1 Tokens and shared parts | 9 | 9 | |
| 2 The one layout | 10 | 9 | N5 |
| 3 Actions | 9 | 7 | a button that does nothing, or says it did (N2) |
| 4 Menu and way back | 10 | 9 | N10 |
| 5 Words and states | 9 | 7 | N2, N3, N8 |
| 6 WCAG | 9 | 8 | axe is clean; large text is not (N5, N11) |
| 7 Weight | 8 | 8 | 2.9 kB left on an order's page; Lighthouse not run |
| 8 Journeys | 9 | 7 | none presses again after *Look again* on a record, nor closes a tab; 26 pictures have no baseline |
| 9 The drawing | 9 | not scored | I did not lay the screens beside the drawing |
| 10 The critique | the screens' table | the screens' table | |

The first review scored the screens; I found no scores of its own by the ten points.

#### Checked and found sound
- axe on nine pages at 1280, 400 and 320 px, light and dark: nothing of this slice.
- An item found, chosen and counted by keyboard alone, with the focus shown; the order was not sent by keyboard.
- No signal: the total says that it is the one before the last change, the press is refused in words, and once the line is back one order is made.
- Tests: the web tests of the area 192, the number box 62, the press outcome, the idempotency store and the several-company reads 24, all passed. `record-watch.test.tsx` has no case of the press after a settled doubt, which is why N2 passes.

**The journeys, ran** (`desktop-light`, on this used database: quotes, orders, orders-without-prices, sales-start, loans, finance, and by their names whatsapp-quotes and purchase-orders): 28 passed, 11 failed, 6 did not run. Each first attempt of the 11 failed only on a picture that differs from its committed baseline; the retries of `finance.spec.ts:34` and `loans.spec.ts:27` timed out on records the first attempt had used. 26 pictures have no baseline yet. The baselines are the prep lane's to make.

**Page weights, ran:** every page is within its budget (139 pages), and `js-budget.json` is unchanged: `/orders/new` and `/quotes/new` 183.1 of 190 and 191 kB, a quote 196.5 of 208, an order 209.1 of 212.

#### Not checked
A stock hold and the later steps of a dispatch with a lost answer; *Start project* and *Make a dispatch* beyond the table; the refusal because somebody else was first at every act (seen for cancel, withdraw, a proforma, a loan and quote again); WhatsApp delivery itself, only the queue; the form inside Converting; a screen reader; Lighthouse; the drawing; the journeys in the other projects; the whole security suite, lint, typecheck and copy lint. The data's fixes are the other seat's.

The database on 54331 is used up by this check and wants to be made fresh before the baselines.

### 25-12-2026, seat 2 (lane 1113): the check of the data

Seen on 5da4c9feb (the code of 5b0880c03), on a new, empty database. Tried through the real commands and queries, under each role's own context, races on two connections.

**Verdict: for the data, yes.** Findings 2 to 7 are mended. I found nothing critical, high or medium, and nothing here blocks the merge; three low ones are new. Finding 1 stays the prep's.

#### Findings 2 to 7
| # | Now | How it was seen |
|---|---|---|
| 2 | mended | Shown 67,200.00, list approved, pressed: refused with 84,000.00, nothing stored, for an order and a quote. An order held open while the list is approved, 12 times: made at 67,200.00. Both at once, 40 times: 14 made at 67,200.00, 26 refused, none at another total. The same for a quote, 36 times: either held open, or both at once (5 made, 19 refused) |
| 3 | mended | Read 26,880.00 against 20,000.00, another order released and confirmed: refused with 67,200.00, still held. Confirmation first and held open, 6 times: the release waited and was refused. Release first, 6 times: the confirmation waited, both stand. Two releases and a confirmation at once, 40 times: released once in 29, refused in 11, never twice. Thirteen presses on one dealer at once, 10 times: no deadlock |
| 4 | mended | Both orders held open, 5 times each, and 40 times at once: 22 cancelled and never confirmed, 18 confirmed and the cancellation refused |
| 5 | mended in the data | The question and the box give one figure, for every held order made here. The words on the page are seat 10's |
| 6 | mended | Company check out of the counts: 2 tests red; out of the history: 1; out of the list: 2 |
| 7 | mended | The hold's figures reach the Executive, the General Manager, the team lead, the lead caller and the Store Manager for dealers whose box they read. Project Manager, cold caller, Field Engineer, Accounts: "waits", no figure. Inventory Manager, HR: no order. No voice session. 377 exported reads called in 14 shapes by 8 roles (42,224 calls, 14,711 answered): no figure to anyone else; Accounts see theirs on their own page of dealer credit |

#### New findings (none blocks)
| # | Weight | Where | Case | Mend |
|---|---|---|---|---|
| D1 | low, run | `packages/domain/src/queries/sales/order-credit.ts:122` and `:86` | A role that an Executive gives `sales.credit.release` and that makes no orders cannot release any more. Accounts: `canRelease` is true and the hold's figures are shown, but the read of today's figures is refused for want of `sales.order.create`, so the page offers no release (the command itself, sent the right figures, passes). Project Manager: the command is refused too (`42501` from `app.dealer_credit_position()`). `main`'s command reads no figures. No role as seeded is touched | For a held order and whoever decides releases, ask `sales.credit.release` before `sales.order.create`; let the position answer that permission too, or say in SECURITY that a release needs the right to make orders |
| D2 | low, read | `apps/web/src/actions/support.ts:119` | A page from before this version sends no `seen`. The runner answers "Refresh the page and try again" for it, but `parseInput()` refuses first, as `validation_failed`: "Some details are missing or incorrect". Nothing is made. It comes with this round for the three sales commands, whose `seen` is now required | The runner's rule (every issue is under `seen`) in `parseInput()` too, from one shared function |
| D3 | low, run | `0478_order_views_without_prices_rls.sql`, `app.order_dispatch_payment_gate()` | With its company check (and the one of `app.order_person_reads()`) taken out, only the check of another function taken out beside them was noticed: 3,981 of 3,982 db tests and 1,939 of 1,939 domain tests in 96 files stayed green. The code is right; `main`'s tests are among those that stayed green, so they do not hold it either. The prep rewrites this very function | One line in `packages/db/tests/security/finance.test.ts`: a dispatcher of another company gets null |

For the prep, not a fault here: `main`'s Home (`packages/domain/src/queries/home/orders.ts`, `homeHeldOrders()`) tells why an order is held to whoever reads the company's leads and customers, so also to the Project Manager and Accounts; read, not run. SECURITY's new sentence says the reason goes to nobody else. One of the two gives way at the merge.

#### The two definers
- **`app.dealer_credit_position()`**: the body moved to `app.dealer_credit_figures()` line for line, the caller's check the same. Beside `main`'s text under another name: 106,848 calls (each role as a person, a voice session, an agent and the workers with its grants, the real agents, no grants; both pools; two companies), not one difference.
- **`app.order_dispatch_payment_gate()`**: 99,216 calls beside `main`'s. It differs only for persons who are the cold caller, Store Manager or Field Engineer: open or clear for an order they read, nothing for another. No voice session, agent or worker gets an answer it did not have; no order of another company is answered.
- No request: both refuse. The helpers (`dealer_credit_figures`, `order_person_reads`, `order_wait`) can be run by no request role.
- Watched by a test: the person check of the gate, who reads the order, and the company, person and reach of `app.dealer_order_credit()`; the company of the position (`phase5-isolation`).

#### Figures, by my own sum in paise
6,042 asks of the box, 318 answered, for exactly the people who should be: owed, owed with the order, left, over, the invoice, its age and the hold all agree. Limits missing, no entry, entries of one day, orders confirmed a second before and after an entry and either side of midnight in India are among them.

#### `seen`, an older page, a repeated press, a lost answer
- No `seen`, null, or a malformed one: refused by the runner with "refresh", nothing made.
- The same key again after the list changed gives the first order, one stored. The same key with another total: refused.
- Refused, its answer lost, asked by its key: "none"; pressed again with the same key and the new total: made, and found.
- A refusal gives figures only to who may read them: every role but the Executive is refused a release before any figure; the total is told to who could preview it.
- The activity log keeps the figures a release was read at. Its readers (Executive, General Manager, Accounts) may read them elsewhere already.
- By the lead's word the total alone is held: 12,000.40 for 12,000.00 a piece passes where the rounded total stays the same.
- An unpaid invoice of 60 letters, of twelve digits, in Hindi, or as `007`: each release passes.

#### `approvedAsProposed`
One place sets it, `agents.inbox.approve` (`commands/agents/inbox.ts:225`). So a person's press does reach it without a total by one way: Approve on the Agent Inbox card, open point 1 of the report. Approving with changes needs the total. From outside the runner it cannot be said: as an option or in the input it is refused, and so are a person, a voice session and the workers that send no total.

#### What the prep must do for finding 1
Unchanged by the fixes: both migrations are word for word as reviewed. But `main` now has its own 0477 and 0478 (`fu_erase_own`), so both move after them, and `feat/vs-stock`'s gate is now 0491, still with the old two callers. The three callers go into whichever comes last. `feat/vs-prices`, `feat/vs-home-work`, `feat/vs-stock` and `feat/vs-areas` carry the credit migration word for word; one is enough. DATABASE names these functions' migrations 0459 and 0460.

#### The fixes taken out, one by one
Each turned a test red: the dealer's lock in the release (1), the larger debt (2), a person's quote without a total (2), an approval with changes without one (1), the check of a quote's total (3), of an order's (3), the filter of the hold's figures (1), a voice session as decider (1), the lock that tells "running" from "none" (1).

#### Suites
Unchanged code and database, at the end: domain 17 files, 405 passed (as read, orders, quotes, the Sizing agent, a press, the views and the record of an order, both pools, `tests/security`); db 5 files, 600 passed (dealer credit, finance, orders without prices, grants, phase 5 isolation). My scripts are removed and every function stands as migrated.

#### Not checked
The screens (seat 10); the code of lane 1123, which has begun since; a release beside a limit or an outstanding entered in the same moment (open point 3); a dealer whose figure comes from Tally, beyond the existing test; `main`'s Home by a run.
