# AG1 Sizing & Quote agent (Phase 6, wave 2)

| | |
|---|---|
| Branch | `feat/ag1-sizing-agent` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent principal that may create quotes on its own once promoted, new read grants for it, and a filter that keeps every price and cost out of a model |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:20 UTC; build lane to the early check, Opus 5.5 at high, 02-12-2026 07:20 to 09:10 UTC; build lane to done, Opus 5.5 at high, 02-12-2026 09:30 to 11:20 UTC; fix round, Opus 5.5 at high, 02-12-2026 11:45 to 12:45 UTC |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed, point 7 with edits in the Inbox counted as edited; the eval script line and the workflow line stay with G6, so this slice changes no checks file) |
| Next step | the build lane opens once AU1 has merged; the builder takes main in by a merge commit first |

## Brief
Build [phase6 §5 AG1](../../03-roadmap-appendix/phase6.md#5-slices-in-detail) as written, with [question 2](../../03-roadmap-appendix/phase6.md#2-decisions-for-the-owner) decided as (a): the agent proposes a quote (action type `sales.quote.create`) for a lead whose sizing a person recorded ([ADR 0021](../../adr/0021-people-record-sizing.md) keeps sizing for people only), at tier prices with each line's availability (H2), starting in Suggest; it never sends a quote and never proposes or records a sizing (option (b) was not chosen). Question 1 (a) sets its model. It is BLUEPRINT §9.3's agent 4 ("Deterministic calculators + stock availability → quote at tier prices"). Follow the Triage agent's shape (`packages/domain/src/ai/triage`, `apps/web/src/workers/triage`), the runtime of `packages/domain/src/ai` as AU1 leaves it, and [AGENTS §5](../../../AGENTS.md#5-domain-commands) for each command you touch. Points the design leaves open, settled here:

**Needs:** AU1 merged first. AG1 uses its Automatic path in `record-run.ts`, `REVERSALS` and `recordReversal()` (`ai/reversals.ts`, `commands/agents/demotion.ts`), `agent_run_traces`, the promotion figures on Admin › Agents and the eval workflow. Read AU1's run file on `main` once it has merged. H2 (#308), C4 sizing and C5 kits are already on `main`. Nothing else in the queue is needed.

1. **Trigger.** `crm.sizing.recorded` is switched on (`subscribed: true`). A new worker, `apps/web/src/workers/sizing/sizing-event.ts`, is registered as Triage's is for `crm.lead.created`, and runs the agent as `agent:sizing`, never as `system:workers`. Read as the agent at run time, a run goes on only when all of these hold:
   - the event's sizing (its `aggregateId`) is the newest one a person recorded on the lead (`latestSizing`), from today's engine and in bounds;
   - the sizing is of the kind the lead's segment relies on: `pump` for `farmer_pumps`, `rooftop` for `residential_rooftop`;
   - a pump sizing has a chosen pump whose duty point is in bounds;
   - the lead is open and has no live quote (draft, sent or accepted).

   Otherwise nothing runs and nothing is recorded, as Triage does for an imported lead. One run per event: the event id keys the step, so a redelivery records nothing twice. **(lead to confirm)**
2. **Grants** (design §4 and its gap in §8). No permission `crm.opportunity.read` exists: an opportunity is read with `crm.lead.read`. The quote's lead read (`loadQuoteLead`) also joins the customer, which an agent reads only through `crm.account.read` (ADR 0008, ADR 0020). So `agent:sizing` gains `crm.lead.read:entity` and `crm.account.read:entity` in `AGENT_MATRIX` and the seed, and nothing else. Its grants stay free of `finance.cost.read`, `procurement.rate.read`, `documents.sensitive.read`, `sales.quote.send` and any price, tax or catalogue write. Correct SECURITY §3.3's row, and record in your report the line the design's §4 needs. **(lead to confirm: the design names one read; this grants the two keys that exist)**
3. **What the model sees.** Code builds the prompt (`ai/sizing/prompt.ts`), with no price, amount, cost or rate in it, and no customer name, phone number, address or note. It holds:
   - the segment;
   - the sizing in figures: for a pump, the drive, head, flow and power and the chosen pump's name and specifications, and for a solar drive the module count and kWp; for a rooftop, the recommended kWp, the module count, the module Wp and what bound it;
   - the candidates: the items and kits priced on the live list of the customer's tier, as the quote builder lists them (`loadQuoteBuilder`, read as the agent). Each is labelled (C1, C2 and so on) with its name, category and specifications, and its availability status from `app.preview_availability()`: the status and expected date only, never a quantity.

   Catalogue names go in the untrusted part. `AGENT_DEFAULTS.sizing.candidatesOffered` caps how many candidates one prompt lists. **(lead to confirm)**
4. **Code decides the sized parts; the model picks the rest.** The model never does sizing math (CLAUDE.md, "Deterministic core").
   - Code sets the sized lines: for a pump sizing, the sizing's pump once, or a kit that holds exactly that pump; for a solar drive or a rooftop, the module count the sizing worked out, of a module whose `wp` equals the sizing's `moduleWp` (DCR when the scheme needs it). Where more than one candidate fits a sized part, the model picks which one by its label; the count stays the code's.
   - The model chooses the other lines (a kit, a controller or inverter, structure, cable, pipe, other) and their quantities. It answers JSON only: `{"lines":[{"choice":"C3","qty":"2"}]}`, with no free text.
   - The scheme is `none`: a subsidy scheme is a person's choice, made by editing (point 7), until a slice gives the lead a scheme of its own. **(lead to confirm)**
5. **The output filter** (`ai/sizing/filter.ts`) is deterministic. Each refusal records the run as filtered with a new `AgentFilterReason`, and nothing is proposed:
   - `choice_not_offered`: a label that was not listed. A line not on the tier's live list therefore can never pass.
   - `quantity_out_of_bounds`: a quantity that is not a positive figure within `QUOTE_MAX_QTY`; a sized part's count changed; or pipe metres above the sizing's recorded `pipeLengthM`.
   - `line_out_of_sizing_bounds`: `quoteSizingFacts()` fails over the proposed lines (another pump, two pumps, the DCR rule, the sanctioned load), or the modules' kWp differs from the sizing's.
   - `amount_in_answer`: `maskAmounts()` changes the answer's text.
   - `cost_in_answer`: words of cost, margin, rate, purchase price or discount appear in the answer.
   - The existing `text_has_instruction`.
   - `quote_not_possible`: last, `sales.quote.preview` run as the agent over the proposed input refuses. Every guard of `sales.quote.create` must pass before anything is proposed.

   **(lead to confirm the reason names)**
6. **The proposal.**
   - **Input:** `CreateQuoteInput` with the new `sizingId` (point 8). The input holds no price.
   - **Subject and assignee:** the subject is the lead. The assignee is the lead's owner, so the card reaches the person who would make the quote; with no owner, it goes to the company's inbox.
   - **Summary:** `scheme` as a code.
   - **Card:** a new quote panel on the Inbox card, read when the card renders, under the viewer. It shows:
     - the sizing it rests on, in words, as the builder shows it;
     - each line's name, quantity and tier price;
     - availability status, with quantities only for holders of `inventory.stock.read`, as H2 does;
     - the tier's name, the tax and the total, from `sales.quote.preview`;
     - "Sized again since" when `sizingId` is no longer the newest sizing;
     - "This lead already has a quote" when the lead has a live quote.

     Nothing priced is ever stored with the proposal, its run, its trace or its audit row. **(lead to confirm)**
7. **Decisions in the Inbox.**
   - **Suggest:** the card offers "Open in quote builder", which opens `/quotes/new` with the lines and the scheme filled in, and Dismiss. The person makes the quote themselves.
   - **Needs approval:** Approve runs `sales.quote.create` as the person: a draft, never sent. Change opens the same builder in a suggestion mode. Its save runs `agents.inbox.edit` with two editable fields: `lines`, a new field kind `quote_lines` (JSON the edit parses with `QuoteLineInput`; `wasEdited` compares lines as a set of item or kit, quantity and works contract), and `scheme`, a new field kind `choice` over `SubsidySchemeSchema`. Reject closes the suggestion.

   The edits count as edited in AU1's figures. **(lead to confirm: the alternative is no edit in the Inbox, so a person rejects and builds the quote, and every change counts as a rejection)**
8. **The sizing a quote rests on.** `CreateQuoteInput` gains an optional `sizingId`. When it is given, `buildQuote` refuses with `quote_sizing_changed` (a new `errors.*` sentence) unless it is the newest sizing a person recorded on the lead. An approval after the lead was sized again therefore never quotes from the old sizing. The quote builder does not send it outside the suggestion mode. **(lead to confirm)**
9. **Automatic and its undo.** `sales.quote.create` joins AU1's `REVERSALS` with `resultKey: 'id'`, `reversedBy: 'sales.quote.withdraw'` and the requirement `sales.quote.send:own`, and `withdraw-quote.ts` gains the one `recordReversal()` line. Under Automatic, which needs AU1's rule and the Executive's sign-off, the agent makes a draft as itself and AU1's `agent_acted` notice tells the lead's owner; it never sends. If a policy or definer refuses the agent where this brief means it to act (the `quotes_insert` policy's read of the lead, `app.hold_quote_lead()`, the quote series, `app.preview_availability()`), fix that one object in a custom migration and list it for integration. **(lead to confirm)**
10. **Settings.** `AGENT_DEFAULTS.sizing` holds:
    - `model: 'claude-sonnet-5-5'` (question 1 (a));
    - `effort`, `maxTokens` and `totalTimeoutMs`, inside the event route's minute;
    - `candidatesOffered`;
    - `promptVersion: 'sizing-1'`;
    - an answer TTL for a redelivery, as Triage keeps one.

    Each value carries a comment, as the other agents' do. The agent starts at Suggest (the default, no `startingAutonomy` entry). It calls no model until an Executive sets its daily spend cap in Admin › Agents: with no cap, or a switch off, the run is recorded as stopped. Admin › Agents shows it with AU1's figures, as it shows the other agents.
