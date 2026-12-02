# Attendance correction state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`regularisations.state`. The check-in or check-out time one day of a person’s attendance should have had, with a reason. A person asks for their own day; HR may ask for anyone on the staff. A decider approves or rejects it: HR and the Executive for anyone, anyone else with `hr.attendance.read` only for the people they manage; never on their own day or a request they asked for. The day changes only once it is approved; the check-ins themselves never change.

Sources: docs/03-roadmap-appendix/phase5.md §7.4; PRD HR-01; DATABASE §6.8 `regularisations`.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `requested` | initial | – |
| `approved` | terminal | – |
| `rejected` | terminal | – |
| `cancelled` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `request` | (new) → `requested` | `hr.attendance.record` | – | – |
| `approve` | `requested` → `approved` | `hr.attendance.read` at team scope or wider | the decider is neither the person whose day it is nor the one who asked | `replace_times`: its times replace the day’s first check-in or last check-out; `record_decision`: record who approved it and when |
| `reject` | `requested` → `rejected` | `hr.attendance.read` at team scope or wider | the decider is neither the person whose day it is nor the one who asked | `record_decision`: record who rejected it, when, and the note |
| `cancel` | `requested` → `cancelled` | `hr.attendance.record` | the caller asked for the correction | `record_decision`: record when it was taken back |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `regularisation_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `regularisations.state` and the time to `regularisations.decided_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `request`: For someone else’s day, `hr.attendance.manage` for every company. Refused for a day to come, a day outside the person’s days on the staff, a day of approved leave, a holiday or a weekly day off, and a day that would still have no check-in; each time is inside the day’s window. At most one waiting request per person and day.
- `approve`: Without `hr.attendance.manage`, only for the people whose manager is the decider.
- `reject`: Always with a note. Without `hr.attendance.manage`, only for the people whose manager is the decider.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> requested : request
  requested --> approved : approve
  requested --> rejected : reject
  requested --> cancelled : cancel
  approved --> [*]
  rejected --> [*]
  cancelled --> [*]
```
