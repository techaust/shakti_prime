# Voice command state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`voice_commands.state`. One reading of a spoken request as an action type’s command input, filed by the speaker’s own Command session and decided only by the speaker as themselves; the guard trigger and column grants hold the table to this machine.

Sources: docs/03-roadmap-appendix/phase6.md §5 (VC1); BLUEPRINT §9.2; PRD AI-03; SECURITY §3.4; DATABASE §6.9.

Every state and transition comes from the governing documents.

## States

| State | Kind | Notes |
|---|---|---|
| `proposed` | initial | Open to a decision for `AGENT_DEFAULTS.voice.command.confirmMinutes` after filing; no sweep runs, so a proposal past that time stays proposed and is shown as expired. |
| `confirmed` | terminal | – |
| `discarded` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `propose` | (new) → `proposed` | `voice.use` at all scope or wider | – | – |
| `confirm` | `proposed` → `confirmed` | `voice.use` at all scope or wider | the proposal has not expired (`expires_at`) | `run_command`: Runs the action type’s command as the person who taps Confirm, under their own grants, in the same transaction; the group’s other readings are discarded. |
| `discard` | `proposed` → `discarded` | `voice.use` at all scope or wider | the proposal has not expired (`expires_at`) | – |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `voice_command_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `voice_commands.state` and the time to `voice_commands.decided_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `propose`: Filed by the person’s own live Command session (`voice.command.propose`), one row per reading of the request under one group, after the speaker’s own grants for the action type are checked. Nothing runs.
- `confirm`: For people only, never the voice session (`voice.command.confirm`); a command that refuses rolls everything back and the proposal stays proposed.
- `discard`: The whole group, by its person (`voice.command.discard`); nothing runs.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> proposed : propose
  proposed --> confirmed : confirm
  proposed --> discarded : discard
  confirmed --> [*]
  discarded --> [*]
```
