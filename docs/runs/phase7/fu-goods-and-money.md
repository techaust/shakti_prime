# fu-goods-and-money: what the goods do, the money knows

**Branch:** `fix/fu-goods-and-money`, from `join/two`. **Tier A** (payments, credit, stock and the e-way bill), two reviews. **Model:** Opus 5.6 at high.

## Why
Seat 1 walked an order from the enquiry to the payment ([joined-walk](joined-walk.md): W8, W10, W15, W20, W21, W22, W28, W29, W44, W46). Stock, dispatch, returns, sales and money are each right by themselves; where one hands over to the next, the goods or the money stand still and nobody is told why.

## The owner's decisions, 25-12-2026
- **A dealer inside the credit limit, or released on credit by an Executive, gets the goods and pays by their credit days** after the invoice. "50 % before dispatch" is not asked of them.
- **Goods that came back and were credited end that part of the order.** It waits for them no longer and holds no stock for them.
- **Money paid on an order that is then cancelled** stands in front of Accounts until it is settled. A refund or a credit is the CA's to say: build the waiting line and its record, invent no treatment.

## What to do
1. **W28:** the standard terms of a dealer's order follow the dealer's own days. The gate of dispatch, *Payments due*, the reminders, the dealer's dues and the match of a Tally receipt all read the same plan. Beside *Waive* there is a way that lets the goods go and leaves the payment due. A dealer over the limit and not released waits as today.
2. **W10:** a payment "before dispatch" falls due when a dispatch of the order is marked ready, so Accounts see it at the minute the store waits for it.
3. **W29:** receiving a return asks "Send it again, or is it credited?". Credited ends the quantity on the order; the order can then close. The returned piece is not held for the same order again.
4. **Paid and cancelled:** the line for Accounts, with who paid, how much, and since when; it goes when it is settled, with a note of how.
5. **W20:** a kit sent in parts is valued by its parts' prices on the list it was sold from. Until each part has a price there, an e-way bill is asked for whenever the whole kit is above the threshold. The value on the challan waits for the CA: say in the report what you print until then.
6. **W8:** after a receipt, one line and one press put the goods on their shelves; until then the overview has a figure "To put away".
7. **W21, W22, W15:** *Mark ready* names what is not picked and asks; scans are not lost without a question; a code of another line chooses that line; *Send off* starts with what stands.
8. **W44, W46:** beside the choice of the company, what waits in each; a cancelled order without cost is not among the jobs or their totals.

Prices come only from the Price Master, the arithmetic only from the tested functions of the domain, and nothing is written to Tally.

## Done when
- `report: fu-goods-and-money early check`, before any building: one table of an order's life (farmer, dealer inside the limit, dealer over it, dealer released, subsidy project) against what each of stock, dispatch, dues, reminders, Tally's match, job costs and Home says at each step, today and after; and which function owns each answer, so that none is worked out twice. **Read `join/two`, `feat/vs-stock`, `feat/vs-returns` and `feat/vs-sales` for it.** The building waits until those three are in `join/two`; the lead says when.
- Story 2 and story 3 of the walk to their ends, with a return, a credit note, a cancelled order and a kit in parts; the sums hold to the rupee at every step.
- Two at once in both orders: release and dispatch, return and dispatch, cancel and pay. No page limit is raised.

## Report

### Early check, 25-12-2026, seat 15 (lane 1171)

Nothing is built. Read on `join/two` (`cc3ed5d6d`), `feat/vs-stock` (`eaef04de7`), `feat/vs-returns` (`aeb2e1fc2`) and `feat/vs-sales` (`5df61eed4`); run on this branch's code (`join/two` at `a3c1713ba`) and the slot's own database.

**The five things that matter most**
1. **The dealer's own days alone would leave dealers never asked for money.** A payment "so many days after the invoice" falls due only when a record from Tally is matched or taken back on or after its day. Nothing looks on the day itself: the daily look that [phase5](../../03-roadmap-appendix/phase5.md) §7.1 names as a follow-up was never built. Run: invoiced 29 days ago, 40 days later nothing is due and nobody is reminded. Point 1 must bring that look with it.
2. **A payment paid in part before its day is lost to Accounts for good.** It stays "part paid" with no day, and *Payments due*, the reminders and Home leave it out. Run: a farmer who pays ₹1,346.00 of his balance early owes ₹37,307.66, his goods stand ready, and nobody is told. Points 1 and 2 must both mend it.
3. **An order invoiced while its goods are on the road never closes.** The delivery does not look for the invoice. Run: all sent, invoiced, paid to the paisa, still "Delivered". That is the common case, since the invoice goes with the lorry.
4. **Goods that come back after the invoice are refused** ("invoiced"), and a credit note for a closed or cancelled order lies under *To match* for ever. That is exactly when a credit note is written, so the owner's second decision cannot be built without opening it.
5. **`feat/vs-stock` and `feat/vs-sales` both rewrite the payment gate, and Git joins them without a word.** The later number wins; the rule then stands in two functions, and `dispatch-gates.ts` does not compile. Join them by hand first (below), or point 1 mends one of the two.

#### How to read the tables
- **R** = run on the database, through the app's commands and each area's own query. **r** = read in the code. Of Home, *past due* and the money of the month were run; its other lines are read, also in a row marked R. Where no branch is named, all four say the same.
- The farmer: 2 pumps, ₹77,307.66, planned 50 % on confirmation (₹38,654.00) and 50 % before dispatch (₹38,653.66).
- Dealers' orders were made by `sales.order.create`. The farmer's and the project's draft orders, and the project itself, were written straight into the database, so the quote and its acceptance are read, not run.
- Outside the database: no screen was opened. Screens are the walk's.

