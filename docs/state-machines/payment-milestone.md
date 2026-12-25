# Payment milestone state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`payment_milestones.state`. One step of an order's payment terms: its share of the total, when it falls due and whether a customer loan may hold it back. An unpaid before-dispatch milestone keeps the order's dispatch from leaving until the Executive lets the goods go (`app.order_dispatch_payment_gate()`).

Sources: docs/03-roadmap-appendix/phase5.md §5, §6.1, question 6 (a); PRD FIN-01; DATABASE §6.7 `payment_milestones`.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `pending` | initial | Waits for its due rule, or for a customer loan that holds it back. |
| `due` | – | – |
| `part_paid` | – | Tally receipts paid part of it (TC3). |
| `paid` | – | – |
| `waived` | terminal | – |
| `cancelled` | terminal | Its order was cancelled while it still waited for money. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `plan` | (new) → `pending` | `finance.payment.write` at entity scope or wider or the platform | – | `split`: the order's total shared by the steps: fixed amounts first, then the percentages of the rest, each rounded to the rupee, the last taking what is left, so the milestones add up to the total | – |
| `fall_due` | `pending` → `due` | `finance.payment.write` at entity scope or wider or the platform | its due rule's moment has come (the order confirmed, ready to dispatch, installed, or the days after the invoice passed), and the order's loan does not hold it back (its loan gate, `sanctioned` or `disbursed`, not yet reached by the loan `app.order_loan_gate()` names, unless no loan is on the order or its gates were waived) | `set_due_on`: record the day it fell due (IST) | – |
| `fall_due` | `part_paid` → `part_paid` | the platform only | its due rule's moment has come (the order confirmed, ready to dispatch, installed, or the days after the invoice passed), and the order's loan does not hold it back (its loan gate, `sanctioned` or `disbursed`, not yet reached by the loan `app.order_loan_gate()` names, unless no loan is on the order or its gates were waived) | `set_due_on`: record the day it fell due (IST) | – |
| `uninvoice` *(proposed)* | `due` → `pending` | the platform only | – | `clear_due_on`: forget the day of the invoice that went | – |
| `uninvoice` *(proposed)* | `part_paid` → `part_paid` | the platform only | – | `clear_due_on`: forget the day of the invoice that went | – |
| `uninvoice` *(proposed)* | `paid` → `paid` | the platform only | – | `clear_due_on`: forget the day of the invoice that went | – |
| `pay_part` *(proposed)* | `pending`, `due`, `part_paid` → `part_paid` | the platform only | – | – | – |
| `pay` | `pending`, `due`, `part_paid` → `paid` | the platform only | – | – | – |
| `unpay_part` *(proposed)* | `paid` → `part_paid` | the platform only | – | – | – |
| `unpay` *(proposed)* | `part_paid`, `paid` → `due` | the platform only | it fell due before it was paid (`due_on` is set) | – | – |
| `unpay_pending` *(proposed)* | `part_paid`, `paid` → `pending` | the platform only | it was paid before it fell due (`due_on` is not set) | – | – |
| `let_go` | `pending`, `due` → `due` | `finance.payment.write` at all scope or wider | a reason is given; the dispatch waits for it: it is asked for before dispatch and was not let go yet | `set_let_go`: keep who let the goods go, when and why (audited); a dispatch no longer waits for it, what is owed stays, and it is due from that day where it had no day | `finance.milestone.let_go` |
| `let_go` | `part_paid` → `part_paid` | `finance.payment.write` at all scope or wider | a reason is given; the dispatch waits for it: it is asked for before dispatch and was not let go yet | `set_let_go`: keep who let the goods go, when and why (audited); a dispatch no longer waits for it, what is owed stays, and it is due from that day where it had no day | `finance.milestone.let_go` |
| `waive` | `pending`, `due`, `part_paid` → `waived` | `finance.payment.write` at all scope or wider | a reason is given | `set_waiver`: keep who waived it, when and why (audited); a dispatch no longer waits for it | `finance.milestone.waived` |
| `cancel` *(proposed)* | `pending`, `due`, `part_paid` → `cancelled` | the platform only | – | – | – |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `payment_milestone_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `payment_milestones.state` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `plan`: Planned once per order from the company's current terms for its segment (or the named default), by the platform when the order is confirmed or by Accounts by hand.
- `fall_due`: An on-confirmation milestone falls due as it is planned; every other one when the platform follows its order (`finance.order.follow`): after the first challan, a delivery, a match, a move of its loan, and once a day.
- `fall_due`: Paid in part before its day: it stays part paid, and what is left is asked for from that day.
- `uninvoice`: The match of the invoice it asked for was undone, so it waits for another.
- `uninvoice`: As above, for one paid in part.
- `uninvoice`: As above, for one paid whole: should its payment be undone too, it waits for an invoice.
- `pay_part`: A Tally receipt applied to it, short of its amount (TC3).
- `pay`: Tally receipts applied to it reach its amount (TC3).
- `unpay_part`: A receipt or credit note applied to it was undone and others still pay part of it (TC3).
- `unpay`: Every receipt or credit note applied to it was undone; it is due again (TC3).
- `unpay_pending`: Every receipt or credit note applied to it was undone before it fell due; it waits again (TC3).
- `cancel`: The platform, when its order is cancelled (`finance.order.settle_cancelled` on `sales.order.cancelled`).

## Diagram

```mermaid
stateDiagram-v2
  [*] --> pending : plan
  pending --> due : fall_due
  part_paid --> part_paid : fall_due
  due --> pending : uninvoice
  part_paid --> part_paid : uninvoice
  paid --> paid : uninvoice
  pending --> part_paid : pay_part
  due --> part_paid : pay_part
  part_paid --> part_paid : pay_part
  pending --> paid : pay
  due --> paid : pay
  part_paid --> paid : pay
  paid --> part_paid : unpay_part
  part_paid --> due : unpay
  paid --> due : unpay
  part_paid --> pending : unpay_pending
  paid --> pending : unpay_pending
  pending --> due : let_go
  due --> due : let_go
  part_paid --> part_paid : let_go
  pending --> waived : waive
  due --> waived : waive
  part_paid --> waived : waive
  pending --> cancelled : cancel
  due --> cancelled : cancel
  part_paid --> cancelled : cancel
  waived --> [*]
  cancelled --> [*]
```
