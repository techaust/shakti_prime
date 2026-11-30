# Scheduled visit state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`schedule_slots.state`. One engineer's or one crew's visit to a project's step, from a start to an end. Proposed by a scheduler or the Orchestrator; booked only when a person confirms it.

Sources: docs/03-roadmap-appendix/phase4.md §7.2; PRD PRJ-04; docs/03-roadmap-appendix/phase4.md §2 question 6.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `proposed` | initial | – |
| `confirmed` | – | – |
| `done` | terminal | – |
| `cancelled` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `propose` | (new) → `proposed` | `projects.schedule.write` at entity scope or wider | the visit starts now or later | `check_conflicts`: name the conflicts; save over them only with a reason, audited with them; `travel_min`: record the travel from the visit before |
| `confirm` | `proposed` → `confirmed` | `projects.schedule.write` at entity scope or wider | the visit starts now or later | `check_conflicts`: name the conflicts again; save over them only with a reason |
| `move` *(proposed)* | `proposed` → `proposed` | `projects.schedule.write` at entity scope or wider | the visit starts now or later | `check_conflicts`: name the conflicts; save over them only with a reason |
| `move` *(proposed)* | `confirmed` → `confirmed` | `projects.schedule.write` at entity scope or wider | the visit starts now or later | `check_conflicts`: name the conflicts; save over them only with a reason |
| `cancel` *(proposed)* | `proposed`, `confirmed` → `cancelled` | `projects.schedule.write` at entity scope or wider | a reason is given | – |
| `done` *(proposed)* | `confirmed` → `done` | `projects.write` | the visit has started | `set_done`: record who did the visit, when, and their note |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `schedule_slot_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `schedule_slots.state` and the time to `schedule_slots.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `propose`: The Orchestrator may propose (`projects.schedule.write`); every later event is a person’s.
- `confirm`: People only, never an agent (PRJ-04).
- `move`: Another time, engineer or crew: dragged on the board, or moved with the keyboard. People only.
- `move`: A confirmed visit moved by a person stays confirmed. People only.
- `cancel`: People only.
- `done`: The person on the visit (its engineer or a member of its crew) or a scheduler records it; the step itself is completed by `projects.milestone.complete`. People only.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> proposed : propose
  proposed --> confirmed : confirm
  proposed --> proposed : move
  confirmed --> confirmed : move
  proposed --> cancelled : cancel
  confirmed --> cancelled : cancel
  confirmed --> done : done
  done --> [*]
  cancelled --> [*]
```
