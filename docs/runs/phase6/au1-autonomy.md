# AU1 Promotion, Automatic, demotion, evals and traces (Phase 6, wave 1)

| | |
|---|---|
| Branch | `feat/au1-autonomy` on GitHub, from `main` `4534c16e` (R3 #317 merged; last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): agents executing commands on their own, and a restricted table of prompts and answers |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account) |
| State | briefed |
| Next step | the builder, to its early check |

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
