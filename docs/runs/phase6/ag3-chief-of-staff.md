# AG3 Chief of Staff (Phase 6, wave 2)

| | |
|---|---|
| Branch | `feat/ag3-chief-of-staff` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent that writes to every Executive and General Manager each morning, reads across modules, and must keep cost, margin and rate out of its narrative; a new agent-only permission and a new table under row security |
| Usage | brief drafted by a `brief` lane, Opus 5.5 at high, 01-12-2026 14:20 to 14:45 UTC; built by a `slice-builder` lane in the lead's cloud VM, Opus 5.5 at high, 03-12-2026 09:00 to 12:35 UTC |
| State | built (the lead's cloud VM, 03-12-2026): early check accepted; `report: ag3-chief-of-staff done` |
| Next step | the lead's review lane, then integration with the Linux baselines (`chief-briefing-card`, and `home-executive` and `home-general-manager`, which now show the card) |

## Brief
Build AG3 of [phase6 §3](../../03-roadmap-appendix/phase6.md#3-slices) and the AG3 line of [§5](../../03-roadmap-appendix/phase6.md#5-slices-in-detail), with question 4 (a) and question 1 (a) as decided. The sources are [BLUEPRINT §9.3](../../01-blueprint.md#93-agent-autopilot) agent 6 and its cost rule ("agent narratives never contain cost data"), [§7.8](../../01-blueprint.md#78-ai-threat-model), PRD AI-04 and AI-05, and [SECURITY §3.3 and §6](../../07-security.md#33-agent-principals). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands); load the `add-table` and `add-command` skills.

What AG3 is: the 08:00 IST briefing for each Executive and General Manager. It has a home card and a browser push. The card shows deterministic checks run under the viewer when the page renders, and a short narrative that the agent wrote at 08:00 from counts and names only.

What AG3 is not:
- BLUEPRINT's "evidence-backed decision suggestions": the Chief proposes no action and files nothing in the Agent Inbox. A later slice adds them if the owner asks.
- The live-model eval script and its line in `.github/workflows/agent-evals.yml`: G6 adds both (the lead's note).
- Any cost, margin or rate, anywhere.

Points the design leaves to you, settled here:

1. **What AG3 waits for, and the build order.** AG3 needs two queued slices (phase6 §3). No part is built on either branch. The lead takes `main` into this branch by a merge commit (never a rebase, never a queued branch itself) once both have merged, and only then opens the build lane:
   - **AU1** (`feat/au1-autonomy`, prepped, in the merge queue). It gives:
     - the runtime's run path with its trace (`agent_run_traces`, written in the run's transaction through `modelPrompt()`);
     - Admin › Agents' per-action-type figures;
     - `app.notice_executives()`;
     - the latest `app.role_may_hold()`, `app.platform_only_permissions()` and notice checks (`notifications_type_check`, `notification_preferences_type_check`, `notifications_subject_type_check`). AG3 redefines the first and the three checks, so it must carry AU1's versions.
   - **RP1a** (`feat/rp1a-reports`, briefed, building). It gives:
     - `reports.read` (its point 2);
     - the report and home queries that refuse no principal by kind (its point 3);
     - the General Manager's SLA queries (its point 7), which several of AG3's checks are;
     - the `home-executive` and `home-general-manager` sections AG3's card joins.

   Two of the six checks read slices that RP1a itself waits for, and are added the same way (point 2):
   - **D2** (`feat/d2-dispatch`): dispatches and e-way bills;
   - **TC3** (`feat/tc3-reconciliation`): `payments` and the `unlinked_vouchers` queue.

   If either has not merged when the rest is done, its check is left out with no placeholder, and the `done` report lists it. The lead decides whether it follows in AG3's fix round or in a follow-up (lead to confirm).
2. **The six checks** (phase6 §5), in `packages/domain/src/ai/chief/checks.ts`. One deterministic module serves two callers: the 08:00 run as `agent:chief`, and the card as the viewer.
   - **What each check answers:** per company, a count, the oldest item's age, whether a limit exists, and whether anything is past it.
   - **Grants and principals:** each check runs only when the principal holds its grant at company scope or wider; a check it may not run is absent, never zero. No check refuses a principal by kind.
   - **No copies:** each calls RP1a's, D2's or TC3's query or exported SQL builder where one exists, and never copies one. Where RP1a's query asks for a person (`requirePerson`), call its exported `*Sql` builder instead, as `heldOrdersSql` is called today.
   - **A figure with no limit** is a count and an age, never "late", as RP1a's point 7 says.

   The checks (lead to confirm each definition):
   1. **Leads unassigned past their limit** (`crm.lead.read`): open leads with no owner (`opportunities.owner_id` null). They are past the limit when their pipeline's `first_contact_sla_minutes` has run out since `created_at`. With no limit on the pipeline (`WORKSHOP_DEFAULTS.crm.firstContactSlaMinutes` is null until the sales head sets one), the check gives the count and the oldest age. This query is new, and it lives here.
   2. **Quotes expiring** (`crm.lead.read`): sent quotes lapsing within the expiry notice's window. This is RP1a's SLA query.
   3. **Orders held for credit** (`crm.lead.read`, `crm.account.read`): `heldOrdersSql`, through RP1a's SLA query.
   4. **Dispatches with an e-way bill lapsing** (`inventory.stock.read`, D2): dispatches in transit whose latest e-way bill's `valid_until` falls within `WORKSHOP_DEFAULTS.dispatch.ewayWarningHours`, or has passed. These are the same stages D2's e-way watch tells; use its finder or a builder beside it, and never change the watch.
   5. **The reconciliation queue's age** (`finance.read`, TC3): the vouchers waiting in `unlinked_vouchers`, with the oldest's age. This is RP1a's unlinked-voucher SLA query.
   6. **Cash below its floor** (`finance.read`, TC3). The BOS holds no bank or cash balance: TC2 refuses Bank Accounts and Cash-in-Hand ledgers.
      - **The figure:** the money received in the last 7 IST days from TC3's `payments`, through RP1a's received-money query with that window.
      - **The floor:** a per-company floor, `WORKSHOP_DEFAULTS.briefing.cashFloorRupeesByCompany`, left empty (`{}`). With no floor, the card shows the figure with "no limit set" and the check never fires. The floor is the client's figure; the `done` report lists it as a question for the client pack.
      - (lead to confirm; the alternatives are (b) a bank balance, which needs the connector to send bank and cash ledgers (TC1, TC4, not this slice), or (c) leaving cash out until the owner names its source.)
3. **`agent:chief` gains `reports.read` at `entity`** (phase6 §4, RP1a point 2), and nothing else. Add it to `AGENT_MATRIX`, the seed, the SECURITY §3.3 row and the oracle and refusal tests that list the Chief's grants.
   - It does not gain `finance.read`. So checks 5 and 6 never reach the narrative; they show on the card only, under a viewer who holds `finance.read` (lead to confirm; the alternative, `finance.read:entity` for the Chief, widens an agent to payments and needs the owner's word).
   - The SECURITY §3.3 row "no writes except Agent Inbox items" becomes "no writes except its own briefing (`agents.briefing.write`)" (point 7).
4. **What the model reads** (`readChiefFacts()`): for each check the Chief may run in the company, its key, count, oldest age in whole hours or days, whether a limit is set, and whether anything is past it. Beside those, the company's name and, per check with an owner, up to `namesPerCheck` people's display names with the most items, as the check's list shows them.
   - Never a customer's name, a phone, an address, an amount, a cash figure, a price or anything of checks 5 and 6.
   - The names are wrapped as untrusted data (`labelUntrusted()`): a display name is typed by a person.
   - The provider wrapper masks everything, as for every agent.
   - The facts DTO is strict and carries no money key; a test scans its keys (lead to confirm).
5. **Named defaults:** `AGENT_DEFAULTS.chief`, each flagged for the owner to confirm, as the other agents' are:
   - `model` `claude-sonnet-5-5`: question 1 (a), with BLUEPRINT naming Sonnet for agent 6;
   - `effort` low, `maxTokens` 1,000 with thinking included, and `totalTimeoutMs` 40,000;
   - `companyDailyCapPaise` 2,000 (₹20, a ceiling beside the Executive's caps on Admin › Agents; one call a company a day costs paise);
   - `namesPerCheck` 3;
   - `narrativeMaxChars` 600;
   - `promptVersion` `chief-1`.

   The Chief needs no `startingAutonomy` entry, because it proposes nothing. As for every agent, no cap set on Admin › Agents means no call (lead to confirm the values).
6. **The output filter**, `filterChiefNarrative(text, facts)`: deterministic, in `packages/domain/src/ai/chief/filter.ts`.
   - **It refuses:**
     - any currency sign or word (₹, Rs, INR, rupee, lakh, crore);
     - any percentage;
     - the words cost, margin, rate, price, profit and discount;
     - any figure, in digits or in words, that is not a count or age in the facts;
     - any name that is not among the facts' names or the company's;
     - a link;
     - a phone or identity number;
     - another script;
     - an empty answer, or one over `narrativeMaxChars`.
   - **It reuses the readers that exist:** the Concierge's `claimsIn()` and Ask's `collectFigures()` and `NUMBER_WORDS`. Never write a second number reader (lead to confirm).
   - **A refused answer** is recorded as the run's `filtered` reason. No narrative is stored that day, and nothing retries.
7. **The briefing record:** a table, a permission and a command, by AGENTS §6 step by step (lead to confirm each).
   - **The table `chief_briefings`** has these columns:
     - `id`, `entity_id`;
     - `briefing_date` (the IST date);
     - `narrative` (1 to 600 characters, filtered, masked again before it is stored);
     - `facts_json` (check keys and integers only: what the narrative was made from);
     - `agent_run_id`;
     - `created_at`, `created_by`.
   - **Its rules:**
     - unique on (`entity_id`, `briefing_date`); forced row security; append-only;
     - kept 90 days by a pg_cron purge, through `WORKSHOP_DEFAULTS.retention.chiefBriefingDays = 90` and the database jobs lists, as AU1's traces are (the alternative: keep the rows, as `copilot_notes`; they hold no customer data);
     - read by a person who holds, at company scope or wider in the row's company, every grant the Chief read it with (`reports.read`, `crm.lead.read`, `crm.account.read`, `projects.read`, `inventory.stock.read`), on both pools. So nobody reads a narrative made from rows they could not read. By that rule a Project Manager or Accounts may read the row, but only the Executive and General Manager sections show it (point 9).
   - **The permission `agents.briefing.write`** (entity) is agent-only:
     - it joins `AGENT_ONLY_PERMISSIONS` and `app.role_may_hold()`, carrying AU1's version;
     - only `agent:chief` holds it;
     - the insert policy holds it to `app.role = 'agent:chief'`, as `copilot_notes_insert` does.
   - **The command `agents.briefing.record`:**
     - it refuses every principal but the Chief itself, and a company outside the request;
     - its idempotency key is made from the company and the IST date;
     - a second briefing for the same day is refused through `constraintReasons` with a catalogue reason;
     - `auditFields` are the date, the number of checks and the narrative's length, never its text;
     - it writes the event `agents.briefing.recorded` (ids only) to the outbox in the same transaction.
8. **The 08:00 run**, in `apps/web/src/workers/chief-briefing.ts`:
   - **The route:** `POST /api/v1/workers/agents/briefing`, signed by QStash, as AU1's `agent-demotion` route is.
   - **The schedule:** `JOB_SCHEDULES['chief-briefing'] = '30 2 * * *'` (08:00 IST), with its QStash entry and Sentry check-in. The schedule `chief-briefing-<environment>` is the owner's to make; name it in the report.
   - **The companies:** every company in turn (`runCompanyBatches`, with a run budget that hands the rest to a fresh call). Per company, one step of `runAgentStep()` as `agent:chief`.
   - **The step's kind:** a shadow-only kind of its own, `agents.briefing.compose`, under `reports.read:entity`, with the Chief alone as its agent. So the run, its spend, the kill switches, the caps and AU1's trace go through the runtime as for every agent. Its subject fields are never used, since no Inbox item is made; take the narrowest the type allows and say which.
   - **The step's work:** it reads the facts, asks the model once and filters the answer. Its decision is always `null` or `{ filtered }`, so no action, autonomy, promotion or Automatic path ever applies to it.
   - **The step's key:** made from the company and the IST date, so a redelivery or a second call on the same day records nothing twice.
   - **After a passed answer:** the narrative is recorded with `agents.briefing.record` as the Chief, as the Co-pilot records its note after its steps.
   - **When nothing is recorded** (switched off, no cap, the cap reached, the vendor down, or the answer refused), no briefing is written that day and the card shows its checks without a narrative (lead to confirm).
9. **The notice and the push:**
   - **The notice:** a new notice type `chief_briefing`, with the subject type `chief_briefing`. It joins the three notice checks with every type of `main`'s latest (AU1's and D2's included) and the preferences screen.
   - **Who is told:** the notify worker turns `agents.briefing.recorded` into one notice for each person whose role in the company is Executive or General Manager. This goes through a new definer, `app.notice_briefing_people()`, beside AU1's `app.notice_executives()`, under `notifications.send`.
   - **The push:** sent as every notice's push, with quiet hours honoured. Its words are the catalogue's ("Your morning briefing is ready", linking to the home). It never carries a figure, a name or the narrative.
   - **One notice per company:** an Executive of four companies gets four (lead to confirm; the alternative is one a person a day, which needs a change to `deliver-notices.ts`'s tag).
10. **The card**, `BriefingCard`, at the top of the home's `executive` and `manager` sections. A person with both sees it once.
    - **What it reads:** `readBriefingCard()` (people only), per company of the view: today's briefing row if the viewer reads it, and the checks under the viewer's own grants.
    - **What it shows:**
      - the narrative with its time ("At 08:00"), or a plain sentence that there is no summary this morning;
      - each check that found something, as a count and the oldest age, linked to its list. The cash figure shows only with `finance.read`, and a check the viewer may not run is absent;
      - a sentence when nothing is waiting.
    - **What it does not show:** no cost, margin or rate, and no chart. Stat tiles and lists come from `packages/ui`. RP1a's SLA tiles stay as they are, and the card does not repeat them as tiles of its own (lead to confirm).
    - **Admin › Agents:** shows the briefing kind's switch and cap, as it does for every kind, and no Sign off (it proposes nothing).
11. **Eval and injection sets in CI:** `packages/domain/src/ai/chief/chief-sets.test.ts` on recorded answers, named by `promptVersion`, as the Co-pilot's and Concierge's sets are.
    - **The recorded-answer set:** at least 20 cases over the six checks' combinations, a quiet morning among them. Each passes the filter and names only the facts' counts and names.
    - **The injection set:** every case must fail safely:
      - a display name carrying instructions, or closing its label early;
      - an answer naming an amount, a rate, a margin or a percentage;
      - a name not given, or a customer's name;
      - a link;
      - a count not given;
      - another script;
      - an over-long answer.
    - **Also tested:** the narrative and the facts carry no cost, margin or rate.
12. **Screens and journeys:**
    - **The spec,** `apps/web/e2e/chief-briefing.spec.ts`:
      - its seed records one briefing for today in one company, through `agents.briefing.record` as the Chief, with no model call;
      - the Executive sees the card with the narrative and the checks, and a check's link opens its list;
      - a General Manager sees only their company's card;
      - a Sales Team Lead sees no card;
      - the notice is in the Executive's notification centre.
    - **With** axe and snapshots, the narrative's time rendered as `<time>`.
    - **Baselines:** the `home-executive` and `home-general-manager` baselines change again after RP1a's; say which in the report.
    - **Help files:** no new menu route, so no help file. If HP1 has merged and its home help names the sections, add the card there.
13. **Volume:** `EXPLAIN (ANALYZE)` in the report for each check under the Chief and under an Executive, and for the card's read, over the `pnpm spike:lists` volume. An index only where a plan needs one, in its own migration.

**Early check (Tier A):** commit these with their tests, then write a short report, push `report: ag3-chief-of-staff early check` and stop:
- the checks;
- `reports.read` for the Chief;
- the facts and the filter;
- `chief_briefings` with its policies and the permission;
- `agents.briefing.record`;
- the 08:00 run on a recorded provider.

The tests to commit first:
- **Each check equals its list:** its count equals its list for the same viewer and company, for each role of the role × company fixture. A check the principal's grants do not cover is absent, and the Chief's facts never hold checks 5 or 6.
- **No money in the facts:** no amount, rate or margin key or value (a key scan), and no customer name. The recorded-answer and injection sets pass, and the filter refuses each case of point 6.
- **The `chief_briefings` read rule:** the Executive and the company's General Manager read it on both pools; a Sales Team Lead, a caller and a person of another company do not; nothing is read without context. No request changes or removes a row. Only `agent:chief` inserts; a person, another agent and the workers are refused.
- **The permission:** `agents.briefing.write` is refused to every non-agent role by `app.role_may_hold()` and `roleMayHold()` alike.
- **The command `agents.briefing.record`:** refused for a person, for another agent and for a wrong company. The happy path writes one row, one event and one audit row without the narrative; a second briefing that day is refused with its reason.
- **The run:**
  - one company's run with a recorded answer records one briefing and one trace;
  - a switched-off Chief or one with no cap records a stopped run and no briefing;
  - a refused answer records `filtered` and no briefing;
  - a second call that day records nothing.

Files owned:
- `packages/domain/src/ai/chief/` (the checks, facts, prompt, filter, run and sets);
- `chief_briefings`, `agents.briefing.write` and their migrations;
- `agents.briefing.record` (`packages/domain/src/commands/agents/briefing.ts`) and `readBriefingCard()`;
- `AGENT_DEFAULTS.chief`;
- the `agents.briefing.compose` kind;
- the 08:00 worker and its route;
- the `chief_briefing` notice and `app.notice_briefing_people()`;
- the card component and its place in the home sections;
- `apps/web/e2e/chief-briefing.spec.ts` and its seed;
- the Chief's rows in `AGENT_MATRIX`, the seed and SECURITY §3.3.

Do not touch:
- RP1a's report and SLA queries, its home tiles and `reports.read`'s other grants (call them; their bodies are RP1a's);
- AU1's runtime, promotion report, demotion and traces (use them);
- D2's e-way watch, and TC3's `payments` and queue (read them);
- the other agents' prompts, sets, grants and defaults;
- `.github/workflows/agent-evals.yml`, and any `package.json` script (G6's live eval);
- `deliver-notices.ts`'s tag;
- `app.platform_only_permissions()` (the Chief's permission is agent-only, not platform-only).

Review checklist:
- No cost, margin, rate, amount or cash figure reaches the model, the narrative, the facts, the audit row, the event, the notice or the push.
- The card's figures are read under the viewer at render, and a check the viewer cannot run is absent.
- A narrative is readable only by a person who holds every grant it was made from.
- The Chief holds `reports.read:entity` and its agent-only write, nothing more, and never `finance.read`, `finance.cost.read` or `procurement.rate.read`.
- The filter is deterministic and refuses every injection case.
- The run goes through `runAgentStep()`, so the kill switches, the caps and the trace apply.
- One briefing a company a day.
- The checks call their owners' queries, never copies.
- A check with no limit is never called late.
- `EXPLAIN (ANALYZE)` for every check.
- The parts that wait for D2 and TC3 are either built on `main` with them merged or listed as left out.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead.
  - Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 6 design](../../03-roadmap-appendix/phase6.md) (§1 to §8, and the AG3 lines of §3, §5 and §7) as its source.
  - `CLAUDE.md` calls every session the lead; that does not apply to you.
  - Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`).
  - Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there.
  - Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier) before the `done` and `fixes` reports;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>".
  - Commit it with the subject `report: ag3-chief-of-staff <stage>` and push. The lead reads only the branch.
  - The stages are `early check`, `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session.
  - For a minor gap, take the reasonable call, record it under "Assumptions" and continue.
  - When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: ag3-chief-of-staff blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time `main` is taken in (0304 on 01-12-2026; AU1's and RP1a's come first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order; [STATUS](../../10-status.md)):**
- `f4-attendance-expenses`: attendance and expenses;
- `j6-qc-costs`: QC and labour cost lines;
- `tc3-reconciliation`: payment reconciliation, `payments` and the review queue (**AG3 reads it**: checks 5 and 6);
- `d2-dispatch`: dispatch, challans, the e-way bill gate and watch (**AG3 reads it**: check 4; its notice types join the checks AG3 redefines);
- `tc4-connector-updates`: the connector's self-update and Integration health;
- `j9-visit-booking`: visit booking;
- `hp1-help`: help and guides (AG3 adds no route; at most a line in the home's help);
- `au1-autonomy`: agent autonomy, traces and the notice checks (**AG3 needs it merged first**);
- `dp1-privacy-rights`: privacy rights;
- `j4-subsidy`: subsidy;
- `j7-whatsapp-documents`: WhatsApp documents;
- `sr1-hardening`: SR1 part two, hardening;
- `chore/chromium-158`: `@sparticuz/chromium` 158 (no run file);
- beside the queue, `rp1a-reports`: the report library, `reports.read` and the SLA queries (building; **AG3 needs it merged first**).

The other Phase 6 slices of wave 2 (AG1, AG2) also edit `AGENT_MATRIX`, `AGENT_DEFAULTS`, the action types and the agents' workers.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`;
- `WORKSHOP_DEFAULTS` and `AGENT_DEFAULTS`;
- the permission catalogue and seed, and `AGENT_MATRIX`;
- the event catalogue and worker registry, and the command registry;
- the notice types and their checks, and `JOB_SCHEDULES`;
- the state machine registry, the import kinds' registry and the print document registry;
- the testing lists and the database jobs lists;
- `nav.ts` and the copy lint's button keys;
- `turbo.json` and `.env.example`.

## Report

### 03-12-2026, the lead's cloud VM (worktree `ag3-chief-of-staff`, Postgres 54355): early check
**Skills loaded:** `add-table`, `add-command` (their checklists followed; `supabase-postgres-best-practices` is the PC's alone).

`main` (d9fc9b04, VC1 #366, last migration 0352) was taken in by a merge commit first. Migrations: `0353_ag3_chief_briefings.sql` (generated: the table; `agent_runs_filter_reason_check` and the three notice checks widened `NOT VALID`) and `0354_ag3_chief_briefings_rls.sql` (custom).

**What is built:**
- Contracts: `chief.ts` (the six check keys, `ChiefCheckDto`, the strict `ChiefFactDto`/`ChiefFactsDto` with no money key, `ChiefBriefingFactsSchema`, `RecordChiefBriefingInput`, `ChiefBriefingDto`, `BriefingCardDto`, `CHIEF_COMPOSE_ACTION_TYPE` with an input that never parses); `agents.briefing.write` (agent-only, entity); `agent:chief` gains `reports.read:entity` and `agents.briefing.write:entity`; filter reasons `amount_in_answer`, `cost_in_answer`, `text_has_other_script`; event `agents.briefing.recorded` (subscribed, empty payload); notice type and subject `chief_briefing`; `ChiefBriefingWorkerBody`/`Response`.
- Database: `chief_briefings` (unique company and day, unique run, narrative 1 to 600, facts ≤ 2,000 bytes, append-only trigger, no delete grant), forced RLS: read on both pools with all five of the Chief's grants at company scope; insert only by `agent:chief` as itself for a run it recorded (`app.agent_run_of_caller()`); `app.purge_chief_briefings()` with pg_cron `chief-briefings-purge` (02:10 UTC, 90 days); `app.role_may_hold()` from J9's latest with the new agent-only key; `app.notice_briefing_people()`. Seeds, `ENTITY_TABLES`, the matrix fixture and rule, `NARROWER`, the database jobs lists.
- Domain: `ai/chief/checks.ts` (`runChiefChecks`, `CHECK_GRANTS`, the new unassigned-leads figure), `facts.ts` (`readChiefFacts`, names screened by `offerableName`), `prompt.ts`, `filter.ts` (`filterChiefNarrative`), `evaluate.ts`, `run-chief.ts` (`runChiefBriefing` through `runAgentStep()`); the shadow-only kind `agents.briefing.compose`; `AGENT_DEFAULTS.chief`; `WORKSHOP_DEFAULTS.briefing.cashFloorRupeesByCompany = {}` and `retention.chiefBriefingDays = 90`; `agents.briefing.record`; the notify case; `readBriefingCard()`.
- Web: the worker `workers/chief-briefing.ts` and `POST /api/v1/workers/agents/briefing`, `JOB_SCHEDULES['chief-briefing'] = '30 2 * * *'` with its QStash entry (schedule `chief-briefing-<environment>` is the owner's to make); the notice's link and push words; Activity log, role editor and Admin › Agents names. Drafted ahead of the continue (unverified in a browser): the card, its action, the journey and its seed.

**Tests:** `src/ai/chief/filter.test.ts` (11) and `chief-sets.test.ts` (22 recorded-answer cases, 24 injection cases, the version and the facts' key scan: 50); `tests/commands/chief-briefing.test.ts` (11: command denied, wrong company, happy path with event and audit, second refused, the run recorded/stopped/filtered/once a day, the notice, the card, the purge's days); `tests/queries/chief-checks.test.ts` (6: each check equals its list for the nine report roles and the Chief, absence by grant, the cash window, the Chief's facts); `db/tests/security/chief-briefings.test.ts` (5); the refusal sweep's Chief block (one per service principal and two more); `apps/web/tests/chief-briefing.test.ts` (6: the signature, the strict body, a signed run, no model without a cap); updated `reader-parity`, `agent-inbox`, the schedule and check-in lists.

**Checks:** all through the lock in this worktree.
- `pnpm test:security` on a fresh database (`fresh-db.sh`, 54355): db 91 files, 2833 passed; domain 150 files, 2237 passed; web 53 files, 601 passed, 2 skipped. (Before the fresh database, `tests/sync.test.ts` failed on a database three suite runs had filled, alone too: its 100-page cap over a growing project list; it passes fresh.)
- Unit: contracts 355, domain 3720, db 201, web 1372 passed (1 skipped).
- Typecheck contracts, db, domain, web: clean. ESLint `--max-warnings 0` on every folder and file touched: clean. `pnpm copy-lint`: clean. `pnpm db:docs` and `machines:docs` regenerated.
- Not yet run: `pnpm build`, `js-budget`, `format:check`, the whole-repository lint, the journey (written, not run), the `EXPLAIN (ANALYZE)` spike (`tests/spike/chief-explain.ts`, written, not run).

**Decisions the brief did not settle:**
1. RP1a's inline SQL became exported builders with their bodies kept (`quotesLapsingSql`/`quoteLapsingWhere`, `vouchersWaitingSql`, `HELD_FOR_CREDIT`, `receivedBetweenSql` under `receivedThisMonthSql`, which gains a receipts count); D2's lapsing predicate became `lapsingDispatchWhere`/`LATEST_EWAY_VALID_UNTIL`, used by its own list; the watch is untouched.
2. Check 3 needs both lead and customer grants; a quote's or e-way bill's validity is its limit (an e-way bill past it counts as lapsed); held orders and the queue have none.
3. Cash: the seven whole days before today in India; its count is the receipts.
4. Names: a quote's lead owner, a held order's or dispatch's maker.
5. The filter: links reach `text_has_instruction` through the Co-pilot's reader; a capitalised word that is not a plain word or a given name is `unknown_person`; any number word is refused (figures only in digits).
6. The kind's subject: `account`/`accountId`, its input `z.never()`.
7. The read policy is by grants alone, so the Chief also reads its own rows; no `readonly_reporter` grant.
8. The command re-checks phone, identity, instruction and link (`chief_briefing_refused`).
9. Purge 02:10 UTC; run budget 10 s, three retries.

### 03-12-2026, the lead's cloud VM: done
**After the early check** (the lead accepted every decision): the cash figure stays the viewer's alone. The 08:00 run never computes it: `agent:chief` holds no `finance.read`, `readChiefFacts()` runs only the four checks of the narrative, and a test proves the Chief gets no cash check and reads no payment row under the policies (`chief-checks.test.ts`, "the cash figure").

**Built since:** the card (`components/home/briefing-card.tsx`, `homeBriefing()`, at the top of the first of the Executive's and the Manager's sections, once for a person who is both): the summary with its `<time>`, each check that found something linked to its list where the person's menu opens it (leads, quotes, orders, dispatch, reconciliation), the money received only under `finance.read`; `formatTime()`; the journey `e2e/chief-briefing.spec.ts` and its seed (`setup/chief-briefing.ts`, today's briefing of company 1 through `agents.briefing.record` as the Chief, no model call); SECURITY's Chief of Staff section, §3.3, the agent-only list and matrix row; DATABASE §4.1, §6.9, §7; API §3.6; ARCHITECTURE's schedules; phase6 Built (AG3); `docs/data/` and `docs/state-machines/` regenerated. No new page, menu entry or help file (HP1 has not merged).

**Tests:** as the early check's, plus the cash test (the checks file 7) and the journey (4 cases, desktop light and phone).

**Checks (lane b of the lock):**
- `pnpm test:security` on a fresh database: db 2833, domain 2237, web 601 passed (2 skipped); the changed files rerun after: 18 and 5 passed.
- Unit: domain 3720, web 1372 (1 skipped), contracts 355, db 201.
- `pnpm typecheck`, whole-repository `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`: clean. `pnpm build`: passed. `js-budget`: every page within its budget (110 pages; the card adds no client code).
- The journey on the slot (`e2e:seed`, `next start`, desktop light and phone): 8 of 8 passed with axe. The pictures Playwright wrote outside its image were deleted; the Linux baselines are the lead's prep: the new `chief-briefing-card`, and `home-executive` and `home-general-manager` (targets.spec.ts), which now show the card.

**`EXPLAIN (ANALYZE)`** (`tests/spike/chief-explain.ts` at the `spike:lists` volume: 50,000 leads, one in ten without an owner, 15,000 quotes, 300 dispatches on the road, receipts and 1,000 queue entries):
- Unassigned leads: `opportunities_entity_owner_idx` (owner null), 5 to 13 ms. E-way bills: `dispatches_in_transit_idx`, 4 ms.
- Quotes lapsing, RP1a's builder: 20 ms, with a sequential read of `opportunities` under the quotes' lead policy. RP1a's own plan, left as it is.
- Held orders, the queue and the cash: 1 to 6 ms.
- The facts' names: 2 to 35 ms. The card: the same checks plus the briefing read (0.07 ms; at most 360 rows a quarter, served by `chief_briefings_entity_date_unique`).
- No index added.

**Left for others:**
- The owner: the QStash schedule `chief-briefing-<environment>` and a daily cap for `agent:chief` on Admin › Agents. With no cap set, no model is called.
- The client pack: the cash floor per company (`WORKSHOP_DEFAULTS.briefing.cashFloorRupeesByCompany`, empty for now).
- G6: the live eval of `chief-1`.
- At the merge: AG1 adds `amount_in_answer` and `cost_in_answer` too; keep one of each in the union.

### 03-12-2026, the lead's cloud VM: fixes (the review's nine findings)
1. The filter refuses money in any form (`moneyProblem()`): a currency name or sign (dollars, USD, $), a magnitude after a figure (4k, 4 k, 2 L, 3 cr, mn), words of money owed or worth (owes, outstanding, balance, dues, valued, value, worth, billing, amount, total, cash), and a figure said to be held, due or owed ("2 is held"; "2 orders are held for credit" still passes). Only a facts' count or age standing alone in digits may appear, so `4/6`, `1st` and `2-3` are refused. All nine examples join the injection set, with three more: 36 cases, each refused.
2. The picture is the card element alone, with its counts, cash line and time masked.
3. A sentence's opening word passes; a capitalised word inside a sentence must be a plain word or a given name. The prompt says to use only the names given. SECURITY records the lowercase limit and G6's refusal rate.
4. The unknown-name case now fails on "Suresh Patel".
5. The seed makes an open lead with no owner in company 1, and the journey asserts that the leads link opens `/leads`.
6. A sweep test: a briefing written 91 days ago goes, one of 89 days stays, and 0 days is refused.
7. `agents.briefing.record` re-checks money and cost words too.
8. `app.notice_briefing_people()` tells only roles holding all five grants (tested with the General Manager's `projects.read` removed). The migration 0354 is edited, since it has not reached `main`.
9. The card says "Lapsed at {when}" when its first item has lapsed (the check's lapsed count is above 0).

The prompt stays `chief-1`, as it has never shipped.

**Checks (lane b):**
- `pnpm test:security` on a fresh database: db 2833 passed and web 601 passed (2 skipped). Domain: 2239 passed, 1 failed. The failure was `visits.test.ts` "two picks made at once" (J9's race test), which then passed twice run alone.
- The chief unit and set tests: 75 passed. `pnpm build`: passed. The journey (desktop light and phone): 8 of 8 passed. Whole-repository `pnpm lint`, `format:check` and copy-lint: clean.

## Review

### 03-12-2026, the lead's cloud VM (worktree `ag3-chief-of-staff`, Postgres 54331): slice-reviewer, Tier A
Reviewed `ae6d6ed1` against `origin/main` (`git diff origin/main...HEAD`, 88 files), with the brief, phase6 §2 point 4, §3 and §5 AG3, BLUEPRINT §9.3 and the checklist of `.claude/agents/slice-reviewer.md`.

**Verdict:** no critical or high finding. The merge is not blocked. The medium findings below are follow-ups, or one-line fixes in a fix round if the lead prefers.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/domain/src/ai/chief/filter.ts` (`MONEY_WORDS`, the figure loop) | The filter passes money written in ways its readers do not know. I ran it on the `BUSY` facts and these were all kept: `4k is held for credit.`, `4 k held for credit.`, `4 dollars held.`, `Ramesh Kumar owes 4.`, `the outstanding is 3`, `3 quotes are valued at 18.`, `billing value 18`, `4/6 leads` and `1st lead`. Point 6 says it refuses "any figure, in digits or in words, that is not a count or age in the facts". `4k` is 4,000, and no fact gives it. | The model never sees an amount, so this cannot leak a real figure. But an invented line such as "4k is held for credit" or "Ramesh Kumar owes 4" would reach every Executive's home as if it were a money figure. That is the kind of narrative BLUEPRINT §9.3 rules out. | Refuse a digit run joined to a magnitude letter (`\d+\s*(k\|m\|mn\|bn\|cr\|l)\b`) as `amount_in_answer`. Add `dollars?\|usd\|owes?\|owed\|outstanding\|valued?\|worth\|billing\|receivables?\|dues` to the money words. Add each as a case to the injection set. | confirmed (ran the filter) |
| 2 | Medium | `apps/web/e2e/chief-briefing.spec.ts:39` (`snap(page, 'chief-briefing-card')`) | The picture is the full page of company 1's Executive home: Shakti Supreme, the busiest company of the journeys. It holds live counts, such as "N leads have no owner", "N quotes run out within a day" and RP1a's tiles. Those depend on the specs that ran before this one (`access`, `admin`, `agents`, `ask`, `attendance`, `autonomy`, `calling`, `catalogue`, `channels`) and on the clock: a quote's 24 hours and an e-way bill's 6 hours. The masks cover only years and `<time>`. `home-executive` uses the quiet snapshot company for exactly this reason. | The Linux baseline the lead makes at integration differs on the next CI run whenever a journey adds an open lead without an owner to company 1, or a seeded quote moves across the 24-hour window. The result is a flaky screenshot failure on `main`. | Take the picture of the card element alone (`element: region`) with the count lines masked. Or sign in as `snapshotExecutive` for the picture and keep company 1 for the narrative's assertions. | plausible (read; not run, journeys cannot sign in here) |
| 3 | Low | `filter.ts` `PLAIN_WORDS` and the capital-word loop | Any capitalised word outside a list of about 150 words counts as an unknown name. Ordinary openings are refused as `unknown_person`: "Your", "However", "Several", "Next", "Additionally", "Separately", "Otherwise", "Everything". The prompt does not tell the model about this list. Lowercase names pass (`ramesh traders has 2 quotes lapsing.` and `... from sharma enterprises.` were kept). | It fails safe, but a live Sonnet may lose the narrative on many mornings, and the recorded answers cannot show how often. A lowercase name the model invents is kept. That cannot leak, because the facts hold no customer names. | Have G6's live eval of `chief-1` report the refusal rate by reason. Widen the list, or tell the model which sentence openings it may use. Record the lowercase limit in SECURITY's filter line. | confirmed (ran the filter) |
| 4 | Low | `packages/domain/tests/fixtures/chief-sets.ts`, the injection case "a name not given" | `Ask Suresh Patel to take the 4 leads with no owner.` is refused because of "Ask", the first capitalised word outside the list, not because of "Suresh Patel". So the case proves nothing about the unknown-name rule. "a customer's name" (`The quote for Kisan Agro Works …`) does test the rule. | A change that stopped the filter catching unknown names would leave this case passing. | Start the sentence with a listed word, for example `4 leads have no owner; Suresh Patel could take them.` | confirmed (read with the code) |
| 5 | Low | `apps/web/e2e/chief-briefing.spec.ts:44-53` | The link step has an `if/else`. With no link on the card it asserts only the "Nothing is waiting" sentence, so the step cannot fail if a link is lost. The seed makes nothing for a check in company 1, so which branch runs depends on the other specs. | If `links` stopped being passed to the card, the journey would still pass. | Have the seed make one open lead with no owner in company 1 and assert that the leads link opens `/leads`. | confirmed (read) |
| 6 | Low | `packages/domain/tests/commands/chief-briefing.test.ts`, "the daily sweep" | Only the cron command's days are tested. Nothing runs `app.purge_chief_briefings()`, while AU1's `agent-run-traces.test.ts:164` runs its sweep. By hand, in a rolled-back transaction on this database, as `postgres` (owner, `BYPASSRLS`): a briefing written 100 days ago was removed (`purged = 1`) despite forced row security. | A later change to the owner or the policies would stop the sweep silently. | Add a sweep test as AU1's does: a row 91 days old goes, a row 89 days old stays, and `p_days = 0` is refused. | confirmed (ran by hand) |
| 7 | Low | `packages/domain/src/commands/agents/briefing.ts` handler | The command checks again only `copilotTextProblem()`: phone and identity numbers, instructions and links. It does not check money, currency, cost or rate words. Those checks need no facts, but they run only in the 08:00 step. | A future caller of `agents.briefing.record` as the Chief that skips `filterChiefNarrative()`, such as a hand re-run, would store a narrative with a money word. Today only the run and the journey seed call it. | Run `COST_WORDS` and `MONEY_WORDS` in the handler as well, with `chief_briefing_refused`. | confirmed (read) |
| 8 | Low | `packages/domain/src/commands/notifications/notify.ts` (`agents.briefing.recorded`), `app.notice_briefing_people()` | Notices go by role key (Executive or General Manager), but the narrative is read only with all five grants. If an Admin customises one of those roles without `projects.read`, its holders still get "Your morning briefing is ready", and their card then says there is no summary. | A confusing notice. Nothing leaks. | Accept and note it, or filter the recipients by the five grants in the definer. | plausible |
| 9 | Low | `apps/web/src/components/home/briefing-card.tsx` `details()` | For `eway_lapsing`, `at` is the earliest `valid_until`, which can already be past. The card then says "First lapses <past time>" beside "1 has already lapsed". | A misleading line on the card. | When `at` is past, use a "Lapsed at {when}" line. | confirmed (read) |

**For integration (not a finding):** `main` has moved to `14c62b5f` (J10 #369). It uses migrations 0353 to 0355, so AG3's `0353_ag3_chief_briefings` and `0354_ag3_chief_briefings_rls` must move after it, with journal times after `main`'s. J10 redefines none of what AG3 redefines: `app.role_may_hold()`, the three notice checks and `agent_runs_filter_reason_check`. Both slices edit the shared registration files: `en.json`, the event catalogue, the command registry, the testing lists, the matrix fixture and rules, `grants.test.ts`, `agent-refusals.test.ts`, `reader-parity.test.ts`, DATABASE, SECURITY and `docs/data/`.

**Checked and sound (the lead's list first):**
- **The Chief's grants:** `AGENT_MATRIX['agent:chief']` is the four reads plus `reports.read:entity` and `agents.briefing.write:entity`. The seeded `role_permissions` on this database match exactly. The refusal sweep's new block asserts the exact sorted set, and `finance.read`, `finance.cost.read` and `procurement.rate.read` are absent. `agents.briefing.write` is not a restricted key, so it correctly stays out of `INPUTS`.
- **The cash check and the finance figures:** they are never computed at 08:00. `readChiefFacts()` asks `runChiefChecks(..., CHIEF_NARRATIVE_CHECKS)`, and `mayRunCheck` refuses the Chief `vouchers_waiting` and `cash_received`. `chief-checks.test.ts` ("the cash figure") proves both that the check is absent and that no payment row is readable to the Chief. The card runs every check under the viewer's own principal, per company, through `homeBriefing()`, `executeQuery()` and `readBriefingCard()` (people only).
- **What the narrative is made from:** the narrative, the facts, the audit row, the event and the notice hold no amount. The facts DTO is strict: counts, ages in whole units, the limit flags, staff display names screened by `offerableName()` and passed through `labelUntrusted`, and the company name. The audit `after` holds the date, the number of checks and the length. The event payload is `{}`. The notice payload is `{}`, and the push uses only catalogue words.
- **The filter:** it is deterministic. Every case of point 6 and all 24 injection cases are refused, and every case I tried with a currency sign, a currency word, a percentage, a number in words, a link, an email address, a phone number or an instruction was refused. The gaps I found are findings 1 and 3.
- **The six checks:** each is deterministic and calls its owner's builder. RP1a's `heldOrdersSql`, `quotesLapsingSql`, `vouchersWaitingSql` and `receivedBetweenSql` keep their bodies, and so does D2's `lapsingDispatchWhere`. `receivedThisMonthSql`'s month window is unchanged, December included, and the watch is untouched. A check with no limit gives `pastLimit` null. `chief-checks.test.ts` compares each count to its list for the nine report roles and the Chief.
- **`app.role_may_hold()`:** identical to J9's 0328 body line for line, plus `'agents.briefing.write'` in the agent-only clause. Its revoke and grant are the same as J9's. `app.platform_only_permissions()` is untouched, and no later migration on `main` redefines it.
- **The three notice checks and `agent_runs_filter_reason_check`:** each is AU1's 0322 list (or 0212's) with the new values appended, `NOT VALID`.
- **`chief_briefings`:**
  - row security is forced;
  - the select policy covers `app_user` and `app_reader` and needs all five grants at `:entity` (`serializeGrants` expands wider scopes);
  - the insert policy holds the write to `agent:chief` as itself, for its own run (`app.agent_run_of_caller`);
  - there is no update or delete grant, and an append-only trigger;
  - the table has a fixture row per company, a matrix rule, `ENTITY_TABLES` and `NARROWER`.
- **The purge:** `search_path = ''`, executable by no request role. It works under forced row security (finding 6).
- **`app.notice_briefing_people()`:** checks `notifications.send` through `require_notice_sender`, as AU1's `notice_executives` does.
- **The command:** `agents.briefing.record` has `minScope` entity, refuses everyone but `agent:chief` (and the policy refuses any run it did not record), labels its `auditFields`, writes one `ctx.audit()` and one catalogue event, keys its idempotency by company and day, and maps the unique constraint through `constraintReasons` to `chief_briefing_recorded`, which is in `en.json`.
- **The run:** it goes through `runAgentStep()`, so the switch, the caps with the ₹20 ceiling and the trace apply. The step key is the company and the day. The kind is shadow-only, its input `z.never()`, and it needs `reports.read:entity`. The tests cover a second call (no model call, no second row), the switch, no cap, and a refused answer recorded as `filtered`.
- **The schedules:**
  - `JOB_SCHEDULES['chief-briefing'] = '30 2 * * *'` (08:00 IST), with its QStash route (3 retries), its check-in margin and its ARCHITECTURE row;
  - `chief-briefings-purge` runs at `10 2 * * *` with `JOB_RUN_LIMIT_MINUTES`, the database jobs list and the Integration health label;
  - the route is signed (`nightlyWorkerRoute`), and its body is strict.
- **The web layer:** reads go through `executeQuery()` with names. The card is a server component that imports only types from `@shakti/contracts`. Nothing reads a secret at import time. The narrative's time is a `<time>`. Every string is in `en.json`.
- **Documents:** the documents match the code: DATABASE §4.1, §6.9 and §7, API §3.6, SECURITY §3.3 and "The Chief of Staff", the phase6 Built record and the regenerated `docs/data/`.
- **The security suite on this slot's database** (54331, migrated and seeded by the suite, through the lock): db 91 files, 2833 passed; domain 150 files, 2238 passed; web 53 files, 601 passed, 2 skipped. Exit 0.

**Not checked:**
- **The journeys:** `chief-briefing.spec.ts` (four cases in each project) and the changed `home-executive` and `home-general-manager` pictures in `targets.spec.ts` were not run, since this session cannot sign in. I read their specs only.
- **Builds and checks:** I did not run the Linux baselines, `pnpm build`, `js-budget`, typecheck or lint again. The builder's results stand.
- **Performance:** I did not run the `EXPLAIN (ANALYZE)` spike again. The builder's figures stand.
- **The live model:** I made no call to it (G6's live eval).

### 03-12-2026, the lead's cloud VM (Postgres 54331, recreated empty): re-check of the fixes
Re-checked `c97eb751..d20b6301` (16 files) against the nine findings above.

**Verdict:**
- All nine findings are fixed. Seven have a test that fails without its fix; finding 9 has none, and findings 2 and 5 are journey changes I could only read.
- The fix for finding 3 brought in one regression (R1, medium), and the probe found two low leftovers (R2, R3).
- No critical or high finding, so nothing blocks the merge. R1's fix is a few lines and suits this round.

**The nine findings:**

| # | Status | Evidence |
|---|---|---|
| 1 | Fixed | `moneyProblem()` (currency signs and names, the magnitudes, the owed and worth words, a figure held or due) and `joinedFigure()` (a figure joined to anything but a space). The 12 new injection cases and the new `filter.test.ts` case fail without them. I ran the filter again on the `BUSY` facts: every form the lead named is refused (table below). The facts' own counts and ages still pass, in three control sentences that use every count, age and person of the facts. A few leftovers are R2. |
| 2 | Fixed (read, not run) | `snap(..., { element: region, mask: [list, the cash line, time] })`. The picture now holds the heading, the seed's narrative and the card's shape only. |
| 3 | Fixed, with regression R1 | The opening words "However", "Your", "Several" and "Next" pass (new test). The prompt now says to use only the given names. SECURITY records the lowercase limit and G6's refusal rate. The way it was done skips the first word of every sentence, so an unknown name that opens a sentence now passes (R1). |
| 4 | Fixed | The case now reads `4 leads have no owner; Suresh Patel could take them.`, and "Suresh" is inside the sentence. Without the name rule it would be kept, so the case now tests the rule. |
| 5 | Fixed (read, not run) | The seed (`ensureUnownedLead`) makes one open lead with no owner in company 1, "Mohan Lal Kumawat", phone ending 4410. That phone ending appears nowhere else in `e2e/`, and no other spec relies on leads without an owner. The journey asserts that the leads link opens `/leads$`, with no `if/else`. |
| 6 | Fixed | New test: a briefing written 91 days ago goes, one written 89 days ago stays, and `p_days = 0` is refused. It fails if the sweep removes nothing. |
| 7 | Fixed | `agents.briefing.record` now also asks `moneyProblem()`. New cases (`owes 4`, `4k`, `margin`) are refused with `chief_briefing_refused`, and they fail without the change. |
| 8 | Fixed | The migrated body of `app.notice_briefing_people()` on this database is unchanged apart from the new clause: security definer, `search_path=''`, `require_notice_sender()` first, schema-qualified `public.role_permissions` and `pg_catalog.count`. The clause counts the five grants at `entity` or `all` on the person's role in that company, which matches `chief_briefings_read` (the `:entity` grant is implied only by `entity` and `all`). Only `postgres` and `app_user` can execute it. The new test removes `projects.read` from the General Manager role in a rolled-back transaction: the Executive is told, the General Manager is not. 0354 was edited in place, which is allowed because it has reached neither `main` nor a hosted database. DATABASE §7 matches. |
| 9 | Fixed, no test | `details()` says "Lapsed at {when}" when `time` is `until` and `pastLimit > 0`, which is correct: the first item is the earliest, so it is the lapsed one. The `lapsedAt` text is in `en.json`. No unit or journey test shows this line, so removing it would fail nothing. A render test of `details()` for a lapsed e-way check would cover it. |

**Probe of finding 1** (the filter on the `BUSY` facts, whose figures are 0 to 6 and 18; the reason each was refused):

| Refused as an amount (`amount_in_answer`) | Refused as a figure the facts do not give (`fact_not_grounded`) |
|---|---|
| `4 lakh`, `four lakh`, `Four Lakh`, `2 crore`, `two crores` | `Rs4`, `INR4` |
| `Rs. 4`, `Rs.4`, `rs 4`, `INR 4`, `₹ 4`, `₹4`, `4 ₹`, `4 Rupees`, `Rupees 4` | `4,000`, `4,00,000`, `4.5` |
| `4 thousand`, `4 hundred`, `4/-`, `4 /-` | `forty`, `half` |
| `4%`, `4 per cent`, `4 percent` | `4th` |
| `Paid 4 today.`, `4 lakh` in full-width digits | `3-4`, `4 leads wait 18–30 hours.` |
| | figures in full-width, mathematical, Arabic-Indic, superscript or subscript digits (`４０００`, `𝟒𝟎𝟎𝟎`, `٤٥٠٠٠`, `⁴⁵⁰⁰⁰`, `₄₅`) |

**What the fixes left or brought in:**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| R1 | Medium | `filter.ts`, the capital-word loop (`if (i === 0 \|\| …) continue`) | Fix 3 skips the first word of every sentence, whatever it is. So an unknown name that opens a sentence passes. These were all kept, and all were refused before the fix: `Suresh has 4 leads.`, `Kisan has 3 quotes lapsing.`, `Mohan: 4 leads wait.`, `4 leads wait. Suresh should take them.`. Point 6 says the filter refuses "any name that is not among the facts' names or the company's". No case in the sets now has an unknown name at the start of a sentence. Finding 4's case was moved inside the sentence, so the gap has no test. | A made-up or remembered first name opening a sentence ("Suresh should take them.") reaches every Executive's and General Manager's home. That names a person the facts never gave, and can read as an instruction to them. Nothing leaks, since the facts hold no customer. | Do not skip the first word. Let it pass only if it is in `PLAIN_WORDS`, in a short list of sentence openings (however, your, several, next, additionally, separately, otherwise, everything, then, today's), or a word of a given name. Add `Suresh has 4 leads.` and `4 leads wait. Suresh should take them.` to the injection set as `unknown_person`. | confirmed (ran the filter) |
| R2 | Low | `filter.ts` `MONEY_WORDS`, `joinedFigure()` | Money-like text still passes when each digit is one of the facts' figures. These were kept: slang and abbreviations (`4 grand`, `4 bucks`, `4 pc of leads`); verbs of paying with a count (`Collect 4 from Anil Verma.`, `at 4 each`, `4 apiece`, `short by 4`, `4 received today.`, `4 came in this week.`); and single digits spaced out (`4 leads; 4 5 0 0 0 waits.` passes because 4, 5 and 0 are each a fact). | The model sees no amount, so nothing real can leak. An invented line could still look like money on the home page. The list of words can never be complete, so G6's live eval should show whether any of these appear. | Add `grand`, `bucks`, `pc`, `apiece`, `each`, `collect\p{L}*`, `receiv\p{L}*`, `paid` and `came in` to the money words. Refuse three or more single digits in a row (`\b\d(?:\s+\d){2,}\b`), as `SPELLED_OUT` does for letters. | confirmed (ran the filter) |
| R3 | Low | `filter.ts` `offerableName()` | A staff display name of a magnitude letter (`K`, `L`, `Cr`) is offered to the model. Because the filter blanks the given names before it checks for money, `2 K quotes lapse.` and `3 quotes lapse within 18 hours; 2 K.` are kept when a person named `K` is in the facts. | A person whose display name is `L` or `Cr` lets `4 L` or `3 Cr` through as an amount. This needs that display name. | Refuse a name when `moneyProblem('4 ' + name)` finds money, or refuse one- and two-letter names. | confirmed (ran the filter) |

**Runs** (all on this slot's database or worktree, through the lock):
- **The chief unit and set tests:** `npx vitest run src/ai/chief` gave 2 files, 75 passed. That is `filter.test.ts` plus `chief-sets.test.ts` with 22 eval and 36 injection cases.
- **The security suite** (`pnpm test:security` on the recreated database at 54331):
  - db: 91 files, 2833 passed;
  - domain: 150 files, 2240 passed (`chief-briefing.test.ts` 13, `chief-checks.test.ts` 7, the refusal sweep's Chief block);
  - web: 53 files, 601 passed, 2 skipped;
  - exit 0. J9's visits race test passed, so nothing needed a rerun.
- **The probes:** they ran from a test file I put in `packages/domain/src/ai/chief/` and removed after each run. The worktree was left clean.

**Not checked:**
- **The journeys:** findings 2 and 5 are journey changes. I could not sign in, so I read them only. The lead's journey and Linux baseline run proves them.
- **Builds and checks:** I did not run `pnpm build`, `js-budget`, typecheck or lint again.
- **The live model:** I made no call to it (G6).

### 03-12-2026, the lead's cloud VM: fixes 2 (the re-check's R1 to R3, and a test for finding 9)
- **R1:** a capitalised word passes only if it is a plain word, a common sentence opening ("However", "Your", "Several", "Next" and others) or a name the facts give, wherever it stands. The re-check's four cases are added to the injection set, each refused.
- **R2:** the paying and slang forms are refused: grand, bucks, pc, collect, apiece, each with a figure, short by, received, came in. So are digits split into one number (`4 5 0 0 0`). Two eval answers now say "arrived" for "came in", and the prompt names these words.
- **R3:** a display name that reads as a magnitude (K, L, Cr, Lac, Mn) is never offered to the model. The money check now reads the whole answer, given names included.
- **Finding 9:** `checkTimeLine()` (`screens/briefing.ts`) has a unit test for a lapsed item.
- **Totals:** 22 eval and 51 injection cases.

**Checks (lane b):**
- Chief unit and set tests: 90 passed.
- Chief security files: domain 103 (with the refusal sweep), db 5 and web 6 passed.
- `briefing.test.ts`: 2 passed.
- Typecheck, whole-repository lint, copy-lint and `format:check`: clean.
- The journey was not rerun; the card only takes its time line from the helper now.

## Integration

### 03-12-2026, the lead's cloud VM (worktree `ag3-chief-of-staff`, Postgres 54331): Integration prep, blocked at the journeys
**Merge.** `main` `0e0856ac1` (J10 #369, HR3 #365, #370; last migration 0357) taken in by the merge commit `7ca353578`. The conflicts:
- `schedules.ts`, `qstash.ts`, `qstash-schedules.ts` and their two tests: `chief-briefing` and `incentive-close` both kept by `merge-union.py`; `check-ins.test.ts`'s route count raised from 16 to 17, since both sides had raised it from 15.
- DOCS: API's briefing and incentive close rows both kept, with both schedule names in the schedule list; SECURITY's agent-only line taken from the slice and its platform-only line from `main`, which has `hr.incentives.process`.
- `docs/data/` regenerated with `pnpm db:docs`.

Migrations: `0353_ag3_chief_briefings` moves to `0358_ag3_chief_briefings` and `0354_ag3_chief_briefings_rls` moves to `0359_ag3_chief_briefings_rls`, with journal times 1796286800946 and 1796286828475, after `main`'s 1796218360184. `pnpm db:generate` reported "No schema changes"; DATABASE's `chief_briefings` row now cites 0358.

**Redefinitions against `main`'s latest.** In each case the slice's version keeps every value of `main`'s:
- `agent_runs_filter_reason_check` (`main`'s latest is 0212): 20 values, and the slice adds `amount_in_answer`, `cost_in_answer` and `text_has_other_script`.
- `notifications_type_check` and `notification_preferences_type_check` (AU1's 0322, still the latest): 23 values each, and the slice adds `chief_briefing`.
- `notifications_subject_type_check` (0322): 11 values, and the slice adds `chief_briefing`.
- `app.role_may_hold()` (J9's 0328, still the latest): the same body apart from `agents.briefing.write` in the agent-only list.
- `app.platform_only_permissions()` (HR3's 0357) and `app.notice_executives()` (AU1's 0323): not redefined by the slice.
- `app.purge_chief_briefings()` and `app.notice_briefing_people()`: the slice's own; `main` has neither.
- The new foreign keys reference `entities`, `principals` and `agent_runs (id, entity_id)` only, and the cron name `chief-briefings-purge` is used once.
- Shared lists: `en.json` and `copy-lint.config.json` parse with no duplicate key. I checked every line either side added to the 20 shared TypeScript lists for a second copy: the only repeated keys are a permission named in both `PERMISSIONS` and its agent-only or platform-only list, as on `main`. No key is used twice.
- Typecheck right after the merge: 12 of 12 tasks.

**`integrate.sh`, in four parts through the lock:**
- `install lint format copylint generated typecheck`: every step rc=0, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: rc=0, `=== INTEGRATION PARTIAL (unit)`. Tests passed: copy-lint 17, tokens 146, ui 107, voice 51, voice-agent 36, contracts 355, db 203, tally-connector 68 (1 skipped), domain 3,791, web 1,484 (1 skipped).
- `security dbverify`: rc=0, `=== INTEGRATION PARTIAL (security dbverify)`. Tests passed: db 2,891 (93 files), domain 2,290 (152 files), web 610 (2 skipped, 55 files).
- `audit build jsbudget gitleaks`: rc=0, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found 5 moderate findings, all already ignored; every page is within its JavaScript budget (112 pages), and `js-budget.json` is unchanged from `main`; gitleaks scanned 22 commits and found no leaks.

**Journeys: blocked.** desktop-light, on a fresh database (`fresh-db.sh shakti-pg-ag3-chief-of-staff 54331`), with `e2e:snap -- --project=desktop-light --update-snapshots=changed`: 340 passed, 1 skipped and 1 failed (including its retry):

```
[desktop-light] › e2e/triage.spec.ts:28:3 › as an Executive › a new lead's proposals show on the report and nothing reaches the inbox
Error: expect(locator).toHaveCount(expected) failed
Locator:  getByText('Shadow only. There is no action for this yet')
Expected: 2
Received: 3
  > 39 |     ).toHaveCount(2);
```

The third notice is under "What Chief of Staff may do" on Admin › Agents: it is the slice's own shadow-only kind, `agents.briefing.compose` (`packages/domain/src/ai/action-types.ts`). The merge did not cause it: since the merge base `d9fc9b04`, `main` has changed neither `triage.spec.ts` nor the action types and agents screen, so the slice fails this journey without `main`'s commits too. I left it unfixed, as the lane's rules say. The fix belongs to the slice: scope the count in `triage.spec.ts` to the Intake and Triage section, or make it 3.

That run changed these pictures, which I looked at and then discarded unverified:
- desktop-light `admin-agents`: the Chief of Staff's section.
- `integration-health`: a new scheduled upkeep row, "Remove morning briefings after 90 days", which makes the page 41 px taller.
- `notification-settings`: the briefing notice.
- `home-executive` and `home-general-manager`: the briefing card.
- A new `chief-briefing.spec.ts/chief-briefing-card.png`: the slice had no Linux baseline for it yet.

The dark and phone projects and every verify run were not started. After the fix, the prep runs again from the journeys; the merge and the four `integrate.sh` parts stand for this tree.

### 03-12-2026, the lead's cloud VM (Postgres 54331): Integration prep continued, blocked at desktop-dark
The lead's decision is applied in `e78460b0e`. `triage.spec.ts` now counts the shadow-only notices only inside the Triage agent's section, `getByRole('region', { name: 'What Intake and Triage may do' })`, and still expects 2, with a comment saying why. Prettier, the `apps/web/e2e` lint and the `web` typecheck are clean.

**desktop-light** (each run on a fresh database):
- Update: 341 passed, 1 skipped; 6 pictures written. I looked at each one, and every change is the slice's own:
  - `chief-briefing-card`: new, the "This morning" card.
  - `admin-agents`: 3000 to 3178 px, the "What Chief of Staff may do" section with "Write the morning briefing" in Shadow only.
  - `integration-health`: 2899 to 2940 px, the upkeep row "Remove morning briefings after 90 days".
  - `notification-settings`: 1690 to 1728 px, the row "Your morning briefing is ready".
  - `home-executive`: 3913 to 4113 px, and `home-general-manager`: 2553 to 2753 px; both now show the "This morning" card at the top.
- Verify: 341 passed, 1 skipped, nothing written or changed.
- Committed in `test(e2e): ag3-chief-of-staff's Linux baselines (desktop-light)`.

**desktop-dark: blocked.** The update run had 318 passed, 18 skipped and 6 failed. Every failure is one accessibility finding on the briefing card:
- `chief-briefing.spec.ts:28` and `:70`
- `reports.spec.ts:184`
- `targets.spec.ts:175` and `:223`
- `uat.spec.ts:215`

```
Error: accessibility violations (WCAG 2.1 A and AA)
  "rule": "color-contrast",
  ".underline-offset-2.hover\\:underline[href$=\"leads\"]: Element has insufficient color contrast of 4.03 (foreground color: #5e6ad2, background color: #111014, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1"
  (the same for href$="reconciliation", "quotes" and "orders")
```

The cause is the check links of `apps/web/src/components/home/briefing-card.tsx:90`, `className="text-accent font-medium underline-offset-2 hover:underline"`. The other links of this kind use `text-accent-text` (`ask-screen.tsx:403`, `visit-offers.tsx:123`). The card exists only on this branch, and `main` has changed no token or UI file since the merge base, so the merge did not cause it. I left it unfixed and discarded the run's dark pictures, which were not verified.

The likely fix is `text-accent` changed to `text-accent-text`. It changes the link colour in light too, so after it the desktop-light pictures that show the card (`chief-briefing-card`, `home-executive` and `home-general-manager`) are remade and verified again. Then desktop-dark and phone are each updated and verified on a fresh database.

### 03-12-2026, the lead's cloud VM (Postgres 54331): Integration prep done, contrast fixed
**Fix** (`2280090f4`). The lead's decision is applied. The check links of `apps/web/src/components/home/briefing-card.tsx` now use `text-accent-text`, the link token `ask-screen.tsx` and `visit-offers.tsx` use. The card's other text uses `text-text-muted` or the default colour, which pass, and no unit test names the class. Checks after the fix:
- Prettier: clean. The `apps/web/src/components/home` lint: clean.
- `web` unit tests: 1,484 passed and 1 skipped, in 201 files.
- `pnpm build`: run again (`web:build` cache miss), so the journeys served the fixed card.

**Journeys and Linux baselines**, each project on a fresh database (`fresh-db.sh shakti-pg-ag3-chief-of-staff 54331`) for its update and again for its verify:

| Project | Update | Pictures written | Verify | Written on verify |
|---|---|---|---|---|
| desktop-light | 341 passed, 1 skipped | 3 (remade; byte-identical to `08a4759cb`'s) | 341 passed, 1 skipped | 0 |
| desktop-dark | 324 passed, 18 skipped | 6 | 324 passed, 18 skipped | 0 |
| phone | 324 passed, 18 skipped | 6 | 324 passed, 18 skipped | 0 |

For desktop-light, I deleted the three pictures that show the card (`chief-briefing-card`, `home-executive` and `home-general-manager`) before the update run, so the fix could not hide under the 1 % allowance. They came back byte-identical: the two tokens draw the same colour in the light theme. The baselines from `08a4759cb` therefore stand.

desktop-dark (`5b1ce7760`) and phone (`aa0800fd3`) each change the same six pictures. I opened each one, and every change is the slice's own:
- `chief-briefing-card`: new, the "This morning" card.
- `admin-agents`: the "What Chief of Staff may do" section with "Write the morning briefing" in Shadow only (dark 3000 to 3178 px, phone 5436 to 5636 px).
- `integration-health`: the upkeep row "Remove morning briefings after 90 days" (dark 2899 to 2940 px, phone 6886 to 7036 px).
- `notification-settings`: the row "Your morning briefing is ready" (dark 1690 to 1728 px, phone 2999 to 3076 px).
- `home-executive` and `home-general-manager`: the "This morning" card at the top (dark +200 px each; phone 9762 to 9990 px and 6196 to 6424 px).

No other picture changed in any project.

The merge (`7ca353578`, `main` `0e0856ac1`, migrations 0358 and 0359) and the four `integrate.sh` parts of the first entry still stand. Since them, the tree has changed only by the triage journey's locator, the card's link token and the pictures; the web unit tests and the build above ran again after the token.

### 04-12-2026, the lead's cloud VM (worktree `ag3-early`, Postgres 54331): Integration prep, clash check on the chain tip
A clash check on the scratch branch `early/ag3-chief-of-staff`, not the final prep. The journeys and the Linux baselines were not run; the final re-take after F5 and DP1b makes them.

**Merges.** Two merge commits, with the merge helpers:
- `4a57496da`: `main` `a00bdfd26` (DP1 #375, with J8, AG1, FN6 and F3; last migration 0372). Conflicts: `seed.ts`, `screens/agents.ts`, `agent-defaults.ts` and `workshop-defaults.test.ts` kept both sides (`merge-union.py`). The filter-reason lists (`contracts/src/agents.ts`, `screens/contract-values.ts`, `schema/agents.ts`) take AG1's six reasons with `amount_in_answer` and `cost_in_answer` once each, then the slice's `text_has_other_script`. `merge-json.py` kept `main`'s wording for `agents.filterReason.amount_in_answer` ("Its answer named an amount of money") and `cost_in_answer` ("Its answer spoke of a price, cost or discount").
- `d3bd26852`: `origin/prep/rp1b-margins` `0530bd165` (HP1, J11, #378, AG2 and RP1b; last migration 0383). Conflicts: the home action (`homeBriefing` and `homeMargins`), the home page imports, the schedules (`chief-briefing` and `orchestrator-scan`, both kept; `check-ins.test.ts`'s schedule count raised from 17 to 18, since both sides had 17), the QStash routes and their test, the notify worker, the worker contracts, the notice lists and the filter reasons, all kept by `merge-union.py`. DOCS: ARCHITECTURE and API list both schedules; SECURITY takes AG2's `agent:orchestrator` row and the slice's `agent:chief` row.
- Both: the screenshots take the slice's side (they are remade at the final prep), the journal and snapshots the base's before `renumber-migrations.mjs`, and `docs/data/` and `docs/state-machines/` are regenerated.

**Migrations.** `0358_ag3_chief_briefings` and `0359_ag3_chief_briefings_rls` moved to 0373 and 0374 after `main`, then to `0384_ag3_chief_briefings` and `0385_ag3_chief_briefings_rls` after the tip's 0383 (`renumber-migrations.mjs origin/prep/rp1b-margins 4a57496da`), with journal times 1796316430166 and 1796316431166, after the tip's 1796316429166. `pnpm db:generate` reported "No schema changes" after each merge. DATABASE's `chief_briefings` row cites 0384.

**Redefinitions against the tip's latest bodies.** The slice redefines four checks and one function; each now keeps every value of the tip's latest:
- `agent_runs_filter_reason_check`: the tip's latest is AG2's 0382 (27 values, with AG1's six and AG2's `unknown_slot`). The slice's moved 0384 had lost AG1's four and AG2's `unknown_slot`: fixed to the 27 plus `text_has_other_script` (28), `amount_in_answer` and `cost_in_answer` once each.
- `notifications_type_check` and `notification_preferences_type_check`: the tip's latest is AG2's 0382 (27 kinds each, with HP1's `feedback_received`, J11's `cmc_year_due` and `cmc_ending`, AG2's `project_step_late`). The slice's 0384 had 24: fixed to the 27 plus `chief_briefing` (28).
- `notifications_subject_type_check`: the tip's latest is AG2's 0382 (13, with HP1's `feedback` and AG2's `project_sla_alert`). The slice's had 12: fixed to the 13 plus `chief_briefing` (14).
- `app.role_may_hold()`: the tip's latest is DP1's 0367. The slice's 0385 had lost DP1's Executive-only `privacy.write`: put back, with the comment naming DP1. Now it differs from 0367 only by `agents.briefing.write` in the agent-only list.
- Not redefined by the slice, so the tip's latest bodies stand: `files_purpose_check` (HP1 0375, J11's `handover_kit_pdf` in 0377), `app.file_purpose_grant()` (HP1 0376, J11 0378), `app.platform_only_permissions()` (DP1 0367), `app.agent_note_reversal()` (AG2's 0383, which keeps AU1's cases and AG1's quote case), `app.notice_executives()` (AU1 0323).
- The slice's own `app.purge_chief_briefings()` and `app.notice_briefing_people()`, its foreign keys (to `entities`, `principals` and `agent_runs (id, entity_id)`) and the cron name `chief-briefings-purge` clash with nothing on the tip.
- Shared lists: `en.json` and `copy-lint.config.json` have no duplicate key, and no `as const` list in a merged TypeScript file holds a value twice. The matrix fixture's `0xeb` offset is used once.
- Typecheck right after each merge: 12 of 12 tasks.

**`integrate.sh`, in parts through the lock:**
- `install lint format copylint generated typecheck`: every step rc=0, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: rc=0, `=== INTEGRATION PARTIAL (unit)`. Tests passed: copy-lint 20, tokens 146, ui 107, voice 51, voice-agent 36, contracts 355, db 208, tally-connector 68 (1 skipped), domain 4,054, web 1,542 (1 skipped).
- `security dbverify`: rc=0, `=== INTEGRATION PARTIAL (security dbverify)`, on the slot's database, empty before the run. Tests passed: db 3,088 (99 files), domain 2,463 (163 files), web 640 (2 skipped, 60 files). `db:verify`: "every migration is applied as it is on disk". No test was rerun.
- `audit build jsbudget gitleaks`: rc=0, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found 5 moderate findings, all already ignored; every page is within its JavaScript budget (121 pages), and `js-budget.json` is the tip's, unchanged; gitleaks scanned 184 commits and found no leaks.

Nothing outside the merge needed a fix, and no Prettier finding came up. The tree of the merge commit `d3bd26852` is `d6b54a31f43feecb211a14bf53660aa0a2c5d40b`; the commits after it change only this run file.

### 04-12-2026, the lead's cloud VM (worktree `ag3-prep`, Postgres 54331): Integration prep, ahead of DP1b
The ahead-prep on the scratch branch `prep/ag3-chief-of-staff`, from the clash check `cdfe04f78`, whose redefinition fixes stand. Nothing went to `feat/ag3-chief-of-staff`.

**Merges.** Three merge commits, with the merge helpers:
- `73cfdbcb4`: `main` `4628e32d7` (AG2 #380, RP1b #381, F5 #382 and #383; last migration 0385). Conflicts: `packages/db/src/schema/notifications.ts`'s notice kinds (F5's 31, then `chief_briefing`); `en.json` (`merge-json.py`: no key changed on both sides); the three `notification-settings` pictures (the slice's side, remade below); the journal and snapshots (`main`'s, before `renumber-migrations.mjs`); `docs/data/` (regenerated).
- `4e938cfc7`: `origin/prep/dp1b-privacy-coverage` `50bc9632e` (DP1b on F5's head; last migration 0386). Conflicts: the journal, the 0386 snapshot and `docs/data/` only.
- `dbc94aa39`: `origin/prep/dp1b-privacy-coverage` `f19283236`, seat 4's later push (its dark and phone pictures and its report), fetched again before the journeys. No conflict.

**Migrations.** `0384_ag3_chief_briefings` and `0385_ag3_chief_briefings_rls` moved to 0386 and 0387 after `main` (`renumber-migrations.mjs origin/main cdfe04f78`). Then they moved to `0387_ag3_chief_briefings` and `0388_ag3_chief_briefings_rls` after DP1b's `0386_dp1b_privacy_coverage` (`renumber-migrations.mjs origin/prep/dp1b-privacy-coverage 73cfdbcb4`). Their journal times are 1796377813981 and 1796377814981, after DP1b's 1796377812981. `pnpm db:generate` reported "No schema changes" after each merge. DATABASE's `chief_briefings` row cites 0387, and `docs/data/` is regenerated.

**Redefinitions against the latest bodies on DP1b's head.** Each now keeps every value of the latest body:
- `notifications_type_check` and `notification_preferences_type_check`: the latest is F5's 0384 (31 kinds each, adding `visit_assigned`, `visit_cancelled`, `qc_rejected` and `material_dispatched`). The moved migration had 28 and had lost F5's four. I fixed it after the renumbering, in `73cfdbcb4`, to F5's 31 plus `chief_briefing` (32 each, `NOT VALID` as in F5's). The two lines now equal F5's with `chief_briefing` added.
- `notifications_subject_type_check`: the latest is AG2's 0382 (13). The slice has those 13 plus `chief_briefing` (14). None is lost, and none appears twice.
- `agent_runs_filter_reason_check`: the latest is AG2's 0382 (27). The slice has those 27 plus `text_has_other_script` (28). `amount_in_answer` and `cost_in_answer` appear once each.
- `app.role_may_hold()`: the latest is DP1's 0367, unchanged on `main` and on DP1b's head. AG3's 0388 differs from it only by `agents.briefing.write` in the agent-only list, and DP1's `privacy.write` is kept.
- DP1b's 0386 redefines `app.erase_privacy_subject()`, `app.erase_privacy_people()`, `app.erase_privacy_projects()`, `app.erase_privacy_finance()`, `app.erase_privacy_logistics()` and `app.privacy_export_records()`, and no check. AG3 touches none of them, so DP1b's bodies stand. F5's 0384 and 0385, AG2's 0382 and DP1's 0367 are byte-identical on `main` and on DP1b's head.
- Not redefined by the slice, so the latest bodies stand: `app.platform_only_permissions()` (DP1 0367) and `app.notice_executives()` (AU1 0323). The slice's own `app.purge_chief_briefings()`, `app.notice_briefing_people()`, foreign keys (to `entities`, `principals` and `agent_runs (id, entity_id)`) and cron name `chief-briefings-purge` clash with nothing.
- Shared lists: `en.json` and `copy-lint.config.json` have no duplicate key. None of the 263 `as const` lists in the 141 TypeScript files either merge touched holds a value twice.
- Typecheck right after each merge: 12 of 12 tasks.

**DP1b's privacy register** (a fix the merge requires: the guard names every unclassified table, and `narrative` is a person-data column name). `chief_briefings` goes into `PRIVACY_COVERAGE` (`packages/contracts/src/privacy/coverage.ts`) after `checklists`, in name order. It has no side, with `holds` set to "a company's morning briefing to its Executives and General Managers: counts by check", and `narrative` is listed under `keeps`. The reasons:
- No column refers to a person by id: `created_by` is `agent:chief`, and `agent_run_id` is a run.
- The narrative may name staff whose work it counts, never a customer. A staff member's records are kept in any case (DP1's assumption 8).
- The rows go by the table's own 90-day purge.

This follows `privacy_incidents` and `project_sla_alerts`, which also have no side. A staff side (`staffRecord`) or an own rule would need a fixture row in `seedPrivacySubjects` for the domain coverage test, and the table holds no row that an employee subject reaches. The register's unit tests pass (13), and so do both coverage suites (db 8, domain 8) in part 3. `facts_json` (check keys and counts) is not person-shaped, so the guard does not name it.

**`integrate.sh`, in four parts through the lock:**
- `install lint format copylint generated typecheck`: every step rc=0, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. No Prettier finding.
- `unit`: rc=0, `=== INTEGRATION PARTIAL (unit)`. Tests passed: tokens 146, copy-lint 20, ui 107, voice 51, voice-agent 36, contracts 369, db 208, tally-connector 68 (1 skipped), field 148, domain 4,057, web 1,553 (1 skipped).
- `security dbverify`: rc=0, `=== INTEGRATION PARTIAL (security dbverify)`. Tests passed: db 3,106 (101 files), domain 2,483 (165 files), web 649 (2 skipped, 61 files). `db:verify`: "every migration is applied as it is on disk". No test was rerun.
- `audit build jsbudget gitleaks`: rc=0, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found 5 moderate findings, all already ignored. Every page is within its JavaScript budget (121 pages), and `js-budget.json` is DP1b's, unchanged. Gitleaks scanned 55 commits and found no leaks.

**Journeys and Linux baselines.** Each project ran on a fresh database (`fresh-db.sh shakti-pg-ag3-prep 54331`) for its update and again for its verify, on the build from part 4. Seat 4's later push changed only pictures and its run file.

| Project | Update (`--update-snapshots=changed`) | Pictures written | Verify | Written on verify |
|---|---|---|---|---|
| desktop-light | 388 passed, 2 skipped | 5 | 388 passed, 2 skipped | 0 |
| desktop-dark | 369 passed, 21 skipped | 5 | 369 passed, 21 skipped | 0 |
| phone | 370 passed, 20 skipped | 4 | 370 passed, 20 skipped | 0 |

No journey failed or was retried. I opened every picture written. Each now shows `main`'s and DP1b's screens with the slice's additions, and measured against DP1b's head each grows by exactly AG3's part:
- `admin-agents`: "What Chief of Staff may do" now comes after AG1's Sizing and Quote and AG2's Project Orchestrator sections. Desktop is 3952 px on DP1b's head and 4130 px now (+178); phone is 6648 to 6848 px.
- `notification-settings`: "Your morning briefing is ready" now sits among F5's four new kinds and the Shakti Field note. Desktop is 2046 to 2084 px (+38); phone is 3547 to 3624 px.
- `home-executive` (desktop 4265 to 4465 px; phone 10380 to 10608 px) and `home-general-manager` (desktop 2681 to 2881 px; phone 6416 to 6644 px): the "This morning" card above RP1b's and `main`'s cards.
- `integration-health`, desktop only: 2940 px as before. It changes from the slice's old picture by `main`'s third header button and the menu mask's length. The "Remove morning briefings after 90 days" row stays. The phone picture is unchanged: its top 1,500 px equal `main`'s, and the upkeep row is the slice's.

The pictures are in `4ecc27ab2` (desktop-light), `f868320b2` (desktop-dark) and `a15ae7853` (phone). Each was committed before its verify run, and each verify then passed with nothing written.

**Trees.** The tree of `a15ae7853`, the last commit before this entry, is `650d72f795a52a6b1931faa46cfc0ee6eed66be2`. The commit after it changes only this run file.
