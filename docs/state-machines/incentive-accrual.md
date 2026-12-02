# Incentive accrual state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`incentive_accruals.state`, the newest row of an accrual in the append-only ledger. What a person earned in a closed month under a rule (one order’s part of it for orders and kW), or a referral partner’s commission on an order. It is released only on its confirming event: the order’s Tally receipts paying it in full, or HR confirming the closed month. A release undone by the order owing again is withdrawn, and released again when it is paid again.

Sources: docs/03-roadmap-appendix/phase5.md §5, §8.3; PRD HR-03; DATABASE §6.8 `incentive_accruals`.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `accrued` | initial | Earned and waiting for its confirming event. |
| `released` | – | Confirmed and payable; it counts in the month it was released in. |
| `withdrawn` | – | Its order owes again after a receipt was undone; a minus in the month it happens. |
| `cancelled` | terminal | Its order or the partner’s commission was cancelled, or HR cancelled it. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `accrue` | (new) → `accrued` | the platform only | – | – |
| `release` | `accrued`, `withdrawn` → `released` | `hr.incentive.manage` at all scope or wider or the platform | – | – |
| `withdraw` | `released` → `withdrawn` | the platform only | – | – |
| `cancel` | `accrued`, `withdrawn` → `cancelled` | `hr.incentive.manage` at all scope or wider or the platform | a person cancels only a referral partner’s accrual whose order a credit note settled, with a reason | – |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `incentive_accrual_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `incentive_accruals.state` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `accrue`: When a month closes (`hr.incentive.close`), from R1’s figures against the person’s monthly target and the rule in force; when a partner’s commission is recorded (`hr.incentive.copy_partner`). Nil accruals (no target, short of the first slab) never move.
- `release`: The platform on `finance.order.paid` for a rule released on payment, once the order’s receipts pay it in full (a credit note alone never does), and for a partner once TC3 released the commission; HR by confirming the closed month (`hr.incentive.confirm_month`) for a rule released then. Once per event.
- `withdraw`: The platform on `finance.order.unpaid`, when an undone receipt leaves the order owing again. Once per event.
- `cancel`: The platform on `sales.order.cancelled` for the order’s parts not released; HR by hand only for a partner’s accrual a credit note settled (`hr.incentive.cancel`).

## Diagram

```mermaid
stateDiagram-v2
  [*] --> accrued : accrue
  accrued --> released : release
  withdrawn --> released : release
  released --> withdrawn : withdraw
  accrued --> cancelled : cancel
  withdrawn --> cancelled : cancel
  cancelled --> [*]
```