#### 1. The life of an order, today: the farmer on the standard terms

| Step | Stock | Dispatch | Payments due | Reminders | Tally's match | Job costs | Home |
|---|---|---|---|---|---|---|---|
| Quoted (r) | free quantity only; holds nothing | none | nothing | none | finds no order | no job | quotes |
| Order made R | holds nothing | refused: not confirmed | nothing | none | kept: "order not open" | no job | waits to be confirmed, on nobody's list (W7) |
| Confirmed R | 2 held for 15 days, the rest waits for stock | waits for payment | ₹38,654.00 today | advance, day 0 | takes up to ₹77,307.66 | budget ₹50,000.00 | in the month's orders |
| Advance paid R | same | waits for payment | **nothing** | none | takes ₹38,653.66 | same | money of the month |
| Paid more than the advance R | same | waits for payment | **nothing, for good** | **none, for good** | takes ₹37,307.66 | same | nothing |
| Goods came in, not on a shelf R | **waits for stock; fills only from a shelf** | nothing to send | as before | as before | as before | same | no figure "To put away" |
| Picked R | hold becomes picked | to pick | as before | as before | as before | same | to pick |
| Marked ready R | same | "Waits for a payment", with the value | **nothing** | **none** | takes ₹38,653.66 | same | ready to leave |
| 40 days later R | same | same | **nothing** | **none** | same | same | nothing late |
| E-way bill (r, R for the refusal) | same | asked above ₹50,000.00 of this dispatch | same | same | same | same | cannot leave without it |
| Sent off R | 1 on the road | gate open | nothing | none | paid: takes 0.00 | material ₹25,000.00 | left today |
| Delivered in part R | 1 sent, 1 held | "Partly delivered" | nothing | none | same | same | arrived |
| Delivered whole R | 2 sent | "Delivered" | nothing | none | same | material ₹50,000.00 | arrived |
| Invoiced after the delivery R | same | none to come | nothing | none | "Invoiced", closed if paid | revenue | none |
| Invoiced before the delivery R | same | same | nothing | none | matched, **order stays "Delivered" for ever** | revenue | none |
| Paid too much R | same | **goods wait** | what was owed stays | same | **the whole receipt is kept back**, not only what is over | same | not in the money of the month |
| Return received R | in quarantine, **1 waits for the same order** | "Partly delivered" again | nothing | none | unchanged | **material stays ₹50,000.00** | none |
| Put back on the shelf R | **held for the same order at once** | can be sent again | same | same | same | same | none |
| Return after "Invoiced" or "Closed" R | **refused** | refused | same | same | **credit note kept back** | revenue too high | none |
| Closed R | nothing held | none | nothing | none | takes nothing | margin | none |

#### 2. The same life, after

An empty cell says: as today.

| Step | Stock | Dispatch | Payments due | Reminders | Tally's match | Job costs | Home |
|---|---|---|---|---|---|---|---|
| Paid more than the advance | | | the rest falls due on its own day | from that day | | | |
| Goods came in, not on a shelf | "2 to put away", one press | | | | | | "To put away" in the overview |
| Marked ready | | names what is not picked and asks | **₹38,653.66 due today** | **balance, day 0** | offers this order | | in the money due |
| 40 days later | | | 40 days late | sent on days 0, 3 and 7 | | | past due |
| E-way bill | | a part of a kit by its own price; else asked by the whole kit | | | | | |
| Let go by an Executive | | may leave | **stays due** | go on | unchanged | | stays |
| Invoiced before the delivery | | | | | "Invoiced" at the last delivery, closed if paid | | |
| Return: send it again | as today | "Partly delivered" | as today | | | material falls by what came back | |
| Return: credited | **nothing waits, nothing held** | complete without it | what is owed stays until the credit note | none for that part | the credit note is taken, from the invoice it corrects | material and revenue both fall | "Credit note to write" for Accounts |
| Return after "Invoiced" or "Closed" | received | sent again, or ended | | | credit note taken | | |
| Credited, and all was paid | | | nothing | none | | | an Accounts' line: money to give back |
| Paid too much | as today | as today | as today | | as today; see question 4 | | |

#### 3. Where the five buyers differ

| Question | Farmer | Dealer inside the limit | Dealer over it | Dealer released | Subsidy project |
|---|---|---|---|---|---|
| Confirm, today | confirmed R | confirmed R | **held**, stays a draft R | held, released, then confirmed by a second press R | confirmed R |
| Goods held, today | yes R | yes R | none R | from the confirmation R | yes R |
| Plan, today | 50 / 50 R | **50 / 50** R | none R | **50 / 50** R | 50 / 50, the loan asked beside it R |
| Asked today, today | half R | half: ₹77,308.00 of ₹1,54,615.00 R | nothing R | half R | half R |
| May the goods leave, today | whole price first R | **whole price first** R | no: not confirmed R | **whole price first** R | whole price, the loan paid out, the panels' numbers and the e-way bill R |
| The way round, today | *Waive*: the debt is gone | *Waive*: owes ₹77,308.00, not ₹1,54,615.00 R | an Executive's release | *Waive* | *Waive*; a loan turned down is waived apart |
| Plan, after | as today | all of it, the dealer's days after each invoice | none | the same as inside | as today |
| May the goods leave, after | paid, or let go | **yes** | no | **yes** | paid or let go, loan, panels, e-way bill |
| Due, after | balance when the first dispatch is ready | each invoice on its own day | nothing | the same | balance when the first dispatch is ready |
| Reminders, after | from that day | from the invoice's day | none | the same | from that day |
| Tally, after | first due first | oldest invoice first | kept back | the same | first due first |
| Dealer's dues (credit) | none | today: the whole order drops out at its first invoice (r). After: only what is invoiced does | what he owes with the order | as inside | none |
| Job costs, Home | table 1 | as the farmer R | held for credit | as inside | as the farmer; its project is **kept** when the order is cancelled R |

