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

_In progress: the code of the four branches is read; the life of an order is being run on the database next._

Found so far, from the code:
- A payment "so many days after the invoice" falls due only when a voucher is matched or taken back on or after its day (`bringDue()`); the daily scan that `phase5.md:324` names was never built.
- A payment paid in part before it fell due stays `part_paid` with no day, and *Payments due* and the reminders leave it out for good.
- An order invoiced in Tally before its last delivery is recorded stays "Delivered": nothing marks it invoiced when the delivery comes.
- A customer's return is refused once the order is invoiced (`return_order_invoiced`), which is when a credit note is written.
- `feat/vs-stock`, `feat/vs-returns` and `feat/vs-sales` each redefine `app.order_dispatch_payment_gate()`.

## Review
