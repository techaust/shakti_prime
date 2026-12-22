# CMC term state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`cmc_register.state`, one term of a PM Surya Ghar installation's comprehensive maintenance contract: from the handover day for five years by default, reminded to the General Manager before each anniversary.

Sources: BLUEPRINT §8.5 (CMC register); PRD PRJ-07; DATABASE §6.6 `cmc_register`.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `active` | initial | The term runs; the General Manager is reminded before each anniversary. |
| `due` | *proposed* | The term ends within the reminder days: renew it or let it end. |
| `expired` | *proposed* | The term ended with no renewal; it can still be renewed from the renewal day. |
| `renewed` | terminal, *proposed* | A later term follows (`renewed_from_id` on the next term). |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `open` *(proposed)* | (new) → `active` | the platform only | – | – |
| `fall_due` *(proposed)* | `active` → `due` | the platform only | the term ends within the reminder days (30 by default) | – |
| `expire` *(proposed)* | `active`, `due` → `expired` | the platform only | the day after the term ended | – |
| `renew` *(proposed)* | `due`, `expired` → `renewed` | `projects.write` at entity scope or wider | the person gives the years the next term runs, 1 to 5 | `open_next_term`: open the next term: from the day after the old end when due, or from the renewal day when expired |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `cmc_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `cmc_register.state` and the time to `cmc_register.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `open`: Opened by the handover of a PM Surya Ghar project (`app.record_project_handover()`), from the handover day for `WORKSHOP_DEFAULTS.projects.handover.cmc.termYears` years, to the day before the term's last anniversary.
- `fall_due`: The platform's daily run (`projects.cmc.remind`, `projects.reminders.process`), catching up after a missed day.
- `expire`: The platform's daily run, on the day after the term's end.
- `renew`: A person only; no agent renews a CMC.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> active : open
  active --> due : fall_due
  active --> expired : expire
  due --> expired : expire
  due --> renewed : renew
  expired --> renewed : renew
  renewed --> [*]
```