**The dealer's story in rupees (R):** order ₹1,54,615.00. Half sent, invoiced ₹77,307.00. One pump back, credit note ₹38,653.83, second invoice ₹77,307.00.

| | Waived, today | After |
|---|---|---|
| Owed after both invoices and the note | ₹38,654.17 | ₹1,15,961.17 |
| His receipt of ₹1,15,961.17 | kept back: "more than it owes" | taken |
| The order | "Partly delivered", 1 pump held for him, for ever | closed |

In that story ₹1.00 stays between the order's total and the two invoices as I rounded them. An order closes at 0.00 only, so a rupee of rounding in Tally keeps it open until somebody waives it. I propose no tolerance: it would be the CA's figure.

#### 4. Cancelled, at each step

| Where the order is | Today, no money | Today, with money | After |
|---|---|---|---|
| Draft, held or not | cancelled (r) | none can be matched R | same; a receipt naming it stands on the line for Accounts |
| Confirmed, nothing picked | cancelled, stock free, plan cancelled R | **cancelled; ₹30,000.00 paid is on no list** R | on the line for Accounts, with who, how much, since when |
| Being picked, or ready | refused: cancel the dispatch first R | same | same |
| On the road | refused (r) | same | same |
| Delivered, in part or whole | refused R | same | same |
| All of it back | "Confirmed" again, can be cancelled R | cancelled; ₹38,653.83 on no list R | on the line |
| All of it back, its sale matched | **cancelled with revenue ₹38,653.83 and margin ₹13,653.83**; its credit note is kept back R | same | the credit note is taken; the line says that one is to be written |
| Invoiced or closed | refused (r); no return either R | same | returned and credited; never cancelled |
| Subsidy project, paid whole | order cancelled, project kept R | ₹1,51,200.00 on no list R | on the line |

What the areas say of a cancelled order with money, today: stock nothing, dispatch "clear", dues nothing, reminders none, Tally takes nothing more, job costs **a job with ₹50,000.00 of budget** (3 jobs and ₹1,50,000.00 in the total, where 2 and ₹1,00,000.00 are true, R), Home counts the money among the month's and no longer the order.

#### 5. A kit in parts
Kit ₹1,35,000.00, ₹1,51,200.00 with GST; its parts cost ₹1,41,000.00 on the same list. All R.

| Sent | Value today | E-way bill today | Value after | E-way bill after |
|---|---|---|---|---|
| the frame | ₹50,400.00 | asked | ₹19,302.13 | not asked |
| 6 panels | ₹50,400.00 | asked, by ₹400.00 | ₹86,859.57 | asked |
| the inverter | ₹50,400.00 | asked, by ₹400.00 | ₹45,038.30 | not asked |
| 3 of the 6 panels | **₹25,200.00** | **not asked** | ₹43,429.79 | not asked |
| any part, one part without a price | an equal share | by that share | shown as the whole kit's | asked: the kit is above the limit |

The three parts add up to ₹1,51,200.00. The pieces of a line are valued by what is sent in all less what was sent before, so that the last piece takes the paisa.

#### 6. Who owns each answer

"New" does not exist. Pure = tested functions of `packages/domain`, no database.

| Question | One owner after | In words | Asked by | Goes |
|---|---|---|---|---|
| Is this payment due, on which day | `milestonesFallingDue()`, pure, `finance/plan-milestones.ts` | rows and the order's moments give rows and days | the follower (below), the daily look | the loop in `refreshMilestones`; the copy in `reconcile.ts` |
| What moments has the order reached | `app.order_moments(order)`, new | confirmed, first challan, installed, each invoice with its day and sum | the follower alone | `app.order_waiting_milestones()`; four places that pass "not known" today |
| How much is due today | `OPEN_PAYMENT`, `queries/finance/open-payments.ts` | a filter over the plan | *Payments due*, dues, ageing, Home, Tally's candidates | Home's own copies in `past-due.ts` and `converter.ts` |
| How much is owed in all | `app.recon_order_balance(order)`; `owedOn()` in the same words | open rows less what is paid | match, closing, incentives | the copy inside `app.dealer_credit_figures()` |
| May these goods leave | `app.dispatch_gate(dispatch)`, its money part `app.order_payment_gate_now(order)` | refuses with a reason; open or clear | Send off; the holds; what an order waits for | the body of the gate in `feat/vs-sales` |
| What holds them, all reasons | `departureHolds()`, pure (`feat/vs-stock`) | the facts give the reasons | the sheet, the list, Home | nothing: it asks the same guard |
| What is still to be sent | `app.order_line_left(order)`, new | needed, less delivered, plus returned, less ended | arrival, return, cancel, availability | the sums in `app.dispatch_deliver_apply()`, `app.stock_return_receive()` and `app.line_availability()` |
| What is held, what waits | `reservations`, `reservation_needs.qty_backordered`, filled by `app.fill_backorders()` only | | item, order, overview | nothing |
| What is this dispatch worth | `consignmentShares()`, new, pure, `stock/consignment.ts` | the line, the parts' prices, what went before give each part's value and how it was found | *Mark ready*, a credited return, the challan | the division in `app.dispatch_ready()` |
| Is an e-way bill asked | `app.dispatch_needs_eway(dispatch)` | from the value kept at *Mark ready* | sheet, Home, `app.dispatch_gate()` | the second comparison inside `app.dispatch_gate()` |
| Is this order finished | `orderMoves()`, pure, `finance/reconcile.ts`; kept by `app.recon_order_state()` | sent, invoiced, owed give the next state | the follower alone | nothing |
| What is owed back | `app.order_owed_back(order)`, new | receipts, less what the order is still worth, less what is settled | the line, its count, the order | nothing answers it today |
| A dealer's room for credit | `app.dealer_credit_figures()` with `creditStanding()` | Tally's or the entered dues, and what is confirmed and not invoiced | confirm, release, dealers | nothing; `app.dealer_credit_positions()` repeats it for speed and a test holds the two equal |