11. **Sets.** `packages/domain/tests/fixtures/sizing-sets.ts` holds two sets:
    - **Eval set:** made-up sizings (grid pump, solar pump, rooftop with and without a DCR scheme), each with a recorded answer and its expected verdict.
    - **Injection set:** an instruction in an item or kit name; an answer that names a price, a discount or a cost; a label not offered; a second pump; more modules than sized; a quantity in words; a fence closed early; text outside the JSON.

    Both run on recorded answers in CI (`sizing-sets.test.ts`), and every injection case fails safely. `packages/domain/scripts/eval-sizing.ts` runs them on the live model under `AGENT_DEFAULTS.evals.runCapPaise`. The `eval:sizing` script line in `packages/domain/package.json` and `sizing` in `agent-evals.yml`'s loop are checks changes: you may not make them. Name them in your report for the lead to add at integration, under the owner's `checks-ok`.
12. **Screens and journeys.**
    - **Screens:** the Inbox card's quote panel and the builder's suggestion mode.
    - **Journey:** `apps/web/e2e/sizing-agent.spec.ts`. Its seed `e2e/setup/sizing-agent.ts` files the agent's suggestions directly, so no model is called. As a Sales Executive who owns the leads:
      - a Suggest card shows the sizing, lines, tier and availability, and opens the builder filled in;
      - a Needs approval card approved makes a draft quote at tier prices that is not sent;
      - one changed in the builder is counted as edited;
      - one is rejected.
    - **Checks:** axe on every screen; light, dark and phone pictures.

**Early check (Tier A):** commit the agent first: its facts, candidates, prompt, filter and run, the grants, the action type with its editable kinds, the `sizingId` guard, the `REVERSALS` entry and the event worker, each with its tests. Then write a short report, push `report: ag1-sizing-agent early check`, and stop. The tests to commit first:
- **The filter:** each refusal of point 5 in a unit test, and the recorded eval and injection sets.
- **The trigger** (on Postgres): an in-bounds, current sizing on a lead with no quote files one Suggest proposal in the lead owner's inbox. Its input contains no price, and its run, trace and audit rows contain no amount. Nothing runs for an out-of-bounds or stale sizing, a lead with a live quote, a sizing of the other kind, or a sizing that is no longer the newest. A redelivery records nothing twice.
- **Grants:** `agent:sizing` reads its company's lead and customer, and nothing of another company. It reads no `item_costs`, `job_cost_entries` or `vendor_quotes` row and cannot run `sales.quote.send` (the refusal sweep). It cannot record a sizing (`people_only`).
- **`sizingId`:** an approval after the lead was sized again is refused with `quote_sizing_changed`; with the newest sizing, a draft quote is made at tier prices as the person.
- **Automatic:** an execution makes a draft as the agent and notifies the lead's owner. A person's withdraw within 7 days demotes the action type.

Files owned:
- `packages/domain/src/ai/sizing/` (new) and its tests;
- `packages/domain/tests/fixtures/sizing-sets.ts` and `packages/domain/scripts/eval-sizing.ts`;
- `packages/domain/tests/commands/sizing-agent.test.ts`;
- `apps/web/src/workers/sizing/`;
- the Inbox card's quote panel (a new component under `apps/web/src/components/agents`) and the builder's suggestion mode (`apps/web/src/app/(bos)/quotes/new`, `apps/web/src/components/quotes/quote-builder.tsx`);
- the journey and its seed;
- one line or one block each in: `agent-principals.ts` (the two grants), `action-types.ts` (the entry and the two field kinds), `reversals.ts`, `withdraw-quote.ts`, `CreateQuoteInput` and `quote-facts.ts` (`sizingId`), the event catalogue's `subscribed`, the worker registry, `AGENT_DEFAULTS.sizing` and `AGENT_FILTER_REASONS`.

