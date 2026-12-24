# Leave request state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`leave_requests.state`. Leave of one type over a span of days for one person on the staff. A person asks for their own; HR may ask for anyone. An approver decides it in their scope (the people they manage at team scope, the company, or every company), never their own, nor a request they typed for someone else; it is taken back while it waits. HR cancels approved leave whole, or its days after a last day kept.

Sources: docs/03-roadmap-appendix/phase5.md §5 and §6.4; PRD HR-02; DATABASE §6.8 `leave_requests`.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `requested` | initial | – |
| `approved` | – | – |
| `rejected` | terminal | – |
| `cancelled` | terminal | taken back while it waited, or approved leave HR cancelled (`withdrawn_at` tells the two apart) |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `request` | (new) → `requested` | `hr.leave.request` | – | – | – |
| `approve` | `requested` → `approved` | `hr.leave.approve` at team scope or wider | the approver is not the person whose leave it is; the approver did not type the request, but for an Executive who is the only person in the company who may approve it | `use_balance`: take the days off the balance, once; `record_decision`: record who approved it and when | `hr.leave.approved` |
| `reject` | `requested` → `rejected` | `hr.leave.approve` at team scope or wider | the approver is not the person whose leave it is | `record_decision`: record who rejected it and when | – |
| `cancel` | `requested` → `cancelled` | `hr.leave.request` | the caller asked for the leave or it is their own, or the caller is HR and somebody else asked for the person | `record_decision`: record when it was taken back | – |
| `withdraw` | `approved` → `cancelled` | `hr.employee.write` at all scope or wider | the leave is not the caller’s own | `return_balance`: give back every day still taken; `record_withdrawal`: record who cancelled it, when and why, beside the approval | `hr.leave.changed` |
| `shorten` | `approved` → `approved` | `hr.employee.write` at all scope or wider | the leave is not the caller’s own | `return_balance`: keep the working days up to the last day kept, by today’s calendar and shift, and give back the rest; `record_withdrawal`: move the last day and the days, and record who, when, why and the last day as approved | `hr.leave.changed` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `leave_request_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `leave_requests.state` and the time to `leave_requests.decided_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `request`: For someone else’s leave, `hr.employee.write` for every company. The days are the working days of the span by the person’s shift and the holidays; a span with none, or one overlapping a waiting or approved request, is refused.
- `approve`: At team scope, only for the people whose manager is the approver.
- `reject`: At team scope, only for the people whose manager is the approver.
- `withdraw`: The approval stays as it was made: the time is written to `withdrawn_at`, not `decided_at`. Any day may be cancelled, one gone by too.
- `shorten`: Only from the end, and only while a working day stays leave; else it is cancelled whole.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> requested : request
  requested --> approved : approve
  requested --> rejected : reject
  requested --> cancelled : cancel
  approved --> cancelled : withdraw
  approved --> approved : shorten
  rejected --> [*]
  cancelled --> [*]
```
