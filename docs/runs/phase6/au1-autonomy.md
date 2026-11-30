# AU1 Promotion, Automatic, demotion, evals and traces (Phase 6, wave 1)

| | |
|---|---|
| Branch | `feat/au1-autonomy` on GitHub, from `main` `4534c16e` (R3 #317 merged; last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): agents executing commands on their own, and a restricted table of prompts and answers |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), started 30-11-2026 06:40 UTC, early check 30-11-2026 08:30 UTC (Opus 5.5 at high) |
| State | early check |
| Next step | the lead reads the early check's diff, then a new lane: continue |

## Brief
Build [phase6 §5 AU1](../../03-roadmap-appendix/phase6.md#5-slices-in-detail) as written, with questions 1, 5, 6 and 7 as decided. The runtime is `packages/domain/src/ai` (`runtime.ts`, `config.ts`, `action-types.ts`, `agent-defaults.ts`); proposals go through the Agent Inbox and its machines. Points the design leaves to you, settled here:

1. **The promotion report** is a query per agent, action type and company over a window (a named default, 30 days, in `WORKSHOP_DEFAULTS`): decided, unedited, edited, rejected, the unedited share, and whether it meets the rule (≥ 200 decided and ≥ 95 % unedited, both named defaults). It reads `agent_runs` and the Inbox's decisions under the viewer's permissions, as Admin › Agents does today. No cost figure in it.
2. **The sign-off** is `agents.promotion.signoff`, people-only, held by the Executive role only. It re-runs the report inside the command and refuses (a `details.reason` with its catalogue sentence) unless the rule holds at that moment. It records the figures it saw in its audit row, and sets the action type's autonomy to Automatic for that company.
3. **Automatic execution** (`record-run.ts`, or wherever the runtime records a proposal today): when the action type is Automatic for the company and the agent is not stopped, execute the proposal through the same domain command as the agent principal (RLS, the principal's permissions, its spend cap and the kill switches all apply), with an idempotency key from the proposal, then notify the owner of the action type. A refused execution leaves a Needs-approval proposal with the refusal's reason; it never retries silently.
4. **Demotion:**
   - A nightly job checks each Automatic action type's rolling 7-day unedited share and demotes it to Needs approval under 90 % (a named default). The job's permission is platform-only on `system:workers`, as ADR 0020 says; the QStash schedule `agent-demotion-<env>` is the owner's, listed in the report.
   - Demotion is also immediate when a person reverses an automatic execution. A reversal is the documented undo, cancel or reject command for that action type's aggregate, run by a person within the window; list which commands count per action type in the report.
   - Each demotion is audited and notifies every Executive.
5. **Traces:** `agent_run_traces` (masked prompt and answer, written in the same transaction as the run, identity numbers masked before the model as today) with forced RLS and a select policy only for `audit.read`, no `app_reader` grant beyond that policy, on the retention list at 30 days (a named default). AGENTS §6 step by step.
6. **Live evals:** a workflow `.github/workflows/agent-evals.yml`, `workflow_dispatch` and nightly. It runs each agent's recorded eval and injection sets against the live model with the repository secret `ANTHROPIC_API_KEY` (the owner's; without it the job fails with a plain message) and a spend cap per run (a named default). The results go in the job summary and an artifact. A pull request that changes a prompt or `AGENT_DEFAULTS` runs the same job on its own paths; the gate on those paths is the owner's `checks-ok`, since it is a checks change. Settle how `agent_evals` is written (a table filled by a signed route, or the artifact only for now) at the early check, with your reason: no new hosted secret without the owner.
7. **Admin › Agents** shows each action type's report figures beside its autonomy, the Sign off button (Executive, when the rule holds) and the last demotion with its reason.

**Early check (Tier A):** once the report query, the sign-off command, the Automatic path and the nightly and on-reversal demotion are committed with their tests (denied, wrong company, happy path; an Automatic execution refused by RLS; a demotion on reversal), write a short report with your answer to point 6, push `report: au1-autonomy early check`, then stop.

Files owned: the promotion report query; `agents.promotion.signoff`; the Automatic path in the runtime; the demotion job; `agent_run_traces`; the eval workflow; Admin › Agents' figures.

Do not touch: the three agents' prompts and eval sets beyond what the workflow reads; J9's `projects.visit.propose` (on its branch, not on `main`).

Review checklist: Automatic runs only through a command as the agent principal; the sign-off re-checks the rule inside the command; demotion is automatic and audited; traces are masked, restricted to `audit.read` and on the retention list; no cost figure reaches an agent or a report it reads; the workflow holds the key only as a secret.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 6 design](../../03-roadmap-appendix/phase6.md) (§1 to §8, and your slice's lines in §5) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (worktree `au1-autonomy`, Postgres 54331): early check
**Skills loaded:** `add-command` (checked against its list; the server action and screen are the next lane's).

**What is built (schema, definers, commands, query and their tests; no route, screen, traces or workflow yet):**
- Contracts (`packages/contracts/src/agents.ts`, AU1 block): `PromotionFiguresDto`, `PromotionReportDto`, `SignOffPromotionInput`, `PromotionSignoffDto`, `CheckDemotionsInput`, `DemotionCheckDto`, `NoteReversalInput`, `ReversalNoteDto`, `AGENT_DEMOTION_CAUSES`. Permissions: `agents.promotion.signoff` (Executive only: `EXECUTIVE_ONLY_PERMISSIONS`, `AGENT_FORBIDDEN_PERMISSIONS`, scope `all`) and the platform-only `agents.autonomy.demote` (granted to `system:workers` in `SYSTEM_MATRIX`). Events: `agents.action.executed` and `agents.autonomy.demoted` (both `subscribed: false` until the notify worker takes them in the next lane).
- Schema and migrations: `0292_au1_autonomy.sql` (generated: `agent_configs.demoted_at`, `demotion_cause`; `agent_actions.result_id`, `refusal_reason`, `reversed_at`, `reversed_by`; checks `agent_configs_demotion_cause_check`, `agent_configs_demoted_check`, `agent_actions_result_check`, `agent_actions_reversed_check`, `agent_actions_refusal_check`; indexes `agent_actions_result_idx`, `agent_actions_executed_idx`) and `0293_au1_autonomy_rls.sql` (custom: `app.platform_only_permissions()` and `app.role_may_hold()` redefined with the two keys; `app.agent_configs_guard()` redefined so Automatic needs `agents.promotion.signoff:all` on a row of one action type in one company and the demotion columns are never written by a request; `agent_actions_insert` redefined with no reversal at insert; `app.agent_actions_append_only()` redefined to allow the reversal once on an executed action, the 0142 anonymisation exception kept; `agent_actions_reversed_by_idx`; the definers `app.agent_demotion_check()` and `app.agent_note_reversal()`).
- Seeds: the two permission descriptions; `STAFF_MATRIX` rows (sign-off Executive `all`; demote none).
- Domain:
  - `ai/promotion.ts` (the report's counting, `promotionWindow()`, `promotionFigures()`), `ai/shares.ts`, `ai/reversals.ts` (`REVERSALS`: the action types that may run on their own and the undo of each); `automaticAvailable(type)` replaces the Phase 1 flag `AUTOMATIC_AVAILABLE` (and `AGENT_DEFAULTS.automaticAvailable` is gone); `appliedAutonomy()` applies a stored Automatic only on the row of one action type in one company for an action type that may run on its own; `AGENT_DEFAULTS.demotion` (7 days, 90 %).
  - Query `queries/agents/promotion-report.ts` (`loadPromotionReport`), read under the viewer with either agent control; the agents screen's counts now use the same `promotionDecisions()`.
  - Commands: `agents.promotion.signoff` (`commands/agents/promotion.ts`), `agents.autonomy.demote_check` and `agents.reversal.note` (`commands/agents/demotion.ts`), registered; `agents.config.set` now refuses Automatic everywhere (`autonomy_automatic_by_signoff`), its Phase 1 record check removed.
  - The Automatic path in `commands/agents/record-run.ts`: `execute()` runs the action type's command through `ctx.run` as the agent in a savepoint keyed by the action's id, keeps `result_id`, emits `agents.action.executed`; a refusal (`validation_failed`, `forbidden`, `not_found`, `conflict`) files the action as `proposed` under Needs approval with `refusal_reason` and an inbox item.
  - The reversal hook `recordReversal()` (people only) at the end of `crm.task.cancel`, `crm.duplicate.dismiss`, `crm.opportunity.assign` and `crm.lead.qualification.set`.
  - The `agent_action` machine's notes (regenerated `docs/state-machines/agent-action.md`).
- Web: the Activity log's names of the three commands, the two events and nine fields, the `agentDemotionCause` code group (`AGENT_DEMOTION_CAUSE_VALUES`), the role editor's names of the two permissions, three error sentences (`autonomy_automatic_by_signoff`, `promotion_rule_not_met`, `agent_action_not_automatic`; the two Phase 1 sentences removed).
- Documents: SECURITY §3.1, §3.2 rows, §3.3 (the workers' grant row and the agents' rules), §6; DATABASE §4.1 definers, §4.4 agent tables, §6.9 rows; `docs/data/` regenerated.

**Reversals, per action type (the brief's point 4):**
| Action type | Runs on its own | Undo that demotes (a person, within the 7 days) | Evidence the definer checks |
|---|---|---|---|
| `crm.task.create` | yes | `crm.task.cancel` of the task it made | the task is `cancelled` |
| `crm.lead.qualification.set` | yes | `crm.lead.qualification.set` changing a fact it set | a fact in its input differs from the lead's now |
| `crm.opportunity.assign` | yes | `crm.opportunity.assign` of the lead to someone else | the lead's owner is not the one it named |
| `crm.duplicate.suggest` | yes | `crm.duplicate.dismiss` of the card it made | the card is `dismissed` |
| `messaging.template.request`, `messaging.reply.send` | never (people only) | — | — |
| `triage.pipeline.choose`, `triage.score.adjust` | never (Shadow only) | — | — |

**Point 6 (`agent_evals`): the artifact and the job summary only, for now.** A table filled by a signed route needs a signing secret shared by the workflow and each hosted environment, a new hosted secret that is the owner's to make; `agent_evals` is today written only by the table owner, which a workflow must never reach. So the workflow (next lane) writes its results to the job summary and an artifact and fails on a missed threshold; `agent_evals` stays as it is. With the owner's go-ahead a later slice adds `POST /api/v1/agents/evals` (HMAC over the body with an `AGENT_EVALS_SIGNING_SECRET`, a platform-only permission and a definer) to fill it.

**Tests added:**
- `packages/domain/tests/commands/agent-autonomy.test.ts`, 15 on real Postgres: the report (the window's counts, under the viewer; a GM reads it, a caller and a company outside the request do not); the sign-off denied to a GM, a caller, an agent and a company outside the request, refused below the rule (none, 199, 94.5 %, older than 90 days), refused for a people-only type and a type the agent does not take, the happy path with the audited figures; `agents.config.set` refusing Automatic at every level; **an Automatic execution as the agent (the fact written by the Co-pilot, the event emitted)**; **an Automatic execution refused by the policies (the Co-pilot's write narrowed to its own leads): filed under Needs approval with the reason, nothing written, no event**; a task the Co-pilot may not give to another person waits for approval (`account_missing`); **demotion on a reversal** (a person changing the fact: demoted, the latest execution marked reversed, audited, the event); no demotion for the agent's own repeat, an unchanged save or a person's own task; the reversal note denied to an agent, to a role without the undo's permission, a company outside the request, a type with no undo; **the nightly check** (90 % stays, 9 of 11 demotes with its audited figures and event, outside the 7 days nothing; executions not undone count as unedited; a night with nothing writes no audit row); denied to an Executive, an agent and a company outside the request.
- `packages/db/tests/security/agent-autonomy.test.ts`, 6: Automatic needs the sign-off permission and one action type in one company; the demotion columns never written by a request; an executed action's undo never written by a request and only once by the owner, nothing else changing with it; the result and refusal checks; each definer's callers.
- Updated: `agents.test.ts` (Automatic stored for every action type files Needs approval; `agents.config.set` refuses Automatic), `agent-inbox.test.ts`, `config.test.ts`, `action-types.test.ts` (REVERSALS held to the registry), the refusal sweep's three inputs, `reader-parity`, `enum-sync`, `contract-values`.

**Checks run (this worktree, through the lock):**
- `@shakti/db test:security`: 75 files, 2348 passed (before the new db file); the new db file and `enum-sync`/`grants`: 307 passed after. `@shakti/domain test:security`: 129 files, 1824 passed; the AU1, agents and refusal files rerun after the last change, 108 passed. The `web` security suite was not run (no route or policy of `apps/web` changed).
- Unit: `@shakti/domain` 3256 passed; `web` 1342 passed, 1 skipped; `@shakti/db` 173 passed; `@shakti/contracts` 347 passed.
- Typecheck `@shakti/contracts`, `@shakti/db`, `@shakti/domain`, `web`: clean. ESLint `--max-warnings 0` on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/screens`, `apps/web/src/components/activity`: clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs`, `machines:docs`: regenerated.
- `EXPLAIN (ANALYZE)` under RLS as an Executive of company 2: the decisions read is a Bitmap Index Scan on `agent_actions_record_idx` (0.14 ms); the runs read a Seq Scan on `agent_runs` (83 rows locally, 0.09 ms; `agent_runs_entity_created_idx` serves it once the table grows).
- Not run yet: the whole-repository `pnpm lint`, `pnpm build`, `js-budget`, journeys (the screens lane).

**For integration:**
- Redefined objects to check against `main`'s latest at the merge: `app.platform_only_permissions()` (0284's list plus `agents.autonomy.demote`), `app.role_may_hold()` (0223's plus the sign-off), `app.agent_configs_guard()` (0108's), `app.agent_actions_append_only()` (0142's), the policy `agent_actions_insert` (0129's). SECURITY §3.1's platform-only list gains the key.
- Four CRM commands gain one line each (`recordReversal`): `commands/crm/tasks.ts` (cancel), `duplicates.ts` (dismiss), `assign-opportunity.ts`, `lead-qualification.ts`.
- The QStash schedule `agent-demotion-<env>` is the owner's to make once the route lands (next lane, `JOB_SCHEDULES`).

**Decisions the brief did not settle (assumptions):**
- **The promotion window stays 90 days, in `AGENT_DEFAULTS.promotion`**, not a new 30-day `WORKSHOP_DEFAULTS` entry: SECURITY §6 and the design's §1 already name that one rule (200, 95 %, 90 days), and two windows would let the report and the sign-off disagree. The demotion defaults sit beside it in `AGENT_DEFAULTS.demotion`. One value to change if the owner wants 30.
- The 7-day share counts Needs approval decisions (approved unedited as unedited) and executions (not undone as unedited); no minimum count, so a short week with one rejection can demote.
- Windows end at now (decisions and runs after `now` are not counted), which also keeps the tests' far-future records apart.
- "The owner of the action type" told of an execution: the person the proposal was for, else the lead's owner (the event carries the assignee; the notice is the next lane's).
- A refused execution is any `validation_failed`, `forbidden`, `not_found` or `conflict`; its reason is the error's catalogue reason, else its code.
- In practice the Co-pilot's and Concierge's tasks never run on their own: the task command needs to hold the lead's customer and `crm.lead.assign` for another person, which neither agent holds, so they are filed for approval with the reason. Granting more is not this slice's call.
- A person's undo and a run in flight can wait on each other (row lock against the settings lock) only when an Automatic execution is undone; Postgres ends one with a deadlock error, answered as a conflict the person retries.

**Next lane (continue):** the nightly route and schedule, the notices (owner on execution, every Executive on demotion) and switching the events on, `agent_run_traces` (AGENTS §6), the eval workflow, Admin › Agents' figures, the sign-off action and button, the last demotion, journeys.
