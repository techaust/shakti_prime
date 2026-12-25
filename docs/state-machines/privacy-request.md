# Privacy request state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`privacy_requests.state`. A person's request to see, correct or erase their records, a grievance or a withdrawal of consent, due by a named default pending legal advice (`WORKSHOP_DEFAULTS.privacy.requestDueDays`). Only the Executive role may hold `privacy.write`.

Sources: BLUEPRINT §7.5; SECURITY §5 (Rights); docs/03-roadmap-appendix/phase7.md §2 question 4, §4 DP1; docs/runs/phase7/dp1-privacy-rights.md.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `received` | initial | Logged as it reached the company, with the day it is due by. |
| `in_progress` | – | In hand: an access request's export is built here, an erasure request's records erased, and a correction made through each record's own commands. What an order under way still stands on waits here until the order is cancelled or one the law keeps. |
| `answered` | terminal | The person was told what was done. |
| `refused` | terminal | The person was told why the request is refused. One whose records were erased is answered instead. |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `log` | (new) → `received` | `privacy.write` at entity scope or wider | – | – |
| `start` | `received` → `in_progress` | `privacy.write` at entity scope or wider | – | `set_handler`: record who took the request in hand |
| `answer` | `in_progress` → `answered` | `privacy.write` at entity scope or wider | what the person is told is given; an access request's export is built; an erasure request's records are erased; nothing of the erasure waits for an order under way | `set_answer`: record what the person was told |
| `refuse` | `received`, `in_progress` → `refused` | `privacy.write` at entity scope or wider | a reason is given; nothing of the erasure waits for an order under way; nothing was erased for it | `set_reason`: record why, as the person is told |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `privacy_request_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `privacy_requests.state` and the time to `privacy_requests.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `log`: The person is a lead of the company, a person of one of its customers, or someone on its staff.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> received : log
  received --> in_progress : start
  in_progress --> answered : answer
  received --> refused : refuse
  in_progress --> refused : refuse
  answered --> [*]
  refused --> [*]
```
