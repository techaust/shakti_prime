# Subsidy gate state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`subsidy_gates.state`, one row per gated stage of a `subsidy_applications` row: portal registration, feasibility and net metering. Every move is kept in `subsidy_gate_events`.

Sources: BLUEPRINT §8.5, §19 item 2; PRD PRJ-02, PRJ-03; DATABASE §6.6 `subsidy_gates`.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `pending` | initial, *proposed* | – |
| `submitted` | *proposed* | – |
| `approved` | terminal, *proposed* | – |
| `rejected` | *proposed* | Returned by the portal or DISCOM with `rejection_reason`; documents are collected again. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `create` *(proposed)* | (new) → `pending` | `projects.write` or the platform | – | – | – |
| `submit` *(proposed)* | `pending` → `submitted` | `projects.write` | the project is at the gate's stage; every mandatory document of the gate's stage is in the vault (a gate never closes with one missing) | `build_pack`: asks the render worker for the DISCOM pack of the gate (J10) | `projects.subsidy.gate_submitted` |
| `approve` *(proposed)* | `submitted` → `approved` | `projects.gate.approve` at entity scope or wider | the project is at the gate's stage; the approver is not the person who submitted the gate (four eyes); every mandatory document of the gate's stage is in the vault (a gate never closes with one missing) | `advance_project`: moves the project past the gated stage in the same change (the project's gated event) | `projects.subsidy.gate_approved` |
| `reject` *(proposed)* | `submitted` → `rejected` | `projects.gate.approve` at entity scope or wider | the project is at the gate's stage; the rejection reason is recorded | `request_documents` *(proposed)*: ask the customer for the missing or corrected documents on WhatsApp | `projects.subsidy.gate_rejected` |
| `resubmit` *(proposed)* | `rejected` → `submitted` | `projects.write` | the project is at the gate's stage; every mandatory document of the gate's stage is in the vault (a gate never closes with one missing) | `build_pack`: asks the render worker for a fresh DISCOM pack of the gate (J10) | `projects.subsidy.gate_submitted` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `subsidy_gate_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `subsidy_gates.state` and the time to `subsidy_gates.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `create`: Created with the subsidy application, one per gate of the template.
- `approve`: Records the portal's or DISCOM's approval.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> pending : create
  pending --> submitted : submit
  submitted --> approved : approve
  submitted --> rejected : reject
  rejected --> submitted : resubmit
  approved --> [*]
```
