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

## Review

### 03-12-2026, the lead's cloud VM (worktree `ag3-chief-of-staff`, Postgres 54331): slice-reviewer, Tier A (in progress)
Reviewed `ae6d6ed1` against `origin/main`. The security suite is running on the slot's database; the findings follow when it ends.
