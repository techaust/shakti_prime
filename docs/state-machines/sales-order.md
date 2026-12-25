# Sales order state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`sales_orders.state`. The backbone of fulfilment: reservations, dispatches, proforma, payment milestones and projects hang off it.

Sources: docs/03-roadmap-appendix/backend-weeks-3-5.md §7.4; docs/03-roadmap-appendix/phase1.md §8.3; BLUEPRINT §8.3; PRD SAL-06, SAL-07.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `draft` | initial | – |
| `confirmed` | – | – |
| `partially_dispatched` | – | Some lines delivered; backorders stay open. |
| `dispatched` | – | – |
| `invoiced` | – | Linked to the Tally sales voucher (Phase 5 sync). |
| `closed` | – | – |
| `cancelled` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `create` | (new) → `draft` | `sales.order.create` or the platform | from an accepted quote, or a dealer account ordering without a quote | `copy_lines`: from a quote, its lines copied with their prices and tax snapshot; a dealer's order priced from the live list of the dealer's tier and taxed by the engine; `number`: `so_no` from the series | `sales.order.created` |
| `credit.hold` *(proposed)* | `draft` → `draft` | `sales.order.confirm` | the dealer credit check blocks the confirmation and no release lets it through (the hold keeps the rule and its facts) | `set_credit_hold`: keep `credit_held_at`, the rule and the facts its sentence names (the limit and the exposure, or the overdue invoice); the order stays a draft | `sales.order.credit_held` |
| `credit.release` | `draft` → `draft` | `sales.credit.release` at all scope or wider | a reason is given; the order is held for credit (`credit_held_at` is set) | `set_credit_release`: set `credit_release_by` to the Executive and keep the reason (audited); clear the hold, so the next confirmation passes the check once | `sales.order.credit_released` |
| `confirm` | `draft` → `confirmed` | `sales.order.confirm` | dealer credit check: block when outstanding + confirmed-unpaid orders + this order > `credit_limit`, or the oldest unpaid invoice is older than `credit_days`, or no limit is set; the block names the limit or the invoice; passes when an Executive set `credit_release_by` with a reason | `win_lead`: an order of a lead wins the lead (`crm.opportunity.win`), and ends its open callbacks and nurture calls; `accrue_commission`: the lead's referral partner earns commission by the partner's rule in force that day (`commission_accruals`); `request_reservations`: reservations requested (Phase 3) | `sales.order.confirmed` |
| `dispatch.partial` | `confirmed`, `partially_dispatched` → `partially_dispatched` | the platform only | – | – | – |
| `dispatch.complete` | `confirmed`, `partially_dispatched` → `dispatched` | the platform only | – | – | – |
| `return` *(proposed)* | `confirmed`, `partially_dispatched`, `dispatched`, `invoiced`, `closed` → `partially_dispatched` | the platform only | – | – | – |
| `return_all` *(proposed)* | `confirmed`, `partially_dispatched`, `dispatched`, `invoiced`, `closed` → `confirmed` | the platform only | – | – | – |
| `return_credited` *(proposed)* | `confirmed`, `partially_dispatched`, `dispatched` → `dispatched` | the platform only | – | – | – |
| `invoice` | `dispatched` → `invoiced` | the platform only | a Tally sales voucher is linked | – | – |
| `close` | `invoiced` → `closed` | `sales.order.confirm` or the platform | payments are settled (nothing remains due) | – | – |
| `close_returned` *(proposed)* | `dispatched` → `closed` | the platform only | every piece came back, was credited and was never invoiced, so no Tally sales voucher is to come (`app.order_goods_gone()`); payments are settled (nothing remains due) | – | – |
| `uninvoice` *(proposed)* | `invoiced` → `dispatched` | the platform only | no Tally sales voucher is linked any more | – | – |
| `reopen` *(proposed)* | `closed` → `invoiced` | the platform only | payments are no longer settled, or no Tally sales voucher is linked any more though goods stay to be invoiced | – | – |
| `cancel` | `draft`, `confirmed` → `cancelled` | `sales.order.cancel` at entity scope or wider | a reason is given; no dispatch is in draft, ready or in transit, and nothing delivered stays with the customer (every delivered quantity returned: `app.order_dispatch_active()`) | `cancel_commission`: a confirmed order's commission is cancelled; the lead stays won; `release_reservations`: release reservations (Phase 3) | `sales.order.cancelled` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `sales_order_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `sales_orders.state` and the time to `sales_orders.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `create`: `sales.quote.accept` makes the draft as the person who records the signed copy (the platform will, for a WhatsApp acceptance in Phase 2); `sales.order.create` makes a dealer order without a quote.
- `credit.hold`: Fired by `sales.order.confirm` in place of `confirm` when the credit check blocks: a hold is kept, not refused.
- `dispatch.partial`: Driven by the dispatch machine (Phase 3) when a dispatch is delivered and lines remain; the e-way bill gate is on the dispatch.
- `dispatch.complete`: Driven by the dispatch machine when the last line is delivered.
- `return`: R2: a customer return is received and something delivered stays with the customer; what is sent again is back on order. Also from an order invoiced or closed, whose next delivery invoices it again.
- `return_all`: R2: a customer return is received, some of it is sent again and nothing delivered stays with the customer; the order may then be cancelled (BLUEPRINT §16), with no reservation restored to it.
- `return_credited`: What came back is credited and nothing is left to send (`app.order_line_left()`), so the order is complete without it. An order invoiced or closed keeps its state.
- `invoice`: Tally sync (Phase 5) links the voucher by Buyer Order No.
- `close`: The platform closes an invoiced order as its last payment is reconciled (TC3).
- `close_returned`: Accounts said that the goods, all credited, were never invoiced: the order is over without a sale.
- `uninvoice`: Its last sales voucher was unlinked, or changed or removed in Tally (TC3).
- `reopen`: A payment or the sales voucher it was closed on was undone (TC3); the platform then takes it back further when the voucher went.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> draft : create
  draft --> draft : credit.hold
  draft --> draft : credit.release
  draft --> confirmed : confirm
  confirmed --> partially_dispatched : dispatch.partial
  partially_dispatched --> partially_dispatched : dispatch.partial
  confirmed --> dispatched : dispatch.complete
  partially_dispatched --> dispatched : dispatch.complete
  confirmed --> partially_dispatched : return
  partially_dispatched --> partially_dispatched : return
  dispatched --> partially_dispatched : return
  invoiced --> partially_dispatched : return
  closed --> partially_dispatched : return
  confirmed --> confirmed : return_all
  partially_dispatched --> confirmed : return_all
  dispatched --> confirmed : return_all
  invoiced --> confirmed : return_all
  closed --> confirmed : return_all
  confirmed --> dispatched : return_credited
  partially_dispatched --> dispatched : return_credited
  dispatched --> dispatched : return_credited
  dispatched --> invoiced : invoice
  invoiced --> closed : close
  dispatched --> closed : close_returned
  invoiced --> dispatched : uninvoice
  closed --> invoiced : reopen
  draft --> cancelled : cancel
  confirmed --> cancelled : cancel
  cancelled --> [*]
```