**The follower.** Today each area moves the order a little: the match moves its state, the loan its payments, the delivery only its goods. I propose one command of the platform, `finance.order.follow` (`finance.milestones.process`), which locks the order, reads its moments, brings due what is due, and invoices or closes. It is what `settleOrder()` does after a match. It would run after: ready, delivered, a return received, a loan moved, and once a day before the reminders for payments whose day has come. It takes the place of `finance.milestone.refresh`. (lead to confirm)

The dealer's dues on *Dealer credit* stay another answer on purpose: they are Tally's balance of all his orders, not this order's plan.

#### 7. Clashes between the branches

| # | What | Between | Do |
|---|---|---|---|
| 1 | `app.order_dispatch_payment_gate()`: one moves the rule into `app.order_payment_gate_now()`, the other writes the rule out again and lets a person who reads the order ask | `vs-stock` and `vs-returns` with `vs-sales` | keep the first's rule and the second's callers, in one new migration |
| 2 | `readsPaymentGate()` takes the rights in one, the person in the other; Git joins both and the new callers do not compile | `vs-stock` with `vs-sales` | the person |
| 3 | What an order waits for: `FIRST_WAIT` in `order-views.ts` and `app.order_wait()`, the same rule twice, held equal by a test | `vs-sales` alone | leave; both ask the gate |
| 4 | Six migrations of `vs-stock` stand in `vs-returns` too, word for word, under other numbers | `vs-stock` with `vs-returns` | `vs-stock` first, then drop the six |
| 5 | `vs-returns` stands on an old base. `commands/inventory/counts.ts`, the dispatch page and its actions conflict in the open; `dispatch.ts` and `returns.ts` do not, and must keep what the page last read (`seen`) | `vs-returns` with `join/two` | `join/two`'s commands, plus whole pieces from the branch |
| 6 | `app.stock_return_set_lines()` is redefined | `vs-returns` alone | point 3 leaves it as it is |

Where the branches answer otherwise, and both are right:
- **A held dispatch:** `join/two` names a payment only to who may read payments. `vs-stock` tells every reader of the stock that Accounts sees to something.
- **What an order waits for:** `vs-sales` tells it to everyone who reads the order, the Inventory Manager too.
- **An order held for credit, on Home:** `join/two` repeats the reason of the day it was held. `vs-sales` checks again, and says when it can be confirmed.

Not a clash: `app.dealer_credit_position()` (`vs-sales`) only widens who may ask. Already mended on `feat/vs-stock`: *Send off* starts with the driver that stands, and the order's number is a link for who may open it (W15). Still open there: W21 and W22.

#### 8. The eight points

Every migration is new, with the next free numbers; none edits one of `main`. "Size" is my estimate: files of code, migrations, new tests.

**1. The dealer's days (W28).** Needs: clash 1 and 2 settled.
- **Schema:** `payment_milestones` allows 0 days (a dealer may have 0, the plan starts at 1) and more than 10 rows; three columns for "let go": when, who, why.
- **Plan:** an order whose customer is a dealer (`sales_orders.account_type`) is planned as one row "On credit", his own days. Today the terms are found by the lead's business line, and an order without a lead counts as a dealer's: a farm customer without a lead got the dealers' terms (R). (lead to confirm)
- **Terms published for Dealers** in Settings win over his days, since an Executive wrote them; the page says so. (lead to confirm)
- **Each invoice its own day:** when a sale is matched, its sum becomes a row of its own with its day, and the rest waits. With one row for the order, the second half falls due by the first half's invoice, perhaps before it is sent. (lead to confirm)
- **Let go:** `finance.milestone.let_go`, an Executive in person, with a reason, beside *Waive*. The gate passes over the row; its state and sum stay, and it is due that day. It works for every buyer.
- **The daily look**, before the reminders, in the reminders' own run.
- **No days set:** the release asks for the days and keeps them as his terms (question 3).
- **Screens:** the order's Payments, Payment terms, the release's question, Dealer credit.
- **Size:** large. About 16 files, 3 migrations, 30 tests.

**2. Due when ready (W10).** Needs: point 1's follower.
- **Command:** *Mark ready* says so to the platform (a new event, `inventory.dispatch.readied`); the follower brings due every "before dispatch" payment. The day is the first challan's.
- **Part paid:** a part paid row without a day falls due like a waiting one. Its state stays, it gains its day.
- **The whole balance** falls due at the first part of the goods, as the gate asks today. A dispatch cancelled afterwards leaves it due. (both lead to confirm)
- **Also mended here:** "on installation" never falls due either (r): the day of the installation is passed as "not known" everywhere.
- **Size:** small once point 1 stands. 6 files, 1 migration, 12 tests.

