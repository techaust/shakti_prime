# Serial state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`serials.state`, kept with `serials.bin_id` by the ledger's definer `app.stock_move()` as each movement posts. One serial moves per movement; a serial is in one bin while the company holds it and in none once it has left. R3's installed-base import enters a serial sold before go-live directly as `with_customer`, with no movement.

Sources: docs/03-roadmap-appendix/phase3.md §5, §6.2; BLUEPRINT §8.4; PRD INV-02, INV-08; DATABASE §6.5 `serials`.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `in_stock` | initial | In a bin of a hub, free or held. |
| `reserved` | – | Set aside for an order line (H2). |
| `picked` | – | Moved to the hub's dispatch bin for a dispatch (D2). |
| `in_transit` | – | Left the hub on a delivery or a collection, until it is delivered (D2). |
| `with_customer` | – | Delivered; its warranty runs from the delivery (D2, R3). |
| `faulty` | – | Back from a customer as a fault, in quarantine (R3). |
| `with_supplier` | – | Sent to the supplier under their warranty or returned to them (R3, R2). |
| `scrapped` | – | Written off by an adjustment, damage or a count; a reversal or a later find brings it back. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `stock_in` | (new) → `in_stock` | `inventory.stock.adjust` at entity scope or wider | – | `create_serial`: the serial enters the bin of its movement |
| `transfer` | `in_stock` → `in_stock` | `inventory.stock.move` at entity scope or wider | the serial is in the bin the movement takes it from | `move_bin`: the serial's bin becomes the movement's |
| `scrap` | `in_stock`, `faulty` → `scrapped` | `inventory.stock.adjust` at entity scope or wider | the serial is in the bin the movement takes it from | `clear_bin`: the serial leaves its bin |
| `reinstate` | `scrapped` → `in_stock` | `inventory.stock.adjust` at entity scope or wider | – | `move_bin`: the serial's bin becomes the movement's |
| `reserve` *(proposed)* | `in_stock` → `reserved` | `sales.order.confirm` or the platform | – | – |
| `release` *(proposed)* | `reserved` → `in_stock` | `inventory.stock.adjust` at entity scope or wider or the platform | – | – |
| `pick` *(proposed)* | `in_stock`, `reserved` → `picked` | `inventory.dispatch.write` at entity scope or wider | – | – |
| `unpick` *(proposed)* | `picked` → `in_stock` | `inventory.dispatch.write` at entity scope or wider | – | – |
| `depart` *(proposed)* | `picked` → `in_transit` | `inventory.dispatch.write` at entity scope or wider | – | – |
| `transfer_out` *(proposed)* | `picked` → `in_stock` | `inventory.dispatch.write` at entity scope or wider | – | – |
| `arrive` *(proposed)* | `in_transit` → `in_stock` | `inventory.dispatch.write` at entity scope or wider | – | – |
| `deliver` *(proposed)* | `in_transit` → `with_customer` | `inventory.dispatch.write` at entity scope or wider | – | – |
| `replace` *(proposed)* | `in_stock` → `with_customer` | `inventory.stock.move` at entity scope or wider | – | – |
| `return_customer` *(proposed)* | `with_customer` → `faulty` | `inventory.warranty.write` at entity scope or wider | – | – |
| `return_faulty` *(proposed)* | `with_customer` → `faulty` | `inventory.warranty.write` at entity scope or wider | – | – |
| `repair` *(proposed)* | `faulty` → `in_stock` | `inventory.stock.adjust` at entity scope or wider | – | – |
| `rma_raise` *(proposed)* | `faulty` → `with_supplier` | `procurement.po.write` at entity scope or wider | – | – |
| `supplier_return` *(proposed)* | `in_stock` → `faulty` | `procurement.po.write` at entity scope or wider | – | – |
| `supplier_return_held` *(proposed)* | `in_stock` → `with_supplier` | `procurement.po.write` at entity scope or wider | – | – |
| `settle` *(proposed)* | `with_supplier` → `scrapped` | `procurement.grn.write` at entity scope or wider | – | – |
| `leftover` *(proposed)* | `with_customer`, `scrapped` → `in_stock` | `inventory.stock.adjust` at entity scope or wider | – | – |
| `reuse` *(proposed)* | `in_stock` → `in_transit` | `inventory.dispatch.write` at entity scope or wider | – | – |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `serial_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `serials.state` and the time to `serials.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `stock_in`: Opening stock or an adjustment gain of a new serial number (H1); a goods receipt (U2).
- `transfer`: Moved between two bins of a hub, or back by the reversal of such a move (H1); a transfer's arrival from the transit hub's bin into the receiving hub's receiving bin (D2).
- `scrap`: An adjustment loss, damage or a count loss, or the reversal of the movement that brought it in (H1); a returned serial written off from quarantine (`return_customer` out, R3 and R2); a leftover written off out of a surplus bin (`damage`, R2).
- `reinstate`: An adjustment gain or a count of the same serial number, or the reversal of the loss (H1).
- `reserve`: H2: confirming an order, or the backorder fill, sets the serial aside.
- `release`: H2: a released or lapsed reservation frees the serial.
- `pick`: D2: picked by scan into the dispatch bin.
- `unpick`: D2: a cancelled dispatch puts picked stock back.
- `depart`: D2: a delivery or a collection departs through the e-way bill gate (`issue`).
- `transfer_out`: D2: a transfer departs into the transit hub's bin for the pair (`issue`), in stock there until it arrives.
- `arrive`: Not fired: a transfer stays in stock through the transit hub (`transfer_out`), and arrives by `transfer`.
- `deliver`: D2: delivered with the arrival photo; the warranty runs from today.
- `replace`: R3: issued from stock as a warranty replacement.
- `return_customer`: R2: a customer return received into the hub's quarantine bin on R3's `return_customer` row, until the Inventory Manager decides.
- `return_faulty`: R3: the failed serial of a claim comes back into quarantine.
- `repair`: R3 and R2: found sound and moved back to storage (`return_customer` transfer out of quarantine; it loses its customer).
- `rma_raise`: R3: sent to the supplier under their warranty.
- `supplier_return`: R2: returned to the supplier against its receipt: set aside into the hub's quarantine bin (`return_supplier` transfer), then sent by R3's `return_supplier` out row (`rma_raise`'s path) in the same batch.
- `supplier_return_held`: R2: received into a quarantine bin of the hub (dead on arrival) and returned to the supplier against its receipt from where it is, by R3's `return_supplier` out row, which R2 opens to `in_stock` too.
- `settle`: R3: the supplier's credit or replacement settles it; a replacement is a new serial.
- `leftover`: R2: a delivered serial back as a leftover, or a returned one written off and kept, into the hub's surplus bin at zero value (`surplus_in`); it loses its customer.
- `reuse`: R2: a leftover held for a dispatch leaves with it at zero value, straight out of the surplus bin (`surplus_out`).

## Diagram

```mermaid
stateDiagram-v2
  [*] --> in_stock : stock_in
  in_stock --> in_stock : transfer
  in_stock --> scrapped : scrap
  faulty --> scrapped : scrap
  scrapped --> in_stock : reinstate
  in_stock --> reserved : reserve
  reserved --> in_stock : release
  in_stock --> picked : pick
  reserved --> picked : pick
  picked --> in_stock : unpick
  picked --> in_transit : depart
  picked --> in_stock : transfer_out
  in_transit --> in_stock : arrive
  in_transit --> with_customer : deliver
  in_stock --> with_customer : replace
  with_customer --> faulty : return_customer
  with_customer --> faulty : return_faulty
  faulty --> in_stock : repair
  faulty --> with_supplier : rma_raise
  in_stock --> faulty : supplier_return
  in_stock --> with_supplier : supplier_return_held
  with_supplier --> scrapped : settle
  with_customer --> in_stock : leftover
  scrapped --> in_stock : leftover
  in_stock --> in_transit : reuse
```
