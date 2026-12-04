# Dispatch state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`dispatches.state`. One consignment of a sales order from one hub; a split dispatch is several rows.

Sources: BLUEPRINT §8.4, §19 item 2; PRD INV-05, CRM-08, PRJ-02; DATABASE §6.5 `dispatches`.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `draft` | initial | – |
| `ready` | – | – |
| `in_transit` | – | – |
| `delivered` | terminal | – |
| `cancelled` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `create` | (new) → `draft` | `inventory.dispatch.write` | – | – | – |
| `pick` *(proposed)* | `draft` → `draft` | `inventory.dispatch.write` at entity scope or wider | – | `pick`: the order line's reservations become `picked` and their stock moves to the hub's dispatch bin (`pick`); a transfer picks the hub's free stock | – |
| `eway.record` *(proposed)* | `draft` → `draft` | `inventory.eway.write` | – | `record_eway`: a new `eway_bills` row with the number, validity and vehicle (append-only: an extension is a new row, and the dispatch reads the latest); the bill's vehicle becomes the dispatch's | – |
| `eway.record` *(proposed)* | `ready` → `ready` | `inventory.eway.write` | – | `record_eway`: a new `eway_bills` row with the number, validity and vehicle (append-only: an extension is a new row, and the dispatch reads the latest); the bill's vehicle becomes the dispatch's | – |
| `eway.record` *(proposed)* | `in_transit` → `in_transit` | `inventory.eway.write` | – | `record_eway`: a new `eway_bills` row with the number, validity and vehicle (append-only: an extension is a new row, and the dispatch reads the latest); the bill's vehicle becomes the dispatch's | – |
| `ready` *(proposed)* | `draft` → `ready` | `inventory.dispatch.write` | – | – | `print.document.requested` |
| `depart` | `ready` → `in_transit` | `inventory.dispatch.write` | e-way bill gate: above ₹50000.00 consignment value, the latest e-way bill is recorded, names the vehicle the dispatch leaves in and has a validity begun and not yet passed (`app.dispatch_gate()` checks it again); no payment due before dispatch is outstanding (FN1, `app.order_dispatch_payment_gate()`); a delivery or a collection waits until the order's loan reaches its configured state, and while a turned-down loan is neither replaced nor waived (CRM-08, `app.order_loan_gate()`; no answer waits); where the order's project (else its quote) is under a DCR scheme, every picked solar module is a DCR item with its ALMM reference, tracked by serial, each serial with its DCR certificate number (PRJ-02, `dcrSerialCheck()`) | `issue_stock`: stock movements out of the hub (append-only ledger); `watch_eway_validity`: alert when the e-way bill validity would lapse in transit; `emit`: event for the dispatched WhatsApp message | `inventory.dispatch.departed` |
| `deliver` | `in_transit` → `delivered` | `inventory.dispatch.write` | the "materials arrived" photo is recorded | `advance_order`: fire `dispatch.partial` or `dispatch.complete` on the sales order | `inventory.dispatch.delivered` |
| `arrive` | `in_transit` → `delivered` | `inventory.dispatch.arrive` | the "materials arrived" photo is recorded | `advance_order`: fire `dispatch.partial` or `dispatch.complete` on the sales order | `inventory.dispatch.delivered` |
| `cancel` | `draft`, `ready` → `cancelled` | `inventory.dispatch.write` | a reason is given | `release_pick`: return picked stock to its bins | `inventory.dispatch.cancelled` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `dispatch_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `dispatches.state` and the time to `dispatches.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `create`: Against a confirmed or partially dispatched sales order, from its active reservations in one hub; or a transfer between two hubs, with no order.
- `pick`: D2: picked by scan, a serial only from a reservation of its order line.
- `eway.record`: Accounts generates the e-way bill in Tally or on the portal and enters it here.
- `eway.record`: An extension when the validity would lapse in transit.
- `ready`: Picked and packed; the challan can print.
- `deliver`: Question 7 (a): whoever holds `inventory.dispatch.write` records the arrival with its photo until the field app (Phase 4). A transfer arrives in the receiving hub's receiving bin and fires nothing on an order.
- `arrive`: F3 (phase 4 §8.4): the field engineer's `deliver`, from the app, for a delivery of their own job's order (`own`: `app.project_is_mine()`), with the photo they took at the site; never a transfer or a collection. `app.dispatch_arrive()` runs the same body as `deliver`.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> draft : create
  draft --> draft : pick
  draft --> draft : eway.record
  ready --> ready : eway.record
  in_transit --> in_transit : eway.record
  draft --> ready : ready
  ready --> in_transit : depart
  in_transit --> delivered : deliver
  in_transit --> delivered : arrive
  draft --> cancelled : cancel
  ready --> cancelled : cancel
  delivered --> [*]
  cancelled --> [*]
```