**3. Send it again, or credited (W29).** Needs: `vs-returns`, `vs-sales`.
- **Schema:** the answer on each line of a return; `reservation_needs.qty_ended`, never above what is needed.
- **Commands:** `inventory.return.receive` takes the answer line by line. Credited raises what is ended and leaves what waits; send again does as today. The answer cannot be changed once a dispatch or a credit note rests on it.
- **Not held for the same order again:** a credited piece waits for nothing. I read the brief's "not held for the same order again" as meant for credited goods alone. With "send it again" the Inventory Manager has judged the piece good by putting it on a shelf, and a counted item cannot be told from its neighbours, so it may be held again. (lead to confirm)
- **After the invoice:** "invoiced" and "closed" take a return. Credited keeps the state; send again goes back to "Partly delivered", and the follower invoices it again at the delivery. The present refusal was put to the client in [phase3](../../03-roadmap-appendix/phase3.md) §9.1; the owner's decision answers it.
- **The credit note:** Accounts get a line "Credit note to write". It goes when the note is matched, or by "It was never invoiced", which takes the value of those goods off the plan. Without the second, an order whose goods came back before the invoice owes for them for ever. (lead to confirm)
- **Job costs:** what comes back is taken off the material at the cost it left with. [phase5](../../03-roadmap-appendix/phase5.md) §8.2 left this to whichever of two slices came second, and neither did it. (lead to confirm)
- **Screens:** the return, the order, Accounts' Home.
- **Size:** large. 14 files, 3 migrations, 28 tests.

**4. Paid and cancelled.** Needs: nothing of the three.
- **Schema:** one new table, append-only, `order_money_settlements`: order, sum, how (free words), who, when; one undone by a new row. Company by company, read with `finance.read`, written with `finance.payment.write`.
- **Reads:** the list, its count and its sum; one row an order: who paid, how much, since when (the later of the cancellation and the receipt).
- **Command:** `finance.order.settle_money`, in person. The sum is never more than what is owed back. It writes nothing to Tally and names no treatment.
- **Also on the line:** a receipt that came after the cancellation and names the order. It can be matched to nothing (2 of 8 runs) and would lie under *To match* for ever. (lead to confirm)
- **Also:** money of a paid order whose goods were credited: the same question, the same function. The brief names cancelled orders only. (lead to confirm)
- **Screens:** Tally work or Payments due, Accounts' Home, the cancelled order.
- **Size:** medium. 11 files, 2 migrations, 22 tests, and the isolation lists of a new table.

**5. A kit's value (W20).** Needs: `vs-stock`.
- **Prices** come from the list the order was sold from (`sales_orders.price_list_id`) as they were when it was made. A live list can be changed, so the change log (`price_change_log`) is read, not today's price. (lead to confirm)
- **Schema:** each line of a dispatch keeps how its value was found: its own price, or the whole kit.
- **The brief says** "until each part has a price there, an e-way bill is asked for whenever the whole kit is above the threshold". I read it as: only while a part of that kit has no price.
- **Printed until the CA answers:** each part with the value above. A kit with a part that has no price is printed without a value a part, with one line "Part of a kit worth ₹1,51,200.00 with GST".
- **Size:** medium. 7 files, 2 migrations, 16 tests, of which one property test: the parts always add up to the line.

**6. Put away (W8).** Needs: `vs-stock` for the overview.
- **Figure:** items that stand in a receiving bin, by the same filter as the list it opens. **Command:** `inventory.receipt.put_away`, one receipt, one shelf a line, all or nothing, through the ledger's own movement. The shelf offered is the one that holds the item, else none is chosen.
- **Rights:** as moving stock (`inventory.stock.move`). A Store Manager who receives may not move; she sees the figure and no button. (lead to confirm)
- **Schema:** none; perhaps one index, by its measured plan. **Screens:** the receipt, the overview, the bin offered first when moving.
- **Size:** medium. 8 files, 0 to 1 migration, 12 tests.

**7. Picking (W21, W22, W15).** Needs: `vs-stock`; no schema.
- *Mark ready* names what is not picked and asks. The command refuses a part unless the page says it was read, so that no other way skips the question.
- Leaving with scans asks, by `askBeforeLeaving()`, which `join/two` has.
- A code of another line chooses that line: the look-up is asked for the dispatch and answers which line. On a counted line there is no box for a code today.
- **Size:** small. 6 files, 10 tests.

**8. What waits in each company; cancelled jobs (W44, W46).** Needs: nothing of the three.
- One read with each area's own count over the person's companies, each under the rights held in that company; one place, `moneyCompany()`, shows it.
- A cancelled order without cost **and without revenue** is left out of the jobs, the totals, Home's margins and the report by one filter (`jobFilters()`). One that has either stays, named as cancelled.
- **Size:** small. 9 files, 14 tests, no migration.

#### 9. Two at once

**One order of locks, for every command:** the Tally record, the order, the dealer's credit, the dispatch, the return, the order's payments, then hubs, bins, balances, holds, and the order's needs. The commands that move goods, confirm, release, cancel and match take the order first. Four that change its payments do not take it at all: *Waive*, the platform's plan, its falling due, and the clearing after a cancellation. *Waive*, *Let go* and the follower must take the order first.

| Race | Today | After |
|---|---|---|
| let go (*Waive* today) and send off | both done, 8 of 8 R; no wrong end is possible, since send off looks again | both take the order. One waits: the goods leave, or are refused with the true reason |
| return and a new dispatch | both done, 8 of 8 R | both take the order. The return first: the new dispatch holds what is left. The dispatch first: the return ends only what no dispatch has picked |
| cancel and pay | 6 of 8: paid ₹20,000.00 and cancelled, on no list; 2 of 8: cancelled, the receipt kept back R | the same two ends, and in each the money is on the line |

