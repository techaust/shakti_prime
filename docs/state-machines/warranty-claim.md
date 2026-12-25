# Warranty claim state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`warranty_claims.state`. Raised on a customer or serial; the replacement comes from stock and the supplier RMA follows. Until job costing exists (Phase 5) the replacement's cost and the supplier's credit stay on the claim's restricted costs (`warranty_claim_costs`, `finance.cost.read`; phase3 §2 question 10 (a)).

Sources: BLUEPRINT §8.4, §19 item 2; PRD INV-08; DATABASE §6.5 `warranty_claims`; docs/03-roadmap-appendix/phase3.md §7.5, §14.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `raised` | initial, *proposed* | Step 1: the claim is raised on a customer or serial. |
| `serial_identified` | *proposed* | Step 2: the failed serial is identified. |
| `replacement_issued` | *proposed* | Step 3: a replacement is issued from stock. |
| `rma_raised` | *proposed* | Step 4: a supplier RMA is raised under the supplier's warranty terms. |
| `closed` | terminal, *proposed* | Step 5: supplier credit or a replacement is received. |
| `rejected` | terminal, *proposed* | Out of warranty or not a fault. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `raise` | (new) → `raised` | the permission of `inventory.warranty.raise` for goods delivered on an order the person sold, `inventory.warranty.write` (`entity`) otherwise (`RAISE_GRANT`, `packages/domain/src/commands/inventory/warranty.ts`) | – | – | `inventory.warranty.raised` |
| `serial.identify` | `raised` → `serial_identified` | `inventory.warranty.write` at entity scope or wider | the failed serial is given; the serial's warranty runs to today or later (IST) | `set_serial`: record the failed serial on the claim | `inventory.warranty.serial_identified` |
| `replace` | `serial_identified` → `replacement_issued` | `inventory.warranty.write` at entity scope or wider | the replacement serial is recorded | `issue_stock`: the replacement serial leaves stock to the customer (`warranty_replacement`, at the moving average); `cost_entry`: the replacement's cost on the claim's restricted costs; the job cost entry of type `warranty` waits for Phase 5 (question 10 (a)) | `inventory.warranty.replaced` |
| `rma.raise` | `replacement_issued` → `rma_raised` | `procurement.po.write` at entity scope or wider | the supplier's RMA reference is recorded | `return_supplier`: the failed serial leaves its quarantine bin for its supplier (`return_supplier`), back from the customer first if it is not yet | `inventory.warranty.rma_raised` |
| `settle` | `rma_raised` → `closed` | `procurement.grn.write` at entity scope or wider | supplier credit or a supplier replacement is received | `adjust_cost`: the supplier's credit on the claim's restricted costs, offset in the order's job costs; or the product they sent, received by a goods receipt after the faulty one was sent and the answer to no other claim, named on the claim (nothing is posted to stock) | `inventory.warranty.closed` |
| `reject` *(proposed)* | `raised`, `serial_identified` → `rejected` | `inventory.warranty.write` at entity scope or wider | a reason is given | – | `inventory.warranty.rejected` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `warranty_claim_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `warranty_claims.state` and the time to `warranty_claims.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `raise`: From a customer who does not know which product failed, or on the serial reported, whose customer the claim takes and which is identified in the same step; or by whoever sold an order, on a product delivered on it.
- `serial.identify`: The serial is the company's, with the claim's customer; out of warranty it is refused with its date, and the claim is then rejected by hand.
- `replace`: The failed serial comes back into a quarantine bin as faulty in the same step, or with the RMA.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> raised : raise
  raised --> serial_identified : serial.identify
  serial_identified --> replacement_issued : replace
  replacement_issued --> rma_raised : rma.raise
  rma_raised --> closed : settle
  raised --> rejected : reject
  serial_identified --> rejected : reject
  closed --> [*]
  rejected --> [*]
```
