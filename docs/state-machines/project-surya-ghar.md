# Project, PM Surya Ghar flow state machine

<!-- Generated from packages/domain/src/state-machines by `pnpm --filter @shakti/domain machines:docs`. Do not edit by hand. -->

`subsidy_applications.state`, the stage of a PM Surya Ghar project (the project's own state stays active until the flow completes or is cancelled); the stages are the blueprint sequence survey → load enhancement (when required) → portal registration → feasibility → agreement → material → installation → QC → net-meter/JIR → DBT tracking.

Sources: BLUEPRINT §8.5, §19 item 2; PRD PRJ-02, PRJ-03.

Items marked *proposed* are not named in the governing documents; they were chosen for this specification and need review.

## States

| State | Kind | Notes |
|---|---|---|
| `survey` | initial | – |
| `load_enhancement` | – | Only when the survey finds the sanctioned load too low. |
| `portal_registration` | – | – |
| `feasibility` | – | Approval locks the sanctioned load. |
| `agreement` | – | – |
| `material` | – | Material is dispatched to the site; DCR/ALMM serials are validated first. |
| `installation` | – | – |
| `qc` | – | – |
| `net_metering` | – | Net meter installed and the JIR recorded. |
| `dbt_tracking` | – | – |
| `completed` | terminal, *proposed* | – |
| `cancelled` | terminal, *proposed* | – |

## Transitions

| Event | From → To | Permitted actor | Guard | Effects | Emits |
|---|---|---|---|---|---|
| `create` | (new) → `survey` | `projects.write` at entity scope or wider or the platform | – | `open_gates`: create the subsidy application and its gates | `projects.subsidy.opened` |
| `load.enhance` | `survey` → `load_enhancement` | `projects.write` | the survey found that the load must be enhanced; the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `survey.complete` | `survey` → `portal_registration` | `projects.write` | no load enhancement is needed; the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `load.sanctioned` | `load_enhancement` → `portal_registration` | `projects.write` | the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `registration.approved` | `portal_registration` → `feasibility` | `projects.gate.approve` at entity scope or wider | the stage's subsidy gate is approved; the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `feasibility.approved` | `feasibility` → `agreement` | `projects.gate.approve` at entity scope or wider | the stage's subsidy gate is approved; the stage's required documents are in the vault (PRJ-03); the sanctioned load is recorded | `lock_sanctioned_load`: lock `sanctioned_load_kw`; later sizing may not exceed it | `projects.subsidy.stage_moved` |
| `agreement.signed` | `agreement` → `material` | `projects.write` | the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `material.delivered` | `material` → `installation` | `projects.write` | every DCR/ALMM serial is validated | – | `projects.subsidy.stage_moved` |
| `installation.complete` | `installation` → `qc` | `projects.write` | the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `qc.signoff` | `qc` → `net_metering` | `projects.qc.signoff` at entity scope or wider | the stage's required documents are in the vault (PRJ-03) | – | `projects.subsidy.stage_moved` |
| `net_meter.installed` | `net_metering` → `dbt_tracking` | `projects.gate.approve` at entity scope or wider | the stage's subsidy gate is approved; the stage's required documents are in the vault (PRJ-03) | `register_warranty`: record the handover and register the warranty per installed serial (J11); `handover_kit`: print the handover kit and send it on WhatsApp (J11); `cmc_register`: open the CMC register entry (PRJ-07, J11) | `projects.subsidy.stage_moved` |
| `subsidy.credited` | `dbt_tracking` → `completed` | `projects.write` at entity scope or wider | the DBT subsidy credit is recorded | – | `projects.subsidy.stage_moved` |
| `cancel` *(proposed)* | `survey`, `load_enhancement`, `portal_registration`, `feasibility`, `agreement`, `material`, `installation`, `qc`, `net_metering`, `dbt_tracking` → `cancelled` | `projects.write` at entity scope or wider | a reason is given | – | `projects.subsidy.stage_moved` |

Any other event, or an event from a state not listed for it, answers `conflict` with reason `project_surya_ghar_transition_not_allowed`. A guard that refuses answers its own reason; the permission check answers `forbidden`. The command writes the new state to `subsidy_applications.state` and the time to `subsidy_applications.state_changed_at` when the state changes, applies the effects and calls `ctx.audit()`, and emits the event in the *Emits* column ([event catalogue](../data/events.md)).

## Notes

- `create`: The platform opens the flow when it drafts the project from a confirmed rooftop subsidy order; a Project Manager opens it for a project made by hand or drafted before.
- `material.delivered`: The order's solar modules must all be DCR items (question 5 (a)), and every module serial that went out on the order's departed and delivered dispatches DCR-valid, at least one (J8, `app.project_dcr_problems()`); the dispatch machine refuses to leave `ready` with the same serials.
- `qc.signoff`: J6's signed-off inspection is read here once J6 is built; until then the permission signs off.

## Diagram

```mermaid
stateDiagram-v2
  [*] --> survey : create
  survey --> load_enhancement : load.enhance
  survey --> portal_registration : survey.complete
  load_enhancement --> portal_registration : load.sanctioned
  portal_registration --> feasibility : registration.approved
  feasibility --> agreement : feasibility.approved
  agreement --> material : agreement.signed
  material --> installation : material.delivered
  installation --> qc : installation.complete
  qc --> net_metering : qc.signoff
  net_metering --> dbt_tracking : net_meter.installed
  dbt_tracking --> completed : subsidy.credited
  survey --> cancelled : cancel
  load_enhancement --> cancelled : cancel
  portal_registration --> cancelled : cancel
  feasibility --> cancelled : cancel
  agreement --> cancelled : cancel
  material --> cancelled : cancel
  installation --> cancelled : cancel
  qc --> cancelled : cancel
  net_metering --> cancelled : cancel
  dbt_tracking --> cancelled : cancel
  completed --> [*]
  cancelled --> [*]
```