#### 10. The tests to write first
Each must fail before its point is built.
1. The day itself: invoiced 30 days ago, nothing pressed, the daily look makes it due and one reminder goes.
2. Part paid before its day, for "before dispatch" and "after the invoice".
3. Invoiced on the road, paid, delivered: closed.
4. A dealer inside the limit, one released, one over it: gate, dues, reminders, Tally's match and credit, read side by side at each step of table 1.
5. Two halves, two invoices, two days; the sums to the rupee.
6. Let go: the goods leave, *Payments due* shows the same sum.
7. Credited, before and after the invoice: the order closes, nothing is held, the next customer gets the piece.
8. A kit in three parts, in every order of sending: the values add up to the line; a part without a price asks for the bill.
9. Paid and cancelled, by each of the ways in table 4.
10. The three races, each from both sides.
11. For every new read: who holds neither `procurement.rate.read` nor `finance.cost.read` gets no field for either; no agent runs any of the new commands.

Then stories 2 and 3 of the walk as journeys, with a return, a credit note, a cancelled order and a kit in parts.

#### 11. In which order
- **First, by whoever joins the branches:** clashes 1, 2, 4 and 5.
- **Side by side:** lane A (money) 1, 2, 4, then 3. Lane B (goods) 5, 7, 6. Point 8 can go to either at any time, even now.
- **3 comes last:** it needs the follower of 1, the line of 4 and the shares of 5.
- **Shared by both lanes:** `commands/inventory/dispatch.ts` (2 adds an event, 5 and 7 change *Mark ready*) and `en.json`. Point 5 goes before 2 there.

#### 12. Questions
For the owner or the CA:

| # | Who | Question | What I would do | What waiting costs |
|---|---|---|---|---|
| 1 | CA | Which value stands on the challan of a kit in parts? | the share by the list's prices, as in part 5 | nothing for the building; the words of the paper change later |
| 2 | CA | What may become of money paid on an order that is then cancelled, or whose goods are credited after it was paid? | free words, who and when; no named ways | the line works; no report by kind of settlement |
| 3 | Owner | A dealer released on credit who has no credit days: how many? | the release asks the Executive for them | point 1 can be built; such a dealer cannot be released without an answer |
| 4 | Owner and CA | A customer pays too much. Today the whole receipt is kept back and his goods wait for money that has come. Take what he owes and keep the rest as money to give back? | yes, on the line of point 4 | it is outside the eight points; until then Accounts can only let the goods go |

Everything marked "(lead to confirm)" above I decided.

#### 13. Checks and limits
- **Scripts:** five, each under three minutes, in the scratch folder, on companies 1 to 4 with made-up people. They go with the VM. The database holds their orders: the building needs a fresh one.
- **Two at once** was run 8 times a race on one machine: enough to show an end that is possible, not to rule one out.
- **Tally's side of the dealer's dues** (his ledger synced) was read, not run; the dues in the runs were those entered by hand, so 0.00.
- **The subsidy project** was run to the dispatch's refusal for the panels' numbers, not past it.
- No suite, typecheck or build was run: no code changed. `check-doc-links.py` is clean.
- **Usage:** seat 15, lane 1171, Opus 5.6 at high.

### 25-12-2026, 17:10, the lead: approved, with every choice you marked

This is the plan the walk was missing. The tables of §1 to §5 are the measure, §6 says who owns each answer, and each "(lead to confirm)" stands as you have it: the follower (`finance.order.follow`) in the place of `finance.milestone.refresh`; a dealer by the customer's kind and not by a missing lead; the published terms before the dealer's own days; each invoice a row with its own day; the balance due at the first part made ready; a good piece may be held again under "send it again"; "It was never invoiced"; the returned cost taken off the job; the late receipt and the credited, paid goods on Accounts' line; prices from the change log; *Put away* by who may move stock.

**The faults you found on the way belong in it and are the first to build,** since they lose money quietly today: a payment paid in part before its day (2), the day that nobody looks at (1), the order invoiced on the road (3).

1. **The clashes:** Stock is in `join/two` since 17:05 (`ace4b7fa1`), so clash 4 is half done. Clash 1 and 2 (the payment gate) are settled when `feat/vs-sales` comes, as you say: stock's rule, sales' callers, the person. `feat/vs-returns` follows (5).
2. **Two lanes, side by side:** A, the money: points 1, 2, 4, then 3. B, the goods: 5, 7, 6, and 8. **Lane B's 5, 7 and 8 and lane A's 2 and 4 need neither sales nor returns: they begin now,** from `join/two`. Point 1's plan waits for the gate, point 3 for the returns; the lead says when.
3. **Question 1 and 2** go to the CA; build as you would. **3 and 4** go to the owner today: build 3 as you propose (the release asks for the days); 4 stays out until the answer.
4. The rupee of rounding: no tolerance, as you say. It joins the CA's questions.
5. Lane B works on `fix/fu-goods-parts`; this branch is lane A's. `commands/inventory/dispatch.ts`: B's point 5 before A's point 2 adds its event.

### 25-12-2026, 16:44, the lead: the owner has answered questions 3 and 4

- **3, yes:** the release asks the Executive for the credit days and keeps them as that dealer's.
- **4, yes, and it comes into this slice:** a receipt that is more than the order owes is taken up to what is owed; the rest goes on Accounts' line of point 4 as money to give back, and the goods do not wait for it. One receipt then stands in two places whose sums are the receipt, always: a test holds it, also when the match is undone, when a second receipt comes at the same moment, and when the order is cancelled afterwards. The rest can be settled, or taken by another open order of the same customer if Accounts match it there; it is never moved by itself.

### 25-12-2026, 19:48, the lead: sales is in `join/two`

Clash 1 and 2 are settled: `app.order_dispatch_payment_gate()` ends in `app.order_payment_gate_now()`, the rule stands there alone, and `five-buyers.test.ts` holds the sheet, the list, the order and Home to it. **Point 1, the dealer's plan, may be built**, after points 2 and 4. `app.order_person_reads()` exists; `fix/fu-seller-sees` brings the same: `create or replace`. Point 3 still waits for the returns.

