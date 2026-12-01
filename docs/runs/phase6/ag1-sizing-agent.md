# AG1 Sizing & Quote agent (Phase 6, wave 2)

| | |
|---|---|
| Branch | `feat/ag1-sizing-agent` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent principal that may create quotes on its own once promoted, new read grants for it, and a filter that keeps every price and cost out of a model |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:20 UTC |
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

## Review