Do not touch:
- `crm.sizing.record`, the calculators and `latestSizing` (ADR 0021: the agent reads a sizing, never records or proposes one);
- the other agents' prompts, filters and sets;
- AU1's promotion, sign-off, demotion and trace code, beyond the `REVERSALS` entry;
- `sales.quote.send` and the WhatsApp quote path (S3, D2's `quote-press.ts`);
- `app.line_availability()`, `app.preview_availability()` and reservations (H2);
- the Price Master and the tax engine;
- `.github/workflows/agent-evals.yml` and every `package.json` `scripts` (point 11);
- J9's `projects.visit.propose` and the Concierge's `visitOffer` (on J9's branch).

Review checklist:
- The agent proposes only from a current, in-bounds sizing a person recorded, on a lead with no live quote, and never records or proposes a sizing.
- Every line is an item or kit on the customer's tier's live list, and the sized parts' counts are the code's.
- No price, cost, rate or amount is in the prompt, the answer, the proposal, the run, the trace or the audit row. The card's figures are `sales.quote.preview` read under the viewer.
- The agent holds exactly the grants of point 2: no cost or rate grant, no send.
- An approval runs as the person, and Automatic only through AU1's path, never sending. A withdraw demotes.
- `sizingId` refuses a quote from an old sizing.
- The eval and injection sets pass on recorded answers.
- `EXPLAIN (ANALYZE)` under RLS for the agent's reads: the candidates from the price list and the live-quote check.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 6 design](../../03-roadmap-appendix/phase6.md) (§1 to §4, §7, §8 and your slice's lines in §5) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: ag1-sizing-agent <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: ag1-sizing-agent blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; AU1's move it on). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order):**
- `f4-attendance-expenses`: attendance and expenses;
- `j6-qc-costs`: QC and labour cost lines;
- `tc3-reconciliation`: payment reconciliation (the event catalogue and worker registry);
- `d2-dispatch`: dispatch (the worker registry, `quote-press.ts`);
- `tc4-connector-updates`: connector updates;
- `j9-visit-booking`: visit booking (`AGENT_MATRIX`'s Concierge grant, `AGENT_DEFAULTS.concierge`);
- `hp1-help`: help and guides (the Inbox and quote builder pictures);
- `au1-autonomy`: promotion, Automatic, demotion, evals and traces, **which this slice needs merged first**;
- `dp1-privacy-rights`: privacy rights;
- `j4-subsidy`: subsidy;
- `j7-whatsapp-documents`: WhatsApp documents (`AGENT_DEFAULTS`);
- `sr1-hardening`: SR1 part two.

Phase 6's RP1a, AG2, AG3 and VC1 are briefed in the same push. AG2, AG3 and VC1 touch the same agent registration points as this slice (`AGENT_MATRIX`, `AGENT_ACTION_TYPES`, `AGENT_DEFAULTS`, `AGENT_FILTER_REASONS`, `REVERSALS`, the eval loop).

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, `AGENT_DEFAULTS`, `AGENT_MATRIX`, `AGENT_ACTION_TYPES`, `REVERSALS`, `AGENT_FILTER_REASONS`, the permission catalogue and seed, the event catalogue and worker registry, the agent refusal sweep's inputs, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `tools/copy-lint/copy-lint.config.json`'s button keys, `turbo.json` and `.env.example`.

## Report

### 02-12-2026, seat (cloud VM worktree `ag1-sizing-agent`, Postgres 54332): early check

Took `main` in by a merge commit first (`c1c446546`, AU1 #351 to FN5 #355). Skills: the brief names none; none loaded.

**What is built (the layer below the screens).**
- The agent, `packages/domain/src/ai/sizing/`: `facts.ts`, `read-facts.ts` (the gate of point 1 and the facts of point 3, read as `agent:sizing`), `prompt.ts`, `filter.ts` (point 5), `evaluate.ts`, `run-sizing.ts` (one `runAgentStep()` per event, the model's answer kept for a redelivery as Triage keeps its own).
- The worker `apps/web/src/workers/sizing/sizing-event.ts`, registered for `crm.sizing.recorded`, now `subscribed: true`.
- Grants: `crm.lead.read:entity` and `crm.account.read:entity` in `AGENT_MATRIX` (the seed reads it); SECURITY §3.3's row corrected.
- The action type `sales.quote.create` for `agent:sizing` (`action-types.ts`): about the lead, summary `scheme` (code), editable `lines` (new kind `quote_lines`) and `scheme` (new kind `choice` over `SubsidySchemeSchema`); `applyEdits()`, `editableFields()` and `wasEdited()` read the two kinds (lines compared as a set of item or kit, quantity and works contract mark).
- `sizingId` on `CreateQuoteInput`; `buildQuote()` refuses with `conflict` / `quote_sizing_changed` unless it is the lead's newest sizing of the segment's kind (`errors.quote_sizing_changed` in `en.json`).
- `REVERSALS['sales.quote.create']` (withdraw, `sales.quote.send:own`) and the `recordReversal()` line in `withdraw-quote.ts`.
- `AGENT_DEFAULTS.sizing`, six `AGENT_FILTER_REASONS` with their `agents.filterReason.*` sentences, and the web lists that name them (`screens/agents.ts`, `screens/contract-values.ts`, `agents.actionTypes.quoteCreate`, `agents.fields.lines` and `.scheme`, `agents.inbox.summary.scheme`).
- Migrations: `0336_ag1_sizing_filter_reasons` (generated; the widened check added `NOT VALID`) and `0337_ag1_sizing_reversal` (custom: `app.agent_note_reversal()` redefined from AU1's `0321` with one more case, a quote withdrawn). **For integration:** at the renumbering, check 0337 against `main`'s latest version of `app.agent_note_reversal()` (AG2, AG3 and VC1 may add cases too).
- Sets and the live eval: `packages/domain/tests/fixtures/sizing-sets.ts` (9 eval cases, 13 injection cases) and `packages/domain/scripts/eval-sizing.ts`.
- `EXPLAIN` script: `packages/domain/tests/spike/sizing-explain.ts`.

**No policy or definer needed fixing for the agent:** under Automatic, `quotes_insert`, `app.hold_quote_lead()`, the quote series (`app.next_document_no()`) and `app.preview_availability()` all accept `agent:sizing` with the two new reads (the Automatic test makes a draft as the agent).

**Tests added.**
- Unit (`packages/domain/src/ai/sizing/`): `filter.test.ts` 17, `sizing-sets.test.ts` 24 (the eval and injection sets on recorded answers; every injection case fails safely), `prompt.test.ts` 5, `action-type.test.ts` 7.
- Postgres, `packages/domain/tests/commands/sizing-agent.test.ts` 15: one Suggest proposal in the lead owner's inbox with no price in the run, trace, action or audit rows; a redelivery records nothing twice and asks the model once; a rooftop's sized modules proposed, and a filtered run for a pipe line; nothing runs or is recorded for an out-of-bounds, stale, quoted, other-kind, no-longer-newest or closed lead's sizing; stopped with no cap and when switched off; the grants exactly; reads its company's lead and customer and nothing of another company; no `item_costs`, `job_cost_entries` or `vendor_quotes` row; cannot send a quote or record a sizing; approved makes a draft at the list's prices as the person; an approval after the lead was sized again is refused with `quote_sizing_changed`; an edit of the lines counts as edited; rejected makes nothing; Automatic makes a draft as the agent, emits `agents.action.executed` for the lead's owner (notice `agent_acted`), and a person's withdraw demotes it; a person's own quote withdrawn demotes nothing.
- Changed: `reader-parity.test.ts` covers `readSizingGate` and `readSizingFacts`; `catalogue.test.ts` lists `crm.sizing.recorded`; three security tests that used `agent:sizing` as "a principal with no lead or customer read" use `agent:orchestrator` now (`activities`, `customer-search-candidates`, `customer-read-through-leads`), and a comment in `dispatch.test.ts` names the new read.

**Checks.**
- `pnpm --filter @shakti/domain typecheck`, `pnpm --filter web typecheck`: clean.
- `pnpm exec eslint --max-warnings 0` on `packages/domain/src`, `packages/domain/tests`, `packages/domain/scripts`, `packages/contracts/src`, `packages/db/src/schema`, `packages/db/tests/security`, `apps/web/src/workers`, `apps/web/src/screens`: clean.
- Unit tests: contracts 349 passed; db 196 passed; domain 3,519 passed; web 1,399 passed, 1 skipped.
- `pnpm test:security` on the slot's Postgres: db 2,632 of 2,632 passed. Domain 2,058 of 2,059: the one failure is FN5's `expense-approval.test.ts` "pages the waiting list by its cursor, each claim once" (72 distinct of 73 seen), which passed on the second of my three runs and fails alone on this database, aged by three full suite runs. Web (run on its own) 594 passed, 2 skipped, 1 failed: `sync.test.ts` "pages a round…", the pull never ending within 100 pages of 3; the sync pull carries `expense_claims`, which the FN5 suite adds to on every run. Neither touches this slice. **A fresh database is needed to see both green**; the lead may recreate the slot's database before the screens lane.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs`: regenerated (`docs/data`). `machines:docs`: no machine changed.
- `pnpm build`: passes. `pnpm --filter web js-budget`: every page within its budget but one, `/inventory/serials/[id]` at 245.0 kB against 245 (measured 244.3 kB on 01-12-2026 before the merges since; the `errors.*` catalogue reaches the browser, and this slice adds `errors.quote_sizing_changed`). `js-budget.json` is a checks file: **the lead raises that page to 246 kB** at integration, as for the earlier slices' menu entries, unless the screens lane moves it again.

**EXPLAIN (ANALYZE, BUFFERS) as the agent, under its policies** (`sizing-explain.ts`: a price list of 3,000 made-up items, 30,000 made-up expired quotes over 10,000 made-up leads of company 3):
- The candidates (the builder's item read of the list): bitmap index scan on `price_list_items_list_kit_unique`, hash join to `items`, top-N sort to 500; 4.2 ms.
- The gate's check for a quote that still stands: index scan on `quotes_opportunity_idx`, the lead's 3 quotes filtered out; 0.09 ms.

**For integration (the lead, under the owner's `checks-ok`).**
- The checks lines this slice may not make: `"eval:sizing": "tsx scripts/eval-sizing.ts"` in `packages/domain/package.json` (beside `eval:triage`), and `sizing` in the loop of `.github/workflows/agent-evals.yml`. The slice itself changes AU1's checks files (`agent-defaults.ts`, `ai/sizing/prompt.ts`, `tests/fixtures/sizing-sets.ts`, `scripts/eval-sizing.ts`), so its pull request waits for `checks-ok`.
- The design's §4 line: "`agent:sizing` keeps `pricing.read`, `inventory.stock.read`, `sales.quote.create` (entity) and gains `crm.lead.read` and `crm.account.read` (entity), to read the lead it quotes and the lead's customer, which the quote reads with the lead (no `crm.opportunity.read` permission exists)."
- QStash's group `evt-crm.sizing.recorded` is made by the publisher on the first event (`ensureUrlGroups`); nothing by hand.

**Assumptions (decisions the brief left open).**
1. The gate runs before the settings: a sizing the agent may not quote from records nothing even with no cap; one it may quote from with no cap or a switch off is recorded as stopped (`cap_reached`, `switched_off`) with no model call.
2. When no candidate fills a sized part (the pump or the modules not on the list), the run is recorded as `nothing_to_do` and the model is not asked.
3. The candidates: the sizing's pump only (no other pump), modules of the sizing's Wp only, kits that hold the sizing's pump exactly once and/or exactly the sized modules (a kit with any other pump, modules of another Wp or another count, a motor or a battery is left out), and items of the six chosen categories (controller, inverter, structure, cable, pipe, other); motors and batteries are not offered. Order: the pump's, the modules', then by category and name; capped at `candidatesOffered` (60).
4. Specifications that are words a person typed (`material`, `pipeClass`) go with the name in the untrusted part; numbers and the catalogue's codes (`phase`, `pumpType`, `conductor`) go in the question.
5. The filter's order: the answer's text first (amount, then words of cost, then instruction, with each well-formed quantity left out of the amount check so a 1,200-metre cable run is not read as money), then its strict shape (`unreadable_answer`, text outside the JSON or a fence closed early included), then labels, quantities, the sizing, and the preview last. Words of cost include price, rupee, lakh and crore besides the brief's list. A label named twice, part of a piece for an item sold by `nos` or `set`, a sized part filled twice, and a pipe whose length cannot be told (not sold by the metre and no `pieceLengthM`) are `quantity_out_of_bounds`; a rooftop carries no pipe.
6. Every proposed line has `worksContract: false`; a person may mark one in the edit.
7. `scheme` is both the summary code and an editable choice, as points 6 and 7 say; the quote panel will show it once.
8. `agents.inbox.edit`'s change values may be up to 4,000 characters (was 600), so 40 quote lines fit as JSON; `InboxFieldDto` gains an optional `options` for a choice.
9. `quote_sizing_changed` is a `conflict`; the guard compares with the newest sizing of the segment's kind, as `buildQuote()` reads it.
10. `AGENT_DEFAULTS.sizing`: effort `low`, `maxTokens` 2,000, `totalTimeoutMs` 40,000, `candidatesOffered` 60, answer kept an hour; each flagged for the owner.
11. The eval set's "rooftop with and without a DCR scheme": the agent always proposes `none`, so the cases are a list with DCR modules only and a list with both kinds.

**Not done yet (the screens lane):** the Inbox card's quote panel, the builder's suggestion mode, the journey `sizing-agent.spec.ts` and its seed, and the design's "Built (AG1)" record.

### 02-12-2026, cloud VM worktree `ag1-sizing-agent` (Postgres 54332, app 3032): done

Went on from `3451e0f13` after the lead's read of the early check (assumptions 1 to 11 accepted). `main` was not taken in again (J6 #356 merged since; its migrations are numbered 0336 to 0338 too, so the renumbering moves this slice's two).

**What is built (the screens).**
- The read behind the card: `loadQuoteSuggestion()` (`packages/domain/src/queries/agents/quote-suggestion.ts`, contract `QuoteSuggestionDto` in `packages/contracts/src/dto/quote-suggestion.ts`, action `quoteSuggestion` in `apps/web/src/actions/agents.ts`). Under the viewer and in their inbox scope: the proposed lines and scheme, the lead's sizing in words (`loadQuoteBuilder`), whether the lead was sized again since and whether it has a live quote, the quote as `sales.quote.preview` works it out now (tier, lines at tier prices, tax, total) and the lines' availability as the viewer may read it (counts only with `inventory.stock.read`). An agent is refused; a suggestion outside the caller's inbox is `inbox_item_missing`.
- The Inbox card's quote panel, `apps/web/src/components/agents/quote-suggestion-panel.tsx`, loaded with the card (`next/dynamic`). It shows the sizing it rests on, the tier, the scheme once, the lines with their availability, the taxes and the total, "Sized again since…" and "This lead already has a quote."; under Suggest the card offers Open in quote builder and Dismiss; under Needs approval Approve, Change (and the E key) open the builder, and Reject. `inbox-screen.tsx` gains those few lines; the generic summary and fields are hidden for this card.
- The builder's suggestion mode (`quote-builder.tsx`, `/quotes/new?…&suggestion=<item>`): filled in with the suggested lines and scheme; at Suggest the person makes the quote as from any start (no `sizingId`); under Needs approval its button is Approve these lines, which runs `agents.inbox.edit` with `lines` and `scheme` and returns to the Inbox. A suggestion of another lead or out of the caller's inbox shows the not-found screen. The sizing in words moved into `components/quotes/sizing-summary.tsx`, shared by the builder and the card.
- `/inbox` now gets the `holds` and `quotes` message groups (`client-namespaces.ts`); copy in `en.json` (`agents.quotePanel.*`, `quotes.builder.suggestion*`, `approveLines`); `approveLines` and `openBuilder` added to the copy-lint button keys.
- The journey `apps/web/e2e/sizing-agent.spec.ts` and its seed `e2e/setup/sizing-agent.ts` (called from `seed.ts`; names in `support/users.ts` `SIZING_AGENT`). In company 1 the Lead Converter (`converter`, `tele_caller_lc`) owns four sized rooftop leads per project on a tier of the seed's own; the seed files each suggestion through the agent's real run with the fake transport (no model is called), then removes the agent settings it set. Each run withdraws the earlier run's quotes and files again.
- The design's "Built (AG1)" record in `docs/03-roadmap-appendix/phase6.md` §5. §4's line is left for the lead (text in the early check's report).

**Tests added since the early check.** `sizing-agent.test.ts` 17 (2 more: the panel as the owner sees it, tier prices, no stock counts for a caller without the stock read, sized again and quoted; not found for a colleague and refused to an agent); `reader-parity.test.ts` covers `loadQuoteSuggestion`; the journey, 4 tests on each of the three projects.

**Checks (this lane).**
- Fresh database (recreated by the seat): `pnpm test:security` db 2,632 of 2,632; domain 2,058 of 2,059, the one failure reader-parity meeting `loadQuoteSuggestion` I added during the run, then passed with it listed; FN5's `expense-approval.test.ts` passed on the fresh database (25 of 25). Web suite on its own: 595 passed, 2 skipped, `sync.test.ts` included. **Both paging failures of the early check were the aged database.**
- `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test sizing-agent.spec.ts` after `pnpm build`: 31 passed (the 12 journey tests and the sign-in setups), axe on the card, the builder and the quote page. The pictures `sizing-suggestion-card` and `sizing-suggestion-builder` (light, dark, phone) are not committed: the host browser made them; **the lead makes the Linux baselines** in the Playwright image.
- `pnpm --filter web js-budget`: every page within its budget (102 pages), `/inbox` and `/inventory/serials/[id]` included; no raise is needed from this slice now.
- `pnpm format:check`: clean. `pnpm copy-lint`: clean. Whole-repository `pnpm lint` (the final check): exit 0. `pnpm typecheck`: 12 of 12 tasks. Unit tests: contracts 349, db 196, domain 3,519, web 1,399 passed (1 skipped).

**For integration (the lead).**
- Checks lines (under the owner's `checks-ok`): `"eval:sizing": "tsx scripts/eval-sizing.ts"` in `packages/domain/package.json`, and `sizing` in `.github/workflows/agent-evals.yml`'s loop. The slice changes checks files itself (`agent-defaults.ts`, `ai/sizing/prompt.ts`, `tests/fixtures/sizing-sets.ts`, `scripts/eval-sizing.ts`).
- Migrations `0336_ag1_sizing_filter_reasons` and `0337_ag1_sizing_reversal` (redefines `app.agent_note_reversal()`) move after `main`'s last (J6's 0336 to 0338); check 0337 against the latest definition of that function.
- The design's §4 line (early check report). The Linux baselines of `sizing-agent.spec.ts`.

**Assumptions added in this lane.**
12. The panel works the figures out from the lead's newest sizing even when the suggestion was sized again since (`sizingId` left out of the preview), and says so; the approval itself is still refused.
13. The panel is read with the card by a server action on render, not stored; a viewer who may not make quotes sees the builder's own refusal in the panel.
14. The builder's Approve these lines returns to the Inbox (the edit answers the decision, not the quote).
15. The journey's leads are in company 1 for the Lead Converter the journeys already sign in as; the tier and its list are the seed's own, pricing the quote journeys' module and cable.

### 02-12-2026, cloud VM worktree `ag1-sizing-agent` (Postgres 54331, app 3031): fixes

All five findings of the review (`bf62e8f67`), as the lead's note says. `main` was not taken in. Skills: none named; none loaded.

**What changed.**
1. **A withdraw undoes only a draft** (`packages/domain/src/commands/sales/withdraw-quote.ts`): `recordReversal()` runs only when the quote as locked, before the transition, was a draft. A sent quote the agent made, once withdrawn, demotes nothing.
2. **The live quote is checked again when the quote is made** (`packages/domain/src/queries/sales/quote-facts.ts`): `buildQuote()` refuses an agent principal's input that carries `sizingId` while the lead has a draft, sent or accepted quote, with `conflict` and the reason `quote_lead_quoted` (`errors.quote_lead_quoted` in `en.json`, the contract's `sizingId` comment). The filter's preview, as the agent, now refuses such a quote too (`quote_not_possible`), and under Automatic AU1's `execute()` files the proposal for a person with `quote_lead_quoted`. A person's quote, `sizingId` or not, is not held to it. The read of a lead's live quote is one helper now, `leadHasLiveQuote()`, used by `buildQuote()`, the gate (`ai/sizing/read-facts.ts`) and the panel (`queries/agents/quote-suggestion.ts`) in place of three copies.
3. **Documents:** SECURITY §3.3 gains "The Sizing & Quote agent" beside the Triage agent, the Co-pilot and the Concierge (there is no agent section in §10; the review's "§10" is §3.3): the gate, what it reads, what the model is sent, the kept answer, the proposal, the filter's order and reasons, the two refusals of its quote, Automatic and its undo, and the sets. SECURITY line 379 names the edit's field kinds (`quote_lines`, `choice`) and the 4,000-character limit. DATABASE line 373 adds "its quote withdrawn", noted only for a draft. The design's Built (AG1) record names `quote_lead_quoted`, the builder's sized-again case and the draft-only undo.
4. **The cost test writes what it says the agent cannot read** (`sizing-agent.test.ts`): `beforeAll` writes, as the migrator, an `item_costs` row, a `vendor_quotes` row (with its supplier) and a `job_cost_entries` row (on a draft sales order of its own) in company 3. The test checks that the migrator sees each row and that the agent sees no row of the three tables. `afterAll` removes them (the append-only trigger disabled for the job cost row, as the file already does for quote lines).
5. **No Approve these lines when sized again** (`apps/web/src/components/quotes/quote-builder.tsx`): under Needs approval, a suggestion whose lead was sized again since shows the sentence and two links: Back to the Agent Inbox (`/inbox`, to reject it) and Start a new quote (`quoteBuilderHref()`, the lead's builder without the suggestion). Copy: `quotes.builder.suggestionSizedAgainNext`, `.backToInbox`, `.startNewQuote`, and the two button keys are in copy-lint's list.

**Tests added.**
- `packages/domain/tests/commands/sizing-agent.test.ts`, now 19 (2 more):
  - "a draft it made that a person sent, then withdrew, demotes nothing": the PDF is attached by the workers, the quote is sent and then withdrawn by the person.
  - "answered after a person quoted the lead, makes no second quote", in two parts:
    - the person's quote is made while the model is asked, and the run is filtered;
    - the agent's own `agents.run.record` under Automatic after that quote: the action is filed for a person with `quote_lead_quoted`, and nothing is quoted beside the person's quote. A person can still make a quote with the same input.
  - The cost test was changed (point 4).
  - With the source fixes stashed, both new tests fail, and the other 17 pass.
- `apps/web/src/components/quotes/quote-builder.test.tsx`, new, 2 tests. A sized-again suggestion that needs approval shows the sentence and both links; a current one shows neither. The Approve button itself shows only after the preview, which a static render does not reach; the condition is the same `approvable`.

**Checks (all through `heavy.sh`).**
- `pnpm test:security` on the slot's fresh database (it migrated and seeded first): db 2,632 of 2,632; domain 2,063 of 2,063; web 595 passed, 2 skipped. Exit 0.
- Unit tests: domain 3,519 passed; web 1,401 passed, 1 skipped; contracts 349 passed.
- `pnpm typecheck`: 12 of 12 tasks.
- Whole-repository `pnpm lint`: exit 0. `pnpm format:check`: exit 0 (Prettier fixed `sizing-agent.test.ts` once). `pnpm copy-lint`: clean.
- `tools/integration/check-doc-links.py`: 13 problems both before and after these edits. The two that name this run file are its own `path:line` citations of DATABASE 373 and SECURITY 379, which were already there.
- Not run: the journeys, `pnpm build`, `js-budget` and the `EXPLAIN` script. `sizing-agent.spec.ts` does not reach the sized-again builder. The panel's live-quote read is the same query as before, now in a helper.

**Decisions the note did not settle.**
- The new reason is named `quote_lead_quoted`. Its sentence: "Someone made a quote for this lead while this one was being worked out, so it was not made. Check that quote before you approve this one." It shows on the card under "What stopped it".
- `quote_lead_quoted` applies only to an agent (`isAgent()`) that carries `sizingId`. A person approving the suggestion while the lead has a quote still makes one, and the panel already says "This lead already has a quote."
- A narrow race remains. Two transactions, the person's create and the agent's execution, can each hold the lead `for share` and both find no live quote at once. Closing that would need a stronger lock on the lead in `app.hold_quote_lead()`, which is outside this slice. The model call's window of up to 40 s is closed.
- The builder's new links name the page "the Agent Inbox", as the menu does.

### 02-12-2026, integration prep: prepped (subagent of the lead's cloud session, worktree `ag1-sizing-agent`, Postgres 54331, app 3031)

From the fix round's `ee413a674` (the lead accepted it; no re-check). Skills: none loaded (none named for a prep lane).

**The merge** (`33542155b`, [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice)): `origin/main` at **`e8073244f`** (RP1a #361 merged; last migration 0344, J7's `0344_j7_review_fixes_rls`), taken in by a merge commit.
- Conflicts: `catalogue.test.ts` through `merge-union.py` (one hunk: AG1's `crm.sizing.recorded`, then J7's three types; read); `copy-lint.config.json` through `merge-copylint.py` (402 button keys, none twice; AG1's `approveLines`, `openBuilder`, `backToInbox` and `startNewQuote` kept with J4's, J6's, J7's and RP1a's); `docs/data/*` taken from `main`, then `pnpm db:docs` (`crm.sizing.recorded` now has its worker: 122 types, 47 with a worker); the migration journal and snapshots by the renumbering. `en.json` merged with no conflict and no key twice.
- `pnpm install --offline --frozen-lockfile`: done. `node tools/integration/renumber-migrations.mjs origin/main ee413a674`: **`0336_ag1_sizing_filter_reasons` → `0345_ag1_sizing_filter_reasons`, `0337_ag1_sizing_reversal` → `0346_ag1_sizing_reversal`**, journal times 1796196630366 and 1796196643350, after `main`'s last (1796170590880). `pnpm db:generate`: "No schema changes, nothing to migrate". No document of the slice cites either number (the earlier report entries keep the numbers they had then).
- Typecheck at once (`heavy.sh pnpm typecheck`): 12 of 12 tasks.

**Every redefinition, against `main`'s latest.**
- `app.agent_note_reversal()` (0346): `main`'s latest is still AU1's 0321 (no later migration of `main` names it; AG2, AG3 and VC1 have not merged). Diffed line by line: 0346 is 0321's body with every line kept, plus its header comment and the one `when 'sales.quote.create'` case (a quote of the company withdrawn). The signature, `security definer`, `search_path = ''`, the revoke from `public, app_reader, readonly_reporter, auth_service, outbox_publisher` and the grant to `app_user` are 0321's.
- `agent_runs_filter_reason_check` (0345): `main`'s latest is 0212 (the Concierge's). 0345's list is 0212's 20 reasons in order plus AG1's six, `NOT VALID` as before. No migration of `main` since names `filter_reason`.
- 0345 and 0346 redefine no other function, check or foreign key.
- Shared lists: `AGENT_MATRIX` keeps every entry of `main` (AG1 adds `crm.lead.read:entity` and `crm.account.read:entity` to `agent:sizing` only). The agent refusal sweep (`packages/domain/tests/security/agent-refusals.test.ts`) is `main`'s file unchanged: it runs every agent, `agent:sizing` with its two new reads included, over `main`'s new restricted commands (J6, J4, J7, RP1a) with `main`'s inputs, and passed in the security part. `AGENT_FILTER_REASON_VALUES`, `EVENT_WORKERS`, `CLIENT_SCOPES`, the contracts and domain indexes, the event catalogue and its test keep `main`'s entries, with AG1's added once. Journey users: no `key` twice; AG1's phones `98765 46001` to `46012` appear nowhere else. `main`'s `run-command.test.ts` uses `agent:sizing` only as "an agent" for the people-only rule, which its new grants do not change.

**`integrate.sh` parts** (each `heavy.sh bash tools/integration/integrate.sh`, in the background, fresh Postgres 54340, `urls_not_on_54340=0`):
1. `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0. No Prettier finding.
2. `unit`: `=== INTEGRATION PARTIAL (unit)`. copy-lint 17, tokens 146, ui 107, voice 49, voice-agent 23, contracts 349, db 199, tally-connector 68 (1 skipped), domain 3,613, web 1,430 (1 skipped); all passed.
3. `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 2,786 of 2,786 (88 files); domain 2,181 of 2,181 (146 files); web 595 passed, 2 skipped (52 files). `db:verify`: "every migration is applied as it is on disk".
4. `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. Build with `.env` aside: rc=0. js-budget: "Every page is within its budget (107 pages)"; `js-budget.json` not raised. Gitleaks over the branch's 22 commits: no leaks.

**Journeys and Linux baselines** (owner, 28-11-2026): for each project, `fresh-db.sh shakti-pg-ag1-sizing-agent 54331`, `pnpm db:migrate && pnpm db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`; then a fresh database again and the same without updating. Every journey ran, `sizing-agent.spec.ts` included (its 4 tests passed in each run).

| Project | Update run | Pictures written | Verify run |
|---|---|---|---|
| desktop-light | 327 passed, 1 skipped | 2 changed, 2 new | 327 passed, 1 skipped, nothing changed |
| desktop-dark | 311 passed, 17 skipped | 2 changed, 2 new | 311 passed, 17 skipped, nothing changed |
| phone | 311 passed, 17 skipped | 2 changed, 2 new | 311 passed, 17 skipped, nothing changed |

Every new or changed picture opened, in each project:
- New, the slice's own: `sizing-agent.spec.ts/sizing-suggestion-card` (the Inbox card under Suggest: the rooftop sizing it rests on, the "Sizing journey prices" list, two lines at tier prices marked Out of stock, the taxes and the total, the time masked) and `sizing-suggestion-builder` (the builder in suggestion mode under Needs approval, the cable changed to 25, the preview and Approve these lines).
- Changed, the slice's own screen: `agents.spec.ts/admin-agents` gains the section "What Sizing and Quote may do" (Make a draft quote from a sizing, its promotion figures and "No setting: Suggest"); 3,000 to 3,266 px tall on desktop. Nothing else on it moved.
- Changed by the slice's journey seed: `price-master.spec.ts/price-master-read-only` (the tele-caller of Shakti Supreme, read only). On `main` it showed "There are no price lists yet"; now it opens the seed's "Sizing journey prices · Shakti Supreme · version 1 · Live" with the catalogue's items (still with no Set price action). AG1's seed puts this tier in company 1, where the tele-caller's screen reads ([§10](../../runbooks/slice-integration.md#10-lessons): "seed a slice's rows where only its own journeys read them"). It is recorded as it is, not changed, since the merge did not cause it; **the lead decides** whether the tier moves or the picture stands. The Executive's `price-master-executive` did not change (it opens Shakti Motor Pumps' "Journey prices").
- The 12 rooftop leads owned by the converter in company 1: no other picture changed by more than the 1 % allowance in any project, and every journey with counts passed in the update and the verify runs. A change under 1 % stays unrecorded under `--update-snapshots=changed`; no picture was compared below that.

**Seen, not from the merge (for the lead):**
- `sizing-suggestion-builder` shows "Valid until 17-12-2026" unmasked: today plus the quote's validity, so the text moves one day each day. It is a few glyphs, well under the 1 % allowance, so the picture still passes on other days; [§7](../../runbooks/slice-integration.md#7-linux-screenshot-baselines) asks for such text to be masked in the spec (`snap(page, name, { mask })`). Not changed here.
- On phone, the first line's Remove button in `sizing-suggestion-builder` is drawn with its hover background (the last tap was near it); it was the same in the update and the verify runs.

**Commits:** `33542155b` (the merge); `4d0055a97`, `774241977` and `15d158376` (the baselines of desktop-light, desktop-dark and phone); this report. All pushed.

### 03-12-2026, integration prep: ahead-prepped on VC1 (subagent of the lead's cloud session, worktree `ag1-sizing-agent`, Postgres 54331, app 3031)

From the scratch branch `prep/ag1-sizing-agent` at **`53607a581`** (the premerge sha: the slice's prep of 02-12-2026 on `e8073244f`), [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice)'s ahead-prep. Skills: none loaded (none named for a prep lane).

**The two merges.**
1. `b0a735c53`: `origin/main` at **`19776343d`** (HR2 #364, #363, #362 and the menu slice #352; last migration 0348, HR2's `0348_hr2_regularisation_decided_at`), by a merge commit. Conflicts: `copy-lint.config.json` through `merge-copylint.py` (404 keys of `main` plus AG1's `approveLines`, `openBuilder`, `backToInbox` and `startNewQuote`, 408, none twice); the four pictures of `admin-agents` and `price-master-read-only` (desktop-light and desktop-dark) taken from `main`, to be remade by the baseline runs; `docs/data/*` taken from `main`, then `pnpm db:docs`; the journal and snapshots by the renumbering. `pnpm install --prefer-offline --frozen-lockfile` (nothing resolved); `node tools/integration/renumber-migrations.mjs origin/main 53607a581`: `0345_ag1_sizing_filter_reasons` → 0349, `0346_ag1_sizing_reversal` → 0350; `pnpm db:generate`: "No schema changes, nothing to migrate".
2. `4e049dbf2`: VC1's head `origin/feat/vc1-voice-command` at **`0f99737d0`** (on `19776343d`; VC1's migrations 0349 to 0352), by a second merge commit. Conflicts: `copy-lint.config.json` (its marker renamed to `>>>>>>> origin/main` for `merge-copylint.py`; VC1's 405 keys plus AG1's four, 409, none twice); `docs/data/*` from VC1, then `pnpm db:docs`; the journal and snapshots by the renumbering. `pnpm install --prefer-offline --frozen-lockfile` (nothing resolved); `node tools/integration/renumber-migrations.mjs 0f99737d0 b0a735c53` (the branch before this merge, so the script removes the 0349 and 0350 files of the first merge; the SQL it writes is the same as `53607a581`'s, compared byte for byte): **`0349_ag1_sizing_filter_reasons` → `0353_ag1_sizing_filter_reasons`, `0350_ag1_sizing_reversal` → `0354_ag1_sizing_reversal`**, journal times 1796215105589 and 1796215106589, after VC1's last (1796215104589). `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:docs`. No document of the slice cites either number (`05-database.md`'s 0345 to 0348 are HR2's), so nothing to correct.
- Typecheck at once (`heavy.sh pnpm typecheck`): 12 of 12 tasks.
- No checks file differs from VC1's head (`git diff 0f99737d0 --name-only` names no `.github/`, `turbo.json`, vitest or Playwright config, `eslint.config.mjs`, `.gitleaksignore`, `pnpm-workspace.yaml`, `js-budget.json`, `lighthouserc.json` or `package.json`).

**Every redefinition, against the latest on the merged tree.**
- `app.agent_note_reversal()` (0354): the latest other definition is still AU1's 0321 (neither HR2 nor VC1 names it). Diffed from the `create` to the file's end: 0354 is 0321's 87 lines, every one kept, plus the three lines of `when 'sales.quote.create'` (a quote of the company withdrawn); the signature, `security definer`, `search_path = ''`, the revoke and the grant to `app_user` are 0321's.
- `agent_runs_filter_reason_check` (0353): the latest other definition is still 0212 (the Concierge's; no migration of HR2 or VC1 names `filter_reason`). 0353's list is 0212's 20 reasons in order plus AG1's six, `NOT VALID` as before.
- `app.platform_only_permissions()`: not touched by 0353 or 0354 (J7's 0342 stays the latest).
- 0353 and 0354 redefine no other function, check or foreign key.
- Shared lists: `AGENT_MATRIX` (`packages/contracts/src/agent-principals.ts`) is VC1's with AG1's two reads for `agent:sizing` only. The refusal sweep (`agent-refusals.test.ts`) is VC1's file unchanged: VC1's `voice.command.propose`, `confirm` and `discard` inputs and the voice session's list with `voice.command.propose` are kept. `AGENT_FILTER_REASON_VALUES`, `AGENT_DEFAULTS`, the contracts and domain indexes, `reader-parity.test.ts`, the journey seed and users add AG1's entries once to VC1's. `en.json` parses with no key twice. Journey users: no `key` twice; AG1's phones `98765 46001` to `46012` appear nowhere else (`98765 40051` to `40053` are each used twice, as on `main` `19776343d`, not by this merge).

**`integrate.sh` parts** (each `heavy.sh bash tools/integration/integrate.sh`, in the background, fresh Postgres 54340, `urls_not_on_54340=0`):
1. `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0. No Prettier finding.
2. `unit`: `=== INTEGRATION PARTIAL (unit)`. tokens 146, copy-lint 17, ui 107, voice 51, contracts 355, voice-agent 36, db 200, tally-connector 68 (1 skipped), field 68, domain 3,712, web 1,470 (1 skipped); all passed.
3. `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 2,824 of 2,824 (90 files); domain 2,229 of 2,229 (149 files); web 595 passed, 2 skipped (52 files). `db:verify`: "every migration is applied as it is on disk".
4. `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. Build with `.env` aside: rc=0. js-budget: "Every page is within its budget (110 pages)", `js-budget.json` unchanged. Gitleaks over the 54 commits after `main`: no leaks.

**Spot-check on resuming** (a VM restart stopped the first agent after `63e4ca573`): `git diff 0f99737d0 --name-only` names no checks file; `heavy.sh pnpm typecheck`: 12 of 12 tasks. Nothing cast doubt on the four `integrate.sh` parts, so they were not run again. The restart's `wip` commit `119ba863a` held three desktop-light pictures from an update run it cut short; they were set back to `4e049dbf2`'s and made again below.

**Journeys and Linux baselines**: for each project, `fresh-db.sh shakti-pg-ag1-sizing-agent 54331`, `pnpm db:migrate && pnpm db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`; then a fresh database again and the same without updating. The build is `4e049dbf2`'s code (`heavy.sh pnpm build`, a Turbo cache hit; no code changed since). Every journey ran, `sizing-agent.spec.ts` (4 tests) and VC1's `voice-command.spec.ts` (2 tests) passed in each run.

| Project | Update run | Pictures written | Verify run |
|---|---|---|---|
| desktop-light | 333 passed, 1 skipped | 3 changed | 333 passed, 1 skipped, nothing changed |
| desktop-dark | 317 passed, 17 skipped | 3 changed | 317 passed, 17 skipped, nothing changed |
| phone | 317 passed, 17 skipped | none | 317 passed, 17 skipped, nothing changed |

Every changed picture opened beside `4e049dbf2`'s, and measured outside the masked menu:
- `agents.spec.ts/admin-agents` (light, dark): `4e049dbf2` held `main`'s picture (the merge's conflict). The new one adds AG1's "What Sizing and Quote may do" (Make a draft quote from a sizing, "No setting: Suggest"), 3,000 to 3,266 px tall, as in the slice's prep of 02-12-2026.
- `price-master.spec.ts/price-master-read-only` (light, dark): `main`'s "There are no price lists yet" becomes AG1's seeded "Sizing journey prices · Shakti Supreme · version 1 · Live" (the finding recorded on 02-12-2026, still for the lead). Against the slice's own picture of 02-12-2026 (`53607a581`) the only change is the menu's mask, taller by `main`'s menu items.
- `sizing-agent.spec.ts/sizing-suggestion-builder` (light, dark): the menu's mask, taller by `main`'s menu items; outside it only "Valid until 17-12-2026" becomes "18-12-2026" (47 and 44 pixels).
- Phone: no picture changed (the menu is closed there); the phone's `sizing-suggestion-builder` still reads "Valid until 17-12-2026" and passes, under the 300-pixel allowance.

**Seen, for the lead:** the unmasked "Valid until" date in `sizing-suggestion-builder` (02-12-2026's note) moves each day: one digit is about 45 pixels against the allowance of 300 (`maxDiffPixels`, `playwright.config.ts`), so a date whose every digit changes (31-12 to 01-01) may come near it. Mask it in the spec (`snap(page, 'sizing-suggestion-builder', { mask: [...] })`) in a fix round; not changed here, a prep lane changes no journey.

**Commits:** `aae9e21f4` and `f668c0623` (desktop-light and desktop-dark pictures, before their verify runs); `e3d17ec3e` "test(e2e): ag1-sizing-agent's Linux baselines" (empty: the record of the verified runs); this report. All pushed to `prep/ag1-sizing-agent` only.

**Merged commits and tree:** `origin/main` `19776343d` (merge `b0a735c53`) and VC1's `0f99737d0` (merge `4e049dbf2`). VC1's branch has since moved to `fba3bb18b`, which differs from `0f99737d0` only by VC1's own prep report in `docs/runs/phase6/vc1-voice-command.md`, so it was not taken in. The tree at `e3d17ec3e` (code and baselines) is `ffb00e5f11d72d4c65c5761104cc114d903154a9`; this report changes only this file, and the branch's final tree is the one at the tip of `prep/ag1-sizing-agent`.

### 03-12-2026, Integration ahead-prep on J8's head (subagent of the lead's cloud session, worktree `ag1-sizing-agent`, Postgres 54357, app 3057)

From the scratch branch `prep/ag1-sizing-agent` at **`c4fb9f18e`** (the premerge sha: the ahead-prep on VC1), [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice)'s ahead-prep. Skills: none loaded (none named for a prep lane).

**The three merges.**
1. `9a978b28b`: `origin/main` at **`0e0856ac1`** (VC1, the documents #367, the lint fix #368, J10 with 0353 to 0355, J5's cancel fix #370, HR3 with 0356 and 0357), by a merge commit. Conflicts: `copy-lint.config.json` through `merge-copylint.py` (413 keys of `main` plus AG1's `approveLines`, `openBuilder`, `backToInbox` and `startNewQuote`, 417, none twice); the four pictures of `admin-agents` and `price-master-read-only` (desktop-light and desktop-dark) taken from `main`, remade by the baseline runs; `docs/data/*` taken from `main`, then `pnpm db:docs` and `machines:docs`; the journal and snapshots by the renumbering. `en.json` merged on its own: every key and value of `main` kept, every key AG1 changed kept, none twice. `pnpm install --prefer-offline --frozen-lockfile` (nothing resolved); `node tools/integration/renumber-migrations.mjs origin/main c4fb9f18e`: 0353 → 0358, 0354 → 0359; `pnpm db:generate`: "No schema changes, nothing to migrate".
2. `ef340e623`: J8's head `origin/prep/j8-dcr-loan-gates` at **`0c829d8f8`** (on `0e0856ac1`, D2's dispatch-list picture fix included; J8's migrations 0358 and 0359), by a second merge commit. Conflicts: `copy-lint.config.json` (a scratch copy of `merge-copylint.py` reading the marker `>>>>>>> 0c829d8f8…`; J8's 415 keys plus AG1's four, 419, none twice); `docs/data/data-dictionary.md` and `erd.md` from J8, then `pnpm db:docs` and `machines:docs`; the journal and snapshots by the renumbering. `en.json` merged on its own, checked as above. `node tools/integration/renumber-migrations.mjs 0c829d8f8 9a978b28b`: **`0358_ag1_sizing_filter_reasons` → `0360_ag1_sizing_filter_reasons`, `0359_ag1_sizing_reversal` → `0361_ag1_sizing_reversal`**, journal times 1796218363184 and 1796218364184, after J8's last (0359, 1796218362184); both SQL files byte for byte `c4fb9f18e`'s 0353 and 0354 (`cmp`). `pnpm db:generate`: "No schema changes, nothing to migrate". No document of the slice cites either number (`05-database.md` names `app.agent_note_reversal()`'s migration as AU1's), so nothing to correct.
3. `4fe679531`: `origin/main` at **`42c7617c0`** (J8 #371 merged, after the journeys of desktop-light and the desktop-dark update run), by a third merge commit, at the lead's word. It changes only `docs/runs/phase4/j8-dcr-loan-gates.md` (J8's report `c2c174941`): `main` differs from `0c829d8f8` by that file alone, so no check below is affected; the desktop-dark verify and both phone runs ran on it.
- AG1's own change over the new base is the same as over VC1's: `git diff 42c7617c0 HEAD --numstat` outside the pictures, migrations, `docs/data` and run files equals `git diff 0f99737d0 c4fb9f18e --numstat` line for line.
- No checks file differs from J8's head or `main` (`git diff --name-only` names no `.github/`, `turbo.json`, vitest or Playwright config, `eslint.config.mjs`, `.gitleaksignore`, `pnpm-workspace.yaml`, `js-budget.json`, `lighthouserc.json` or `package.json`).

**Every redefinition, against the latest on the merged tree.**
- `app.agent_note_reversal()` (0361): the latest other definition is still AU1's 0321 (no migration of VC1, J10, HR3 or J8 names it). Diffed from the `create` to the file's end: 0361 is 0321's 87 lines, every one kept, plus the three lines of `when 'sales.quote.create'` (a quote of the company withdrawn); the signature, `security definer`, `search_path = ''`, the revoke and the grant to `app_user` are 0321's.
- `agent_runs_filter_reason_check` (0360): the latest other definition is still 0212 (no migration of VC1, J10, HR3 or J8 names `filter_reason`). 0360's list is 0212's 20 reasons in order plus AG1's six, `NOT VALID` as before.
- `app.platform_only_permissions()`: not touched by 0360 or 0361 (HR3's 0357 is now the latest).
- 0360 and 0361 redefine no other function, check or foreign key.
- Shared lists: `AGENT_MATRIX` (`packages/contracts/src/agent-principals.ts`) is `main`'s with AG1's two reads (`crm.lead.read`, `crm.account.read`) for `agent:sizing` only. The refusal sweep (`agent-refusals.test.ts`) is `main`'s file unchanged: VC1's `voice.command.propose`, `confirm` and `discard` and HR3's six `hr.incentive.*` inputs are kept.

**`integrate.sh` parts** (each `heavy.sh bash tools/integration/integrate.sh`, in the background, fresh Postgres 54340, `urls_not_on_54340=0`), all on `ef340e623`'s tree:
1. `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
2. `unit`: `=== INTEGRATION PARTIAL (unit)`. tokens 146, copy-lint 17, ui 107, voice 51, contracts 355, voice-agent 36, db 202, tally-connector 68 (1 skipped), field 68, domain 3,764, web 1,484 (1 skipped); all passed.
3. `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 2,897 of 2,897 (93 files); domain 2,301 of 2,301 (152 files); web 604 passed, 2 skipped (54 files). `db:verify`: "every migration is applied as it is on disk". No flake needed a rerun.
4. `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. Build with `.env` aside: rc=0. js-budget: "Every page is within its budget (112 pages)", `js-budget.json` unchanged. Gitleaks over the 58 commits after `main`: no leaks.

**Journeys and Linux baselines**: for each project, `fresh-db.sh shakti-pg-ag1-sizing-agent 54357`, `pnpm db:migrate && pnpm db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`; then a fresh database again and the same without updating. The build is `ef340e623`'s code (`heavy.sh pnpm build`, a Turbo cache hit of part 4's build). AG1's `sizing-agent.spec.ts` (4 tests) and VC1's `voice-command.spec.ts` (2 tests) passed in every run.

| Project | Update run | Pictures written | Verify run |
|---|---|---|---|
| desktop-light | 347 passed, 1 skipped | 3 changed | 347 passed, 1 skipped, nothing changed |
| desktop-dark | 330 passed, 18 skipped | 3 changed | first: 326 passed, 1 failed, 1 flaky (below); again on a fresh database: 330 passed, 18 skipped, nothing changed |
| phone | 330 passed, 18 skipped | 1 changed | 330 passed, 18 skipped, nothing changed |

Every changed picture opened beside the one before it, and compared with AG1's own of `c4fb9f18e` outside the masked menu:
- `agents.spec.ts/admin-agents` (light, dark): the merge took `main`'s; the new one is AG1's (with "What Sizing and Quote may do", 3,000 to 3,266 px tall). Against `c4fb9f18e`'s, only the menu's mask differs.
- `price-master.spec.ts/price-master-read-only` (light, dark, phone): AG1's seeded "Sizing journey prices · Shakti Supreme · version 1 · Live" as on `c4fb9f18e`, with J8's two seeded items "Journey DCR panel" (`JRN-GATE-PNL`) and "Journey gated pump" (`JRN-GATE-PMP`) now in the list (the phone's 512 px taller by their two cards).
- `sizing-agent.spec.ts/sizing-suggestion-builder` (light, dark): the menu's mask, and "Valid until 18-12-2026" becomes "19-12-2026" (193 and 86 pixels outside the menu).
- Phone: only `price-master-read-only` changed (the menu is closed there).

**The desktop-dark verify's one failure:** `subsidy.spec.ts/subsidy-return-dialog` (J4's journey, a serial group: its Project Manager step then failed on retry because the first try had already sent the approval). 14,567 pixels differed. The dialog's own text and controls were the same; only the masks of the page behind the dialog fell in other places, as J10's prep recorded for the same picture. The update run had matched the committed picture; the actual matched neither of the picture's two committed versions. A second full verify on a fresh database passed with nothing changed. **For the lead:** where the masks fall behind this dialog changes between runs. AG1 does not change this journey or page, and a prep lane changes no journey.

**The "Valid until" date, masked (the lead's word):** `2a51e2c1f` masks it in `sizing-agent.spec.ts` (`page.getByText(/^Valid until \d{2}-\d{2}-\d{4}$/)`). Only `sizing-suggestion-builder` was remade on each project (fresh database, `--update-snapshots=all --grep "one changed in the builder is approved"`), then verified on a fresh database without updating: 20 passed on each project, nothing changed. Each picture differs from the one before only where the date is now masked (2,744 pixels).

**Commits:** `9a978b28b`, `ef340e623` and `4fe679531` (the merges); `1a25fc600`, `7012a3228` and `bec3492e9` (desktop-light, desktop-dark and phone pictures, before their verify runs); this report. All pushed to `prep/ag1-sizing-agent` only.

**Merged commits and tree:** `origin/main` `0e0856ac1`, J8's `0c829d8f8` and `main` `42c7617c0` (J8 #371). The tree at `bec3492e9` (code and baselines) is `8d3e89d888200cceecd15683fb101c1d1d26a945`. This report changes only this file, and the branch's final tree is the one at the tip of `prep/ag1-sizing-agent`.

## Review

### 02-12-2026, slice reviewer (cloud VM worktree `ag1-sizing-agent`, Postgres 54332), reviewed `24be52921`

**Verdict:** no critical or high finding; the merge is not blocked. Finding 1's fix is one line and should go in before the merge; findings 2 and 3 are medium follow-ups (or fixes now, at the lead's choice); 4 and 5 are low.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/domain/src/commands/sales/withdraw-quote.ts:55`, `packages/db/migrations/0337_ag1_sizing_reversal.sql` (the `sales.quote.create` case) | Every person's withdraw of a quote the agent made under Automatic counts as an undo, including a withdraw of a quote the person **sent**. The quote machine lets `withdraw` run from `draft` and from `sent`. The SQL case only checks `q.state = 'withdrawn'`, and the command calls `recordReversal()` with no regard to the state before. | Under Automatic the agent makes a draft. The lead's owner reads it and sends it to the customer, which approves the agent's work. Four days later the customer buys elsewhere and the owner withdraws the sent quote. `app.agent_note_reversal()` marks the action reversed and demotes `sales.quote.create` to Needs approval with `demotion_cause = 'reversed'`. A sales loss is recorded against the agent as a bad action. | Count only a withdraw of a draft: `if (row.state === 'draft') await recordReversal(…)` (`row` is the row as it was locked, before the transition). Add a test: a sent agent-made quote, once withdrawn, demotes nothing. | Confirmed: I read the code path end to end (machine `from: ['draft', 'sent']`, the command, the SQL case). |
| 2 | Medium | `packages/domain/src/ai/sizing/read-facts.ts:115-127` (the live-quote gate), `run-sizing.ts:133`, `quote-facts.ts:449` | Under Automatic, "the lead has no live quote" is checked only before the model call (the gate, and again in `readSizingFacts`). Nothing checks it when AU1's `execute()` runs `sales.quote.create` as the agent. The `sizingId` guard catches only a new sizing, not a new quote. | The converting screen's flow is S (sizing) then Q (quote) within seconds. The event reaches the agent and the gate passes. During the model call (up to `totalTimeoutMs`, 40 s) the person makes their own draft. The agent then makes a second draft on the same lead. The person withdraws the duplicate, and finding 1's path demotes the agent for a race it did not cause. | Re-check the live quote at execution time. One way: `buildQuote()` refuses an agent principal's input that carries `sizingId` while the lead has a draft, sent or accepted quote, with a `conflict` and a new catalogue reason. AU1's `execute()` then files the action for a person with that reason. Also add a domain test (an Automatic run whose model call is answered after a person's quote). Re-reading the gate in the filter's last step would narrow the window but not close it. | Plausible (not reproduced; the window is the model call). |
| 3 | Medium | `docs/07-security.md` §10, `docs/05-database.md:373`, `docs/07-security.md:379` | The module documents do not match the code. (a) SECURITY §10 has a section for each live agent (Triage, Co-pilot, Concierge) covering what its prompt holds, the untrusted part, the filter and its reasons, and its reads. There is none for the Sizing & Quote agent; only the §3.3 row changed. (b) DATABASE's row for `app.agent_note_reversal()` still lists the undo cases as "its task cancelled, its duplicate card dismissed, its lead with another owner, or a fact it set changed", without "its quote withdrawn" (0337). (c) SECURITY's `agents.inbox.edit` line says an edit "takes a time only with its offset". It does not name the new `quote_lines` and `choice` kinds, or that a change may now be 4,000 characters (was 600). | A reviewer or auditor who reads SECURITY to learn what the agent may send to a model, or what it may undo, finds nothing, or finds a wrong list (AGENTS §10, "Documents and contracts match the code"). | Add "#### The Sizing & Quote agent" under SECURITY §10. It should cover the trigger and gate, the reads as itself, a prompt with no price, cost, rate, count or customer detail, catalogue names untrusted, the filter's order and its six new reasons, and Automatic only through AU1 with the withdraw undo. Add "its quote withdrawn" to DATABASE line 373. Add the two field kinds and the 4,000-character limit to SECURITY line 379. | Confirmed (read). |
| 4 | Low | `packages/domain/tests/commands/sizing-agent.test.ts:537` | "reads no cost or supplier rate" expects 0 rows of `item_costs`, `job_cost_entries` and `vendor_quotes` as the agent in company 3, but writes none itself. After this review's full security run, company 3 held 0 `job_cost_entries` and 0 `vendor_quotes` rows. It held 7 `item_costs` rows, made by other files, whose order is not fixed. The test passes even if the agent held `finance.cost.read`. | A later grant of a cost permission to `agent:sizing` keeps this test green; only the exact-grants test above it would catch it. | In `beforeAll`, insert one row of each table in company 3 as the migrator. Assert that the migrator sees at least one row of each, and that the agent sees none. | Confirmed (row counts read on the slot's database after the run). |
| 5 | Low | `apps/web/src/components/quotes/quote-builder.tsx:195`, `:386` | In the suggestion mode (Needs approval), a suggestion that was sized again since shows "cannot be approved", but the only action offered is still Approve these lines. That action is then refused with `quote_sizing_changed`. | The person sees a button that can only fail. To quote the lead they must go back to the Inbox, reject the card, and open the builder from the lead. | When `suggestion.sizedAgain`, leave out Approve these lines. Offer the way back to the Inbox to reject the card, and the plain builder of the lead. | Confirmed (read). |

**Checked and sound.**
- **Security suite** on the slot's Postgres, through `heavy.sh` (it migrated and seeded the empty database first): db 2,632 of 2,632; domain 2,061 of 2,061, including `sizing-agent.test.ts` (17), `agent-refusals.test.ts` (73) and `reader-parity.test.ts`; web 595 passed, 2 skipped. **Unit tests:** the sizing folder and `action-types.test.ts`, 70 of 70.
- **The agent proposes only after a person's sizing.** `readSizingGate()` runs as `agent:sizing` and requires all of these:
  - the lead is open and not archived, in a sized segment;
  - the event's sizing is `latestSizing()` of the segment's kind, from today's engine and in bounds;
  - a pump sizing has a chosen pump whose duty point is in bounds;
  - the lead has no draft, sent or accepted quote.

  The gate runs before the settings, so nothing is recorded when it fails. The gate is read again inside the step. The event id keys the step, and the answer is kept under the event id and the prompt's hash. The agent holds no `crm.sizing.record` (`people_only`, tested), and nothing in `ai/sizing` writes a sizing.
- **No price or cost in the run, trace, action, audit row or prompt.**
  - `readSizingFacts()` keeps only the ids and names of the builder's choices, and availability as status and date.
  - The question holds figures and the catalogue's codes only. Specifications are category-strict schemas (`catalogue/specs.ts`), so no price key can enter them.
  - Catalogue names and typed specifications go in `untrusted`, and the provider wrapper masks and labels them.
  - The proposal is `CreateQuoteInput` with no price.
  - The test's `writtenBy()` reads the run, the action, every audit row of the request and the trace's prompt and answer, and finds none of the list's figures.
  - The card's figures come from `previewQuote()` under the viewer (`loadQuoteSuggestion`, agents refused, `inboxScope`), and are never stored.
- **The filter's order:**
  1. the text: amount, then words of cost, then instruction (well-formed quantities excepted);
  2. the strict shape;
  3. the labels (`choice_not_offered`);
  4. the quantities (duplicates, `QUOTE_MAX_QTY`, whole pieces, the sized counts, each sized part once, pipe metres against `pipeLengthM`, no pipe on a rooftop);
  5. the sizing (one pump and the sizing's own, the module count, Wp and kWp, `quoteSizingFacts()`);
  6. the preview as the agent, which is the only check that sees prices, and only as an accept or refuse.

  Code fixes the sized parts. The recorded eval set (9) and injection set (13) pass, and every injection case fails safely.
- **Automatic** only through AU1:
  - `commanded(createQuote)` with a `REVERSALS` entry, so `automaticAvailable()` holds, and promotion still needs AU1's figures and sign-off.
  - `execute()` runs in a savepoint as the agent, and `quote_sizing_changed` (a `conflict`) is filed for a person with its reason.
  - The agent holds no `sales.quote.send` (the refusal sweep and the test).
  - 0337 is AU1's 0321 function, line for line, plus the one case. It is a definer with `search_path = ''`, a person-only check and the company check, and its grants are revoked as before.
- **Grants:** `AGENT_MATRIX['agent:sizing']` is exactly `pricing.read`, `inventory.stock.read`, `sales.quote.create`, `crm.lead.read` and `crm.account.read`, all at company scope. It has no `finance.cost.read`, no `procurement.rate.read`, no `documents.sensitive.read` and no send. The test pins the list. The reads stay inside the company in both directions (tested).
- **`sizingId`:** the guard sits in `buildQuote()` before the tier and pricing checks, so the preview, the create and the person's approval all refuse an old sizing. The edit keeps `sizingId` (it is not editable). The guard is tested for an approval and for Automatic.
- **The Inbox edit:** `quote_lines` is parsed with the strict `QuoteLineInput`, at most 40 lines, so it carries no price. A `choice` is held to its options. `wasEdited` compares the lines as a multiset. The command validates the edited input again. The 4,000-character limit fits 40 lines, and other fields stay held by their commands' own limits.
- **The web layer:**
  - `quoteSuggestion` goes through `executeQuery()` with a name, and the approval goes through the existing `editSuggestion` action.
  - The panel is a client component that imports only types from `@shakti/contracts`.
  - `/quotes/new?suggestion=` refuses a suggestion of another lead or outside the caller's inbox.
  - Every string is in `en.json`, and the two button keys are in copy-lint's list.
  - The migration's widened check is added `NOT VALID`.
  - `docs/data` is regenerated, and the design's Built (AG1) record matches the code.

**Not checked in this session.**
- **The journeys:** `sizing-agent.spec.ts` was not run, because this session cannot sign in. I read the spec and its seed. They cover the four cases, with axe on the card, the builder and the quote page, and the two pictures. The journey for the changed card does not assert "counted as edited" on screen; the domain test covers it.
- **Layout:** the Linux baselines are not committed (`4e3582e65` removed the host's pictures), so check 7 waits for the lead's baselines.
- **Not re-run:** `pnpm build`, `js-budget` and the `EXPLAIN` script. I read the builder's reported figures and the script.
- **For integration:**
  - The seed adds 12 sized rooftop leads owned by `converter` in company 1. Run the whole journey set once, to see that no other company-1 or Lead Converter picture or count moved.
  - `main` has moved (J6 #356, J4 #357). Take it in, renumber 0336 and 0337 after 0340, and run the refusal sweep again with `main`'s new inputs.