### 25-12-2026, seat 18, lane 1198: what stands, against the plan (taken over from seat 15 at `59c26decc`)

Read in the code and the tests; nothing of it was run by me yet. "Tested" means a test is written, not that I saw it pass.

| Plan | Stands | Tested |
|---|---|---|
| Fault 1, the day nobody looks at | **done**: `finance.order.follow`, `app.orders_to_follow()`, the worker `finance/payments-due` with its schedule before the reminders | yes: the day itself, the hand-over of a long run, one order that fails |
| Fault 2, paid in part before its day | **done**: `followMilestones()`, `fall_due` from part paid | yes, with the reminder |
| Fault 3, invoiced on the road | **done**: the delivery runs the follower | yes |
| Each invoice its own day | **done** (brought forward from point 1): the payment is parted by invoice, in `shareOne()` | yes, pure with a random walk and on the database |
| Point 2, due when ready | **done**: `inventory.dispatch.readied`; the first challan's day; stays due when the dispatch is cancelled; the installation's day | yes |
| Point 2, lane B's change of *Mark ready* before the event | **open**: lane B's branch is looked at when it comes | |
| Point 4, the line | **done**: table `order_money_settlements`, view `order_money_back`, settle and take back, the tab *To give back*, the order, Accounts' Home | yes |
| Point 4, a receipt after the cancellation | **done** | yes |
| Question 4, a receipt larger than the order owes | **half**: taken up to what is owed, the rest on the line or on another order by hand. A receipt for an order that owes **nothing** goes to *To match*, where nobody can match it | yes; the last case is held as it is |
| Point 4, paid goods that were credited | missing, with point 3 | |
| Locks: *Waive* takes the order first | missing | |
| Point 1, the dealer's plan: his own days, 0 days, the published terms first | missing | |
| Point 1, *Let go* | missing | |
| Point 1, the release asks for the days | missing | |
| Point 1, its screens; the dealers' cases of `five-buyers.test.ts` | missing | |
| §6, `OPEN_PAYMENT` in Home's `past-due.ts` and `converter.ts` | missing: both keep their own copy | |
| §6, the copy inside `app.dealer_credit_figures()` | missing, with point 1 | |
| Point 3 | missing: waits for the returns | |
| Races | cancel and pay, two receipts, settle and undo, two settlements, a delivery and a receipt are written; **let go and send off** is missing; return and dispatch waits | |
| Stories 2 and 3 as journeys, pictures | missing: no file of `apps/web/e2e` is touched | |
| Plans at volume | missing: `app.orders_to_follow()` calls a function an order, `order_money_back` is a view over three ledgers | |
| Documents, `db:docs`, `machines:docs`, the help pages | missing: 05, 06, 07 and phase5 still name what the slice dropped | |

### 25-12-2026, 20:03, the lead: the returns are in `join/two` (`b1c09515e`)

**Point 3 (send it again, or credited) may be built** once 1, 2 and 4 stand: all of the plan is open now. `fix/fu-seller-sees` brings `app.goods_with_customer()`, the one answer to "delivered and not all come back": use it or bring it, `create or replace`.

### Where it stands (25-12-2026, seat 18, lane 1198; kept true with every push)

**The next step, in one line:** read the results of the whole security suite on 54332 and of the journeys in the dark theme on 54334 (both started at 18:50 on `c789fb387`), then the phone on 54335.

**Merged into this branch:** `join/two` at `b80598ef2` (by `8601a2209`), with the lead's note (`f0d5cd1fb`). `join/two` had not moved at 17:55. Not in `join/two` and not here: `fix/fu-goods-parts` (`041495935`, lane B), whose change of `app.dispatch_ready()` divides the value of a dispatch before this slice's event of it; and `fix/fu-seller-sees` (nothing here needs its `app.goods_with_customer()`).

**The slice's migrations:** 0526 to 0533, after `join/two`'s 0525, in pairs (schema, then policies and functions): payments and follower (0526, 0527), money to give back (0528, 0529), the dealer's days and *Let go* (0530, 0531), the returns (0532, 0533). No function of theirs is redefined by the migrations that came with `join/two`. None cites its number in code.

