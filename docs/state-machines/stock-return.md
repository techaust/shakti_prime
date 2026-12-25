# Stock return state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`stock_returns.state`. Goods back from a customer after a delivered dispatch, or sent back to the supplier from a posted receipt; written only by the return definers.

Sources: docs/03-roadmap-appendix/phase3.md §9.1; BLUEPRINT §16 (cancellation after dispatch); PRD INV-06.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `draft` | initial | Lines and serials chosen; nothing has moved. |
| `received` | – | A customer's goods are in the hub's quarantine bin, each line awaiting a decision. |
| `closed` | terminal | Every line of a customer return is decided: to storage, to leftover stock or written off. |
| `sent` | terminal | The goods left for the supplier; the purchase order is partly received again. |
| `cancelled` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `create` *(proposed)* | (new) → `draft` | the permission of `inventory.stock.adjust` for a customer return, `procurement.grn.write` for a supplier return, named by the input | – | – | – |
| `update` *(proposed)* | `draft` → `draft` | the permission of `inventory.stock.adjust` for a customer return, `procurement.grn.write` for a supplier return, named by the input | – | – | – |
| `receive` *(proposed)* | `draft` → `received` | `inventory.stock.adjust` at entity scope or wider | a customer return | `quarantine`: what left at a cost by `return_customer` into the hub's quarantine bin at the unit cost its issue left with (serials `faulty`; the ledger also asks `inventory.warranty.write`); what left as leftover stock by `surplus_in` at zero into the hub's surplus bin, decided to leftover stock at once; `order_return`: the order's delivered quantity falls; each line is answered: sent again, so it is back on order, queued now, or credited, which ends that part of the order (`reservation_needs.qty_ended`) and tells Accounts to write a credit note; the sales order's `return`, `return_all` or `return_credited` fires, or none where an invoiced order's goods are credited | `inventory.return.received` |
| `dispose` *(proposed)* | `received` → `received` | `inventory.stock.adjust` at entity scope or wider | part of a line is still undecided after this decision | `decide`: part of a line to a storage bin (`return_customer` transfer), to leftover stock (a write-off and `surplus_in` at zero) or written off with a reason (`return_customer` out) | – |
| `close` *(proposed)* | `received` → `closed` | `inventory.stock.adjust` at entity scope or wider | every line is decided with this decision | – | `inventory.return.closed` |
| `send` *(proposed)* | `draft` → `sent` | `procurement.grn.write` at entity scope or wider | a supplier return | `issue_supplier`: serials set aside into the hub's quarantine bin and sent (`return_supplier`), untracked stock straight out of its bin, at the moving average; the ledger also asks `procurement.po.write`; `unreceive`: each purchase order line's received quantity falls by what went back; the purchase order's `return_goods` fires | `inventory.return.sent` |
| `cancel` *(proposed)* | `draft` → `cancelled` | the permission of `inventory.stock.adjust` for a customer return, `procurement.grn.write` for a supplier return, named by the input | a reason is given | – | `inventory.return.cancelled` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `stock_return_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `stock_returns.state` and the time to `stock_returns.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `create`: A customer return from a delivered delivery or collection of an order partly or wholly dispatched, invoiced or closed, up to what each line left with the customer; a supplier return from a posted receipt whose purchase order is not closed, up to what each line brought in. Numbered per company from 1 with no gaps.
- `update`: The reason and the lines of a draft.
- `close`: Fired by the decision that leaves nothing undecided, or by a receipt that brings everything back as leftover stock.
- `send`: Above the e-way bill threshold, the e-way bill, the vehicle and a validity not passed (the lead, 01-12-2026, point 12 (b)).

## Diagram

```mermaid
stateDiagram-v2
  [*] --> draft : create
  draft --> draft : update
  draft --> received : receive
  received --> received : dispose
  received --> closed : close
  draft --> sent : send
  draft --> cancelled : cancel
  closed --> [*]
  sent --> [*]
  cancelled --> [*]
```
