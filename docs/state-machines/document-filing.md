# WhatsApp document filing state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`document_intakes.state` (J7). The masking step runs before storage of the kept copy and before any classifier sees the file.

Sources: BLUEPRINT §7.5, §8.6, §19 item 2; PRD WA-02; DATABASE §6.10 `files`.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `pending` | initial | – |
| `scanning` | – | – |
| `masked` | – | Masked copy kept; only the last four Aadhaar digits survive. |
| `ready` | terminal | Classified and filed against a requirement in the vault. |
| `rejected` | terminal | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects |
|---|---|---|---|---|
| `receive` | (new) → `pending` | `documents.write` or the platform | – | – |
| `scan` | `pending` → `scanning` | the platform only | – | – |
| `mask` | `scanning` → `masked` | the platform only | the malware scan finished clean | `ocr_mask`: OCR masking: keep the masked copy and the last four digits only |
| `file` | `masked` → `ready` | `documents.write` or the platform | the file is filed against the project's own customer, never another (WA-02, SECURITY §11 item 7); the platform files only a file from a number of the project's customer; another number's waits for a person; the platform files only a sure classification outside the trial; anything else waits for a person | `attach`: attach to the matching requirement in the vault; `recheck_gates`: re-evaluate the completeness gates |
| `reject` *(proposed)* | `pending`, `scanning`, `masked` → `rejected` | `documents.write` or the platform | a reason is given (infected, unreadable, wrong customer) | – |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `document_filing_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `document_intakes.state` and the time to `document_intakes.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`; it emits no event.

## Notes

- `receive`: The platform takes in a WhatsApp file that passed its checks on a chat whose customer has an open request (`documents.intake.receive`).
- `scan`: The file checks' malware scan recorded (`documents.intake.scan`).
- `mask`: The masked copy kept as a customer document of the project's customer (`documents.intake.mask`).
- `file`: The platform above the threshold (`documents.intake.classify`), or a person from the queue (`documents.intake.file`).

## Diagram

```mermaid
stateDiagram-v2
  [*] --> pending : receive
  pending --> scanning : scan
  scanning --> masked : mask
  masked --> ready : file
  pending --> rejected : reject
  scanning --> rejected : reject
  masked --> rejected : reject
  ready --> [*]
  rejected --> [*]
```