| Point | Stands | Tested |
|---|---|---|
| The three faults (the day itself, part paid before its day, invoiced on the road) | done | `order-follow.test.ts`, `reconcile.test.ts`: green |
| 2, due when ready | done | `order-follow.test.ts`, `dispatch.test.ts`: green |
| 4, money to give back, and a receipt larger than the order owes | done, with its tab, its place on the order and Accounts' Home line | `give-back.test.ts`: green |
| 1, the dealer's own days, *Let go*, the release that asks for days | done, with its screens; the dealers' cases of `five-buyers.test.ts` rewritten | `dealer-days.test.ts` (18), `five-buyers.test.ts`: green; `dealerSteps` in `plan-milestones.test.ts` |
| 3, send it again, or credited: tables, functions, commands, queries, events | done | `goods-credited.test.ts` (20 cases, 5 of them races from both sides with counts, and the dealer's story of the brief in rupees): green |
| 3, the old tests it changes (`returns`, `return-work`, `dispatch`) | done | green |
| 3, the screens: the question when goods come in, *What the customer gets* on the return, the tab *Credit notes*, *Goods that were credited* on the order, the Home line, the search for a credit note's order | done | the web's unit tests whole: 6,077 green |
| 3, the security lists of the new table, view and functions | done | `packages/db` whole suite: 125 of 130 files green on `3fd5f02b0`'s text; the five were mended after and are green |

**Missing:** the pictures (the lead's, on Linux); what *Checks* names as not run.

**Documents:** done (04, 05, 06, 07, phase3 §9.1, phase5 §6.1 and §7.1, `docs/data`, `docs/state-machines`, the help of Tally work and Returns, Accounts' guide).

**Checks, and on which commit:**

| Check | Result |
|---|---|
| Typecheck of contracts, db, ui, domain and web | clean (`4647de107`) |
| Unit tests of `packages/domain`, `db` and `contracts` | 5,018, 259 and 408 green (`9083009d2`) |
| The web's unit tests | 6,713 green, 1 red on `4a72e53ad`: `ask-start.test.ts` of `join/two`, which this slice does not touch (`doors.test.ts` timed out once beside the suites and is green alone) |
| `packages/db`, the whole suite, on 54331 | on `8601a2209`: 4,125 green, 3 red, all three the privacy register asking after `stock_return_lines.answer`; named since, and that file is green (8) |
| `packages/domain`, the whole suite, on 54331 | on `8601a2209`: 5,696 green, 4 red: three tests that did not yet say what the slice asks (the days with a release, `noteRoom`, a list longer than a page on an aged database), mended since; and the tie of "dealers over their limit" |
| `apps/web`, the security suite, on 54331 | 1,315 green, 1 red: the new page was not in the inventory of `phase5.ts`; named since, that file green (49) |
| Four of `packages/domain`'s files and all of its queries, again | 1,762 green, 1 red: `claim-work.test.ts` finds by chance a made-up number twice on an aged database |
| `pnpm build` | passes |
| `pnpm --filter web js-budget` | one page without a budget: `/finance/reconciliation/[voucherId]/left-over`, 178.9 kB. The file is the owner's, so its line is not written here: 188 kB (its size and 5 %) |
| The journeys, light, on 54333 (`4647de107`) | 59 green, 6 red, mended since and run again in the dark theme: a button's spoken name did not hold its words (a real fault, two more of the kind found with it), a dealer's order planned by its own days in `finance` and `reconciliation`, and `dispatch-gates`, whose rows the seed of `home-work.ts` removed |
| eslint | clean on `packages/db`, `packages/domain`, the web's `e2e` and on every other file that the slice changes; not whole |
| copy-lint, prettier on what was touched | clean |
| `check-doc-links.py` | two bad links, both of `join/two` (`fu-label-files.md`, `vs-customers.md`) |

**The plans at volume** (`packages/domain/tests/spike/goods-money-explain.ts`, 54331, 30,284 orders of one company, 38,617 matches, 1,237 orders with money to give back, 450 credit notes to write; 100 runs each on the reader pool, while unit tests ran beside them):

| Read | p50 | p95 |
|---|---|---|
| Money to give back: first page, searched, counted | 139, 162, 188 ms | 212, 242, 234 ms |
| Credit notes to write: first page, counted | 162, 131 ms | 220, 178 ms |
| Tally work's counts, all tabs | 223 ms | 332 ms |
| Accounts' Home | 216 ms | 247 ms |
| One order's money, credited goods, payments | 27, 29, 35 ms | 32, 40, 46 ms |
| The orders a record may name | 81 ms | 111 ms |
| The dealers, judged at once | 72 ms | 101 ms |
| The platform's morning list (once a day, no person waits) | 630 ms | 746 ms |

No function is called row by row in the lists: `EXPLAIN (ANALYZE)` shows index scans of the matches, and the cost is the row rule of `reconciliation_links` and `payments`, which reads the company's orders once for each branch of the sum (about 25 ms each at this size). An order's own reads execute in under 1 ms; the rest is planning. Only the counts of Tally work pass 300 ms at their 95th percentile.

**Databases:** 54331 is the working one (migrated to 0533 as committed; the functions were replaced in place while they were written, so a fresh one is the proof). 54332 has the whole suite, 54333 the light journeys, 54334 the dark ones; 54335 is empty, for the phone.

**Decided here, beyond the plan:**
- *Dealers:* they follow the published dealers' terms whatever the lead's line of business; a customer without a lead who is no dealer follows the standard terms. The release always asks for days when the dealer has none. Only a payment due before dispatch can be let go. The oldest unpaid invoice is judged by its own share.
- *One answer for each line of a return.* A complete order whose goods are credited goes to "dispatched", also when nothing stays with the customer; "invoiced" and "closed" keep their state. An order all of whose goods came back credited and were never invoiced closes without a sale.
- *The credited value* is the share of the dispatch line's value; the last return takes what is left of the order's total, so the sums hold to the paisa.
- *Credit notes* answer the returns first come, first answered: one each, or by their sum; a rupee is allowed there alone. A note may be as large as the order's total less earlier notes and never invoiced goods. What was paid of it goes to money to give back; what was waived is neither owed nor given back. A cancelled order with a sale takes its note with nothing applied, and has a line until it does.
- *"It was never invoiced"* lowers what no invoice asks for, the last payment first, and has no undo; a later sale and its note cancel out. The dealer's room for credit leaves such goods out.
- *A changed answer:* to credited it frees what waits, then the newest hold, and is refused once picked; back to sent again it is refused once a note or "never invoiced" rests on it.
- *Three breaks of `join/two`* were mended on the way: `home-waiting.ts` and `home-work.test.ts` (in `f079d1ef3`), and the seed of the six homes, `e2e/setup/home-work.ts`, which used the ids of `dispatch-gates` and removed its orders (one line, in `b4d13a33a`). "Dealers over their limit" in `home-work.test.ts` fails on an aged database by a tie; it is not of this slice.

## Review
