# Site survey state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`surveys.state`, one row per project. Its answers merge field by field (`projects.survey.save`, `field_changed_at`); a submitted survey is final.

Sources: BLUEPRINT §8.5, §16; PRD FLD-01; phase 4 design §8.4; DATABASE §6.6 `surveys`.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `open` | initial | – |
| `submitted` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `start` | (new) → `open` | `projects.write` | – | – |
| `save` | `open` → `open` | `projects.write` | – | `merge_fields`: each answer the person changed, as the phone dates it; one someone else changed later stays (`field_newer_on_server`) |
| `photo.add` | `open` → `open` | `projects.write` | – | – |
| `photo.remove` | `open` → `open` | `projects.write` | – | – |
| `submit` | `open` → `submitted` | `projects.write` | every field of the survey's kind is answered (`survey_incomplete` names the rest) | – |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `survey_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `surveys.state` and the time to `surveys.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `start`: On a project in progress, by whoever writes it (a Field Engineer on their own job, `own`); the phone names the survey by its own id.
- `photo.add`: The person's own checked survey photo; one tagged `site_photos` meets J3's requirement of the survey step.
- `photo.remove`: The photo is marked removed and kept.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> open : start
  open --> open : save
  open --> open : photo.add
  open --> open : photo.remove
  open --> submitted : submit
  submitted --> [*]
```
