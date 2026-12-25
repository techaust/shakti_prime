# An erasure reaches what the assistants wrote and what we sent

| | |
|---|---|
| Branch | `fix/fu-erase-assistants` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it erases personal data, by definers and a nightly job |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026; brief drafted by seat 7 (lane 757), Opus 5.6 at high, 23-12-2026; built by seat 8 (lane 1044), Opus 5.6 at high, 24 and 25-12-2026; reviewed by seats 7 and 15; findings mended by seat 7 (lane 1147), Opus 5.6 at high, 25-12-2026 |
| State | the findings of both reviews are mended but R2-6 and R2-7; the whole db and domain suites and the journeys wait for a fresh database |
| Next step | those checks on a fresh database; the join with `fix/fu-lead-asker` once it is reviewed, then `origin/join/two`; seat 15 looks at R2-1, R2-2 and R2-8 once more |

## Brief
**The lead, 23-12-2026** (his answer to the fifth question of `fu-erase-own`): "A slice of its own, before production: the text of the assistants' drafts, a lead's facts in `agent_actions` and the words of our own WhatsApp messages."

**What this brief rests on.** The code was read, not run; no test was run for it. The plans in "The reads and their cost" were measured on made-up rows on this slot's database. Read at:
- `main` `e5d2ea37d` (#472), for every `file:line` with no branch named. A bare number such as `0207:193` is a file of `packages/db/migrations`;
- `fix/fu-erase-own` `45b410369` (EO below; its functions are in `0453_fu_erase_own_rls.sql`), not merged and still moving;
- `fix/fu-joined-retention` `4b627eaf6` (JR below): a brief with the lead's answers, not built;
- `fix/fu-joined-customers` `50bb37bc3` (JC below), which EO contains.

Read EO's and JR's lines again at the start of the build, and find their functions by name.

### What is true today
Both ways, the erasure on request (`app.erase_privacy_subject()`, EO `0453:769`) and the nightly clean-up (`app.anonymise_stale_leads()`, last in `0207`), empty the same few things, each with its own copy of the statements.

**What stays for good after both:**

| | What | Whose it is | Why it stays |
|---|---|---|---|
| a | **The Concierge's draft reply**, `agent_actions.input_json.body`, and the words a person changed, `decided_input_json.body` | `threadId` and `accountId`; no lead (`packages/contracts/src/commands/messaging/concierge.ts:35-42`) | Only the keys `note` and `title` go, and only by `opportunityId` (`0207:193`; EO `0453:1133`) |
| b | **A lead's facts** in what the Co-pilot and the Concierge proposed, `input_json.facts`: well depth, pump size, monthly bill, roof, load and, from the Concierge, the electricity consumer number | `opportunityId` | The same. The lead's own row loses the number and the bill (EO `0453:1155`); the proposal keeps both |
| c | **Every word we sent on WhatsApp**: `whatsapp_messages.body_masked` of an outbound row (typed by staff, a sent draft, an answer to STATUS) and `template_params` (a template's filled fields: a quote or order number, amounts, whatever a person typed) | `thread_id` | Both ways ask for `direction = 'inbound'` (`0207:225-228`; EO `0453:1188`), and the guard allows nothing else (`0188:66-79`) |
| d | **The name of a file a person sent**, `media_summary.name` | `thread_id` | Neither way touches it, and `app.whatsapp_media_summary_guard()` refuses any change (`0222:34`). It can also be **written after** the clean-up: the later removal of the voice note or file copies its name there (`0432:118`, `0222:221`) |
| e | **The same words in the audit trail.** `agents.run.record` audits its whole input but the trace, on three rows: the run, the action, the inbox item (`packages/domain/src/commands/agents/record-run.ts:75`, `:213`, `:243`, `:296`). `agents.inbox.edit` audits a person's changed words on two (`packages/domain/src/commands/agents/inbox.ts:226`, `:150`, `:157`) | the ids of the run, the action and the item | Rows are found by the lead the proposal names, which a reply does not have (`0207:297-300`; EO `0453:1323`), and `agent_action` is on neither list of record kinds. The redactor masks numbers, not names. So "The record of who did what, without personal details" (`apps/web/messages/en.json:14068`) is not true of these rows, nor is the owner's decision of 13-10-2026 kept ([DECISIONS](../../11-decisions.md)) |

**What goes, but late:**

| | What | Today |
|---|---|---|
| f | A run's trace (`agent_run_traces.calls_json`: the prompt with the chat, and the answer) of a chat erased as the asker's on a customer others share, or of a chat with no customer | Up to 30 days. The trigger looks for the lead or customer, and for the chats **of a customer** named (`0323:97-107`). EO names the chat itself (`0453:1104`), which matches nothing |
| g | A suggestion still open about the person | It stays in the inbox with its words, and can be approved |

**What is right already** (say so in the report, build nothing): the Co-pilot's briefs and summaries (`copilot_notes`, deleted with the lead or call); the notes of routed work (`inbox_items.note`); voice commands about a lead (`0350:137`); recordings and transcripts; traces of a lead or of a whole customer. The rows below hold no words of a customer: `agent_runs` and `agent_evals` (ids, codes, cost, scores), `agent_actions` of Triage's codes, duplicates, assignments, template requests, quotes and the Orchestrator (ids, codes, amounts and times; Triage's `note` goes), `notifications`, `payment_reminders`, `whatsapp_milestone_sends`, `outbox_events`. **The outline's "Chief of Staff's notes" need nothing:** `chief_briefings` names staff only, by its filter, and goes after 90 days.

**What an id cannot find.** No column says whose words these are; only the text might:

| What | How long | What can be said |
|---|---|---|
| **Ask**: `ask_conversations.title`, `ask_messages.question` and `.answer` | 90 days after last use (`0180`) | A lookup never gives the model a customer's name (`packages/domain/src/ai/ask/tools.ts:38-41`), so an answer holds one only when the question did. `cited_json` and `returned_json` name leads, quotes and orders by id, but "returned" is every row of a list of the newest leads, not whom the question was about |
| **The Knowledge Vault and the Playbook** (`knowledge_files.transcript`, `knowledge_chunks`, `playbook_directives`) | no period | Staff file them, about no customer |
| **A voice session's sound and transcript** (`voice_sessions`, files kept only with the staff member's consent) | no period (the register says so) | A staff member may say a customer's name |
| **Words about the person on another customer's lead, chat or note** | with that customer | As EO leaves them |
| **Copies in transit**: `webhook_inbox.payload_json` (30 days, row 90), `idempotency_keys.response_json` (7 days), the model's kept answer in Redis (1 hour) | as shown | Found by a number at most, never by the person's record |
| **Copies at a supplier**: the model's provider, the embeddings, speech, the calls, WhatsApp, the queue, error tracking | by each contract | Nothing hosted exists today ([STATUS](../../10-status.md#hosted-environments)) |

A search of the text for the name would miss spellings and take other people's words with the same name. **Do not search free text** (lead to confirm; recommended). The answer says so instead: point 8.

### What to build
1. **One function for both ways.** `app.erase_assistant_words(p_leads uuid[], p_threads uuid[])`, a definer no request role may run (as `app.erase_privacy_projects()`), called by `app.erase_privacy_subject()` and by `app.anonymise_stale_leads()` in place of their own statements on `agent_actions` and `whatsapp_messages`. It:
   - finds the actions by `opportunityId` in the leads or `threadId` in the chats, with the ids of their runs and inbox items;
   - names those ids in `app.lead_anonymise_scope`, does points 2 to 5, and answers the counts.
   The caller decides whose the leads and chats are and passes only those. On a customer others share that is what EO found to be the asker's or the handler chose; **the function never takes a customer's id**, since `accountId` of a shared customer would reach other people's drafts.
2. **The words go, the act stays.** Take the keys `body`, `facts`, `note` and `title` out of both JSON columns, in every state, Shadow included. Everything else stays: ids, codes, state, autonomy, times, who decided, `edited`, `result_id`, the reversal.
   - Promotion and demotion count only what stays (`packages/domain/src/ai/promotion.ts`; `0321:157-195`), so no figure moves. `app.agent_note_reversal()` reads `facts` with an empty default (`0383:262`): an erasure is never counted as a person undoing the assistant.
   - The Shadow reports then show such a draft without its words. Accept it (lead to confirm; recommended).
   - Widen the exception of `app.agent_actions_append_only()` (`0321:118-124`): these four keys and nothing else, and only when **the action's own id** is in the scope. Drop the old test by `opportunityId`, so there is one rule.
3. **An open suggestion is closed, undecided** (lead to confirm; recommended). Its inbox item becomes `done` with the actor and time; the action stays `proposed`. Rejecting it would count against the assistant, and `dismissed` is refused for one that needs approval. Without this, `loadConciergeDraft()` reads a draft with no body and fails (`packages/domain/src/queries/agents/concierge.ts:67-99`). Approving it later finds a closed item and is refused with today's sentence.
4. **Our words on WhatsApp go as theirs do.** In the chats named, both directions: `body_masked`, `button_payload` and `template_params` become null, and `media_summary` loses `name` only. The row stays with its direction, kind, template's name, status, times, sender and `drafted_by_agent_action_id`, which is what says that a message was sent.
   - `app.whatsapp_messages_guard()` and `app.whatsapp_media_summary_guard()` each allow exactly that, only for a chat in the scope.
   - `app.whatsapp_expire_media()` and `app.drop_voice_note()` leave the name out for a chat whose number is gone (`wa_id` null), so it does not come back later.
   - A message still queued is not sent: with no number the worker skips or refuses it (`apps/web/src/workers/messaging/send.ts:210`, `:225`). Prove it by a test.
   - The chat screen shows an emptied message as an empty box with its time, theirs today and ours after this slice (`apps/web/src/screens/messaging/whatsapp-thread.tsx:282`). Show "The words of this message were erased." for a message of kind text or button with none, once the chat has no number (lead to confirm; recommended; built with point 8).
5. **The audit trail loses the words too.** Blank with `app.audit_blank()` the rows of aggregate `agent_run`, `agent_action` and `inbox_item` with the ids of point 1. The guard already accepts a row whose `aggregate_id` is in the scope (EO `0453:525`), so **it does not change**, and the index on the aggregate serves the read.
   - *At the source as well* (lead to confirm; recommended): `auditInput` of `agents.run.record` and `agents.inbox.edit` leaves the values of the four keys out and names which were there, as the messaging commands leave a text out already. The words then stand once, in `agent_actions`. Neither file is on an evals path.
6. **The trace goes with its chat.** `app.drop_anonymised_agent_traces()` also matches `r.thread_id = new.subject_id`; the index exists.
7. **Nothing is written after.** A run that read the chat before the erasure can file its draft just after it; nothing refuses that today (`refuse_anonymised_customer` is not on the assistants' tables, `0142:566-588`). A trigger before insert on `agent_actions` takes `for key share` on the lead or chat named, and refuses when the lead is anonymised or the chat has no number (lead to confirm; recommended). A refused proposal is recorded again at once as a failed run, **with its trace** (`packages/domain/src/ai/runtime.ts:260-274`), so on `agent_run_traces` the same check leaves the row out and raises nothing: the failed run is kept, without the chat. The erasure holds the same rows `for update` (EO `0453:874`, `:927`), so one waits for the other. The clean-up takes no lock on the chats before it reads them (`0207:169`): add it there, in id order. Raise it with a code `runtime.ts` counts as a refusal (`REFUSALS`), as that file is not to be changed.
8. **The answer says what was not searched.** In the case's page, under "What was erased":
   - a new line `assistant_drafts` in `PRIVACY_ERASED_RECORDS`: "{count} suggestions an assistant wrote about them". The count of `messages` now takes in ours, so its words stay as they are;
   - after "What was kept, and why", one fixed paragraph: "We don't search free text for a person's name. A question a staff member asked the assistant may name them, and is removed {days} days after it was last used. A note about another customer may also name them." The days come from `WORKSHOP_DEFAULTS.retention.askDays`. The words are the lead's to confirm, and the lawyer's before production;
   - the confirmation dialog's list (`en.json:14237`) says "WhatsApp messages and files, theirs and ours".
9. **The person's copy holds what we sent.** `app.privacy_export_records()` lists both directions already, but only `body_masked`, so each template we sent is an empty line (EO `0453:1984`). Add the template's label and its filled values, from the row already read, with the two columns in `packages/domain/src/privacy/export.ts` and their names in `en.json`.
   - A draft never sent stays out, as an internal note is today; the facts an assistant found and a person accepted are in the copy already, under the enquiry's details. Whether that is enough in law is question O3.
10. **The list stays whole.**
    - `PRIVACY_COVERAGE`: `agent_actions` names all eight paths (four keys in two columns) and its new count; `whatsapp_messages` names `template_params` and `media_summary.name`, and its note reads "what the person sent and what we sent". `PRIVACY_SHARED` (EO) holds these columns already; check that it still says the truth.
    - **Why the guard did not notice:** a column covers when any rule empties it, so `body_masked` passed though half its rows stayed, and `isPersonDataColumn()` (`packages/contracts/src/privacy/coverage.ts:1101`) does not know the JSON columns. Add `input_json`, `decided_input_json`, `calls_json`, `template_params`, `media_summary`, `question` and `answer` to its names, and give each table that then fails its true entry.
    - **A new kind of suggestion fails too** (lead to confirm; recommended): one list in `packages/contracts/src/privacy`, `ASSISTANT_WORDS`, names for each action type the keys that hold words. A unit test walks the input schema of every `AGENT_ACTION_TYPES` entry and fails on a text field that is no id, code or time and is not on the list; a security test keeps the keys the SQL takes out equal to it.

**People already erased:** no hosted database exists, so nobody was erased anywhere but in tests. No backfill (lead to confirm; recommended). If this merges after production opens, it needs one.

**Not in this slice:** how a lead shows who asked (`contact_id`, its own slice); the photos and papers a person sent on WhatsApp at the 24 months, with their `files.name` (open with the owner, [STATUS](../../10-status.md)); notices about a lead (JR leaves them); any new period.

**No agent's file changes:** no prompt, `agent-defaults.ts`, `provider.ts`, `models.ts` or eval set. If the build finds it needs one, stop: that is the owner's `checks-ok`.

### Who decides what
**The lead** confirms the marks above. **None of the questions below holds the build**; each has what the build does until it is answered.

| | Question | Whose | Until then |
|---|---|---|---|
| O1 | Must the words of a message we sent be kept as proof (a payment reminder, a quote's total)? | CA and lawyer | They go. That it was sent, which template, when and to which order or quote stays; the amounts stand on the kept order, proforma and payment |
| O2 | Must each supplier be told to erase its copy, and how long does each keep one? | Owner, with the lawyer, as the accounts are opened (SECURITY §5; ADR 0011 asks for zero retention from the model's and embeddings' providers) | Nothing: no account exists. The answer to a person says nothing of suppliers |
| O3 | Does a draft never sent belong in the person's copy? | Lawyer | Left out, as internal notes are |
| O4 | Are 90 days right for Ask, whose questions may name a customer, and what is the period for a voice session's files? | Owner | 90 days, said in the answer; the files as today |
| O5 | How long do the words of a suggestion stay for a customer who is **not** erased? No rule covers `agent_actions` today | Owner, with the CA's periods (workshop pack FIN-2) | For as long as the customer stays, as today |

### The reads and their cost
Measured on this slot's database, in temporary tables with `main`'s indexes, in transactions rolled back. The guards' own time and the foreign keys are **not** in these figures.

| Read | Rows | Time |
|---|---|---|
| Actions of one chat, **no index** (today) | 200,000 | 40 ms, reads the whole table |
| The same, with a partial index on `(input_json ->> 'threadId') where input_json ? 'threadId'` | 200,000 (half of them replies) | 0.08 ms for one chat, 0.4 ms for 50. The index is 1.9 MB |
| Audit rows of 750 ids by aggregate | 300,000 in one table, not partitioned | 13 ms |
| Emptying one chat of 60 messages, both ways, no triggers | 300,000 in one table, not partitioned | 1 ms |

- **The index is needed.** 40 ms for one request is nothing, but the clean-up asks once for each customer: 500 of them would take about 20 s, over JR's 10 s for a batch. The read must repeat `input_json ? 'threadId'`, or the planner cannot use the index. Actions of a lead have theirs (`agent_actions_opportunity_idx`), messages and traces too.
- **Not known:** the guards on each row, and the audit trail over many months' partitions, where each id is looked up once per partition. Measure one batch of the clean-up with JR's own fixture and ten suggestions, a chat of 60 messages and 30 audit rows for each customer, before and after. If it goes over 10 s, lower `LEAD_RETENTION_BATCH` as JR's answers allow, never below 50.
- Give `EXPLAIN (ANALYZE)` for the four reads on the real tables.

### Early check (Tier A)
Points 1 to 7 and 10 with their tests; points 8 and 9 (screen, copy, export) follow. Commit the tests first and run them: record which fail, and how. Then the migration, then `report: fu-erase-assistants early check`, and stop.

Tests to commit first, in `packages/domain/tests/commands/assistants-erasure.test.ts` unless named, with EO's `erasure-support.ts` (`customer()`, `erase()`, `placesOf()`, `valuesOf()`). Run each of 1 to 6 **both ways**, by a request and by the clean-up. The right-hand column is read from the code, not run.

| | Test | Today |
|---|---|---|
| 1 | Facts with a consumer number, in a suggestion shadowed, proposed, approved, edited and executed: `placesOf()` finds the number nowhere | expected to fail, by b |
| 2 | A draft reply with a name in it, and the words a person changed it to, in the same states | expected to fail, by a |
| 3 | A typed message, a sent draft and a template with values: no words left; the row, template, status, times and sender as before | expected to fail, by c |
| 4 | A file's name is gone from `media_summary`; a voice note and a photo removed **after** the clean-up write none | expected to fail, by d |
| 5 | The audit rows of the run, the action and the item, and of an edit, hold "removed" and keep who, what and when | expected to fail, by e |
| 6 | An open suggestion is closed with no decision; the inbox and the chat still open; approving it is refused | expected to fail, by g |
| 7 | A shared customer: the asker's chat goes with its drafts and its trace; another person's chat, drafts, facts, trace and audit rows are byte for byte the same; what the handler chose to keep stays | expected to fail for the trace (f) and the words |
| 8 | A chat with no customer, reached by the number | expected to fail for the trace (f) |
| 9 | Every figure of promotion, demotion and the shares is equal before and after, and no reversal is recorded | expected to pass; it must still pass |
| 10 | A message still queued is not sent after the erasure | expected to pass; it must still pass |
| 11 | Two sessions: a run filed while the erasure or the clean-up holds the lead or chat, in both orders. Nothing of the person stands at the end | expected to fail, by point 7 |
| 12 | In `packages/db/tests/security`: each guard refuses any other key or column, a row not named, a name put back, and every role; no request role may run the new function | the new exceptions do not exist yet |
| 13 | The register: the names of point 10 are known, every action type is on the list, and the SQL's keys equal it | expected to fail |
| 14 | The copy shows a template's label and values (with point 9) | expected to fail |

`packages/db/tests/security/whatsapp.test.ts:387` ("refuses a change of its text") and `lead-anonymise.test.ts:909` must pass unchanged: neither names a scope. No other test was found that asserts our words stay. One that does changes by this slice's intent only when named in the report.

**Files owned:** `app.erase_assistant_words()`, the index, the insert trigger of point 7, `app.agent_actions_append_only()`, `app.drop_anonymised_agent_traces()`, `app.whatsapp_messages_guard()`, `app.whatsapp_media_summary_guard()`, and `app.whatsapp_expire_media()` and `app.drop_voice_note()` for the file's name only, in this slice's migrations; in `app.erase_privacy_subject()` and `app.anonymise_stale_leads()` **only** the statements on `agent_actions` and `whatsapp_messages`, the call and the count, restated from the latest text; the part `messages` of `app.privacy_export_records()`; `packages/db/src/schema/agents.ts` (the index); `auditInput` in `record-run.ts` and `inbox.ts`; the entries and names of point 10 in `packages/contracts/src/privacy`; `packages/domain/src/privacy/export.ts` (`messages`); `privacy-case-screen.tsx`, the emptied message in `whatsapp-thread.tsx`, and their keys in `en.json`; the new suite, the fixture rows in `packages/db/src/testing/privacy-subjects.ts`; the lines this makes untrue in SECURITY §5, DATABASE §4.1, §6 and §7, and `docs/data/`.

**Do not touch:** who a record belongs to (`app.privacy_shared_records()`, `app.privacy_erasure_items()`, the choices), the rest of the erasure definers, `app.erase_privacy_left()` and `erasure-support.ts` but to import it (EO); the questions the clean-up asks before it takes a customer, its window and its answer (JR); `app.audit_logs_append_only()` and `app.audit_blank()`; the promotion and demotion rules; `packages/domain/src/ai` but to import it; the purges and every period; the WhatsApp media job's switches; the public privacy notice (its words are the lawyer's). No permission is added, and `system:workers` gains none.

**Skills:** `supabase-postgres-best-practices` if the session lists it; `writing-guidelines` for point 8. `add-table` and `add-command` are not needed: no table and no command is added.

**Review checklist:**
- By data, both ways: a search of every text, list and JSON column of every table for each name, number, consumer number, file name and sentence planted, in our words and theirs, in every state of a suggestion.
- By data, the other side: on a shared customer, every row of the other people is the same before and after, their drafts and traces included; a request answered *Keep* keeps.
- The function never works by a customer's id, and takes nothing its caller did not pass. A chat and a lead of two different people on one customer do not pull each other in.
- What stays is enough: who, what, when, which template, which decision. Each figure of promotion, demotion, the shares and the Shadow reports is equal before and after.
- Each guard opens only for the named keys, only to empty, only for a row named in this transaction; `app.lead_anonymise_scope` is empty at the end; no request role may write it or run the function. Every function fixes its `search_path` and revokes from `public`.
- Nothing comes back: a run filed late, a photo or voice note removed later, a delivery report, a second try of a queued message, a second erasure of the same person.
- Erasure, clean-up, a run being recorded, an approval and a send, two at a time: no deadlock, and never half.
- The inbox, the chat, the Co-pilot's panel, the Shadow report and pack, and the assistants' settings open with emptied rows, without an error or an empty box.
- The audit trail holds no word of either kind, for old rows and new ones; `en.json`'s sentence about it is now true.
- The answer to the person says what was not searched, in plain words, with the days read from the defaults, and claims nothing the code does not do. It names no supplier and gives no legal reason nobody confirmed.
- The register fails on a new table, a new column of words and a new kind of suggestion: try each.
- The plans use the indexes named; a batch of the clean-up stays under JR's limit, with the figure in the report.
- No agent's file, prompt or eval set changed. No test was weakened; any that changed is named with its reason.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-erase-assistants <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-erase-assistants blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you (the queued slices).** Of the branches not merged on 23-12-2026, these redefine a function this slice restates:
- **Needs, on `main` first:** `fix/fu-erase-own`, which contains `fix/fu-joined-customers` (`app.erase_privacy_subject()`, `app.privacy_export_records()`, `PRIVACY_SHARED`, `erasure-support.ts`), then `fix/fu-joined-retention` (`app.anonymise_stale_leads()`, not built yet). Start from the text on `main` after both. If JR's build has already moved the clean-up's statements on `agent_actions` or `whatsapp_messages` elsewhere, put the call there.
- **`fix/fu-leave-cancel`** redefines `app.privacy_export_records()` as well: whichever merges second restates the other's change.
- No other branch redefines the four guards, the traces' trigger or the clean-up.

## Report

### 24-12-2026, the lead's answers

Every mark (lead to confirm) stands as recommended, the two sentences on the page with them. O1 to O5 hold nothing: O1 and O3 go to the lawyer's list, O2 to the opening of the accounts, O4 and O5 to the owner with the workshop's periods; until then the build does what the table says. Tier A, two reviews. The build opens when `fix/fu-erase-own` and `fix/fu-joined-retention` have reported their preparation.

### 25-12-2026, the lead: the build opens

`fix/fu-joined-retention` has reported its fixes (3e3fa4685) and `fix/fu-erase-own` its own (090a9e74d); both are in their last check. **Build now, on both:** merge `origin/main`, then the erasure, then the retention, and write every function they and you redefine from the text that stands after those merges. What the two checks still change is taken in before `done`. R5 of the retention's review (drafts, and the texts we sent on WhatsApp, which go with the customer at 24 months, the lead's decision of 24-12-2026) is built here. The owner's rule stands beside it: WhatsApp files go at 24 months.

One thing above all: the erasure asked for and the nightly clean-up empty the same list from **one** place, so the next thing somebody adds cannot be in one and not in the other. `report: fu-erase-assistants early check` with the definers and their tests first.

### 25-12-2026, seat 8: early check

Ran in the cloud, on `fix/fu-erase-own` (`bebcbaa22`) and `fix/fu-joined-retention` (`db5edd482`), with `main` at #493.

**Built.** One function, `app.erase_assistant_words()`, empties what the assistants wrote and what was said on WhatsApp. `app.erase_privacy_subject()` and `app.anonymise_stale_leads()` each call it once and hold no list of their own. The four guards open only to empty, only for a row named in the transaction. Two triggers refuse a suggestion, and leave out a trace, about records already gone. The audit trail no longer takes the words (`record-run.ts`, `inbox.ts`). The person's copy shows a template's label and values. The case page says what was not searched; an emptied message says so.

**One place, shown.** `two-ways.test.ts` reads both functions' SQL. Given a new column or a new table in only one of the two, it fails and names it; given it in the one function, it passes.

**Not reached: the brief's test 8, a chat with no customer.** It was written, and failed after the migration as before it. A chat with no customer may hold no `contact_phone_id` (`whatsapp_threads_customer_check`), and the erasure looks for chats by that column only, so it neither erases such a chat nor names it as what may be theirs. The person's number, their words and ours, and the suggestion and trace on it stay. Who a chat belongs to is the erasure slice's to say, so nothing was built for it. The test in its place covers a chat of the person's number on **another** customer, which does go; it is not the brief's test 8, and it has not been run on the code before.

**Seen to fail on the code before:** `assistants-erasure.test.ts` 24 of 32 (the 8 others passed there); `two-ways.test.ts` 4; the edit case of `agents.test.ts`. **Not seen to fail there:** `assistant-words.test.ts` (12 cases), whose fixture stopped before any case ran, twice.

**After the migration** (at the first form of it, before the parents were taken in again): `assistants-erasure`, `shared-erasure`, `privacy`, the retention, concierge, inbox and agents' suites of `@shakti/domain`, 801 passed, 1 failed; `assistant-words` with the registers, 26 passed, 2 failed. The three are mended in the text and **not run again**:
- the summary's guard let a message with no summary take one that held only a name: the migration was wrong, and is mended;
- `assistant-words` counted three messages where its fixture has four;
- `joined-retention.test.ts` (that slice's) compares the two ways' files. An erasure now sends a file deleted before back to the sweep for its last digits, so the test runs the sweep first and also compares what the checks found. Changed by this slice's intent; nothing it asserted is gone.

The web suites were not run: the migration had been edited, and they refuse a database that does not match. Unit tests: contracts 392, db 249, domain 4,557, web 3,720 passed, 1 skipped. Lint: 8 errors in four files of `contracts`, `db` and `domain`, mended with `--fix` on those files; `apps/web` clean. All of this was before the merge; typecheck after it waits for the lock.

**Changed that the brief does not list:** `app.in_lead_anonymise_scope()` compares as a uuid, so it reads an index: a clean-up of 250 customers took 15.7 to 16.9 s before that and 9.2 s after. `LEAD_RETENTION_BATCH` is 75, not 250: 225 customers, the most a batch of joined customers may reach, take 8.2 s (made-up rows, 60 messages and 10 suggestions each).

**Lines for the slices beside this one** (compared body by body with the latest earlier text, after the last merge):

| Body | Its text before | Out / in | Also changed by |
|---|---|---|---|
| `app.erase_privacy_subject()` | the erasure | 14 / 12 | `fix/fu-lead-asker` |
| `app.privacy_export_records()` | the erasure | 0 / 7 | `fix/fu-lead-asker`; `fix/fu-field-server` (one line, attendance's `withinSite`) |
| `app.anonymise_stale_leads()` | the retention | 15 / 5 | nobody found |
| `app.whatsapp_messages_guard()` | `main` | 11 / 4 | nobody found |
| `app.drop_anonymised_agent_traces()` | `main` | 3 / 8 | nobody found |
| `app.drop_voice_note()`, `app.whatsapp_expire_media()` | `main` | 2 / 5, 3 / 4 | nobody found |
| `app.agent_actions_append_only()`, `app.whatsapp_media_summary_guard()` | `main` | 3 / 3, 1 / 3 | nobody found |
| `app.whatsapp_claim_send()` | `main` | 0 / 2 | `fix/fu-told-whatsapp`, which writes it anew |
| `app.in_lead_anonymise_scope()` | `main` | 1 / 2 | nobody found |

**At the merge with `fix/fu-told-whatsapp`:** its `app.whatsapp_claim_send()` does not ask whether the chat still has a number. If its text lands after this slice's, a waiting answer to a STOP is taken to be sent after the person was erased, and Git shows no conflict. Whoever merges second keeps its text and adds `t.wa_id is not null` for every kind of message; `assistant-words.test.ts` ("a message still waiting is not taken to be sent, not even the answer to a STOP") is written to fail without it.

"Nobody found" is a search of the new migrations of every branch on GitHub not yet on `main`, 25-12-2026. `feat/vs-areas` holds the erasure's own text, unchanged.

New: `app.assistant_word_keys()`, `app.erase_assistant_words()`, `app.records_gone()`, `app.agent_actions_refuse_gone()`, `app.agent_run_traces_skip_gone()`. This slice does not touch `app.privacy_shared_records()`. The two test mends `fix/fu-lead-asker` found in the erasure's tests stand here too.

**Questions for the lead.**
1. The chat with no customer: who builds it, and does it go, or is it asked about?
2. The brief's words "files, theirs and ours" are not used: a quote's PDF sent on WhatsApp is kept, so the dialog says the messages go, theirs and ours, and the files they sent.
3. The answer written to the person does not carry the paragraph on what was not searched; only the case page does, and not for staff.

### 25-12-2026, the lead: the early check is answered, go on

Approved as it stands: the one function, the guards that only empty, the smaller batch, `two-ways.test.ts`. The three mends that were not run again come first.

1. **The chat with no customer is this slice's.** It is found by the person's numbers as they stand before they go. Where nobody else on record has that number, the chat goes with its messages, both ways, its files, suggestions and traces. Where somebody else has it too (a family's phone), it is asked about, as the case's other records that may be somebody else's are, and a chat kept says so in the answer. The brief's test 8, and one for the shared number; the clean-up at 24 months treats such a chat by its own last message, and only while no customer has the number. If `privacy_request_items` has no kind for a chat, add it, with the erasure's own words on the page.
2. **Your words are right:** the messages go, theirs and ours, and the files they sent; a paper of an order or a quote that is kept is named as kept.
3. **The answer to the person carries the paragraph** on what was not searched, for a customer's person and for staff alike, since a note or a suggestion may name either; the case page shows the same text, from one place.

At the merge with `fix/fu-told-whatsapp` the line you name is in the lead's list. `fix/fu-erase-own` is as good as on `main` (#494); its last mend changes `app.erase_privacy_subject()` once more (a kept note keeps its row of the trail): take it in before `done`. Then `report: fu-erase-assistants done`; two reviews follow.

### 25-12-2026, seat 8: the lead's answers built (lane 1105)

On `fix/fu-joined-retention` (`fba001366`), which holds `main` with #494: the erasure's last mend is in.

**The chat with no customer.** `app.privacy_unmatched_chats()` finds the chats with no customer on the person's numbers, before the numbers go. Nobody else on record has the number: the chat goes, with its messages both ways, files, suggestions and traces. Somebody has: it is one of the records asked about, kind `chat`, which `privacy_request_items` already had; kept, the answer to the person says so. `app.privacy_erasure_items()` has one `union all` more and `app.erase_privacy_subject()` one condition more; the rest is in functions of its own. The page has words for it: with nobody else on the customers it no longer says that other people are on the same customer, and the chat's line says that it is on no customer and that someone else has the number.

**At the clean-up.** `app.anonymise_stale_chats()` runs with a company's last batch, at most 100 chats a night: nobody wrote in it for 24 months, neither side, and no person on record has the number. It calls `app.erase_assistant_words()` and `app.retention_papers()`. A chat that fails is recorded (`chats-anonymise`) and the others go on. The dry run counts them.

**The answer to the person** ends with the paragraph on what was not searched, for customers and staff, from the key the page shows (`erasure.notSearched`). It had to be true in both places, so it is worded anew: "We don't search free text for a name. A note or a suggestion about another customer may still hold it. So may a question a staff member asked the assistant, which is removed 90 days after it was last used." Too long an answer leaves out kept lines, never this. "On the same customer" is gone from the reason for a kept record: of such a chat it was untrue.

**Kept papers.** The dialog adds: "The paper of an order or a quote we keep stays."

**For the lead.**
1. **The clash with `fix/fu-told-whatsapp` is under a test, and seen.** With that branch's own `app.whatsapp_claim_send()` put in place, "a message still waiting is not taken to be sent, not even the answer to a STOP" (`assistant-words.test.ts`) fails: the answer to a STOP is taken. With `t.wa_id is not null` added to it, the test passes.
2. **Other slices' files changed here.** `joined-retention.test.ts` (`fix/fu-joined-retention`): line 574 and lines 589 and 590, the counts of chats in what a batch answers; lines 1048 to 1053, the sweep before the two ways are compared. `shared-erasure.test.ts` line 1504 and `command-inputs.ts`, the two mends of the erasure's tests.
3. **A person's copy does not hold a chat with no customer**, though an erasure now takes it. The copy looks for chats by the phone record, as the erasure did. Not built: no answer asked for it. Should it be, and by whom?
4. `fix/fu-lead-asker` also writes `app.privacy_erasure_items()`: the lines to add there are the four of the `union all`.

**Seen to fail on the code before** (a new database without this slice's migration): `assistants-erasure.test.ts` 28 of 36, the brief's test 8 as written, the shared number both ways and the clean-up of such a chat among them; `assistant-words.test.ts` 9 of 12 and `two-ways.test.ts` 5 of 6. The others are what must hold on both.

**Checks** (each through the lock; the suites on 54331):

| Check | On | Result |
|---|---|---|
| typecheck of contracts, db, domain, web | `88bb86e90` | clean |
| `pnpm lint`, whole repository | `88bb86e90` | clean |
| unit tests | `88bb86e90` | contracts 392, db 249, domain 4,563, web 3,807 passed and 1 skipped |
| `copy-lint`, `format:check` | `88bb86e90` | clean |
| `pnpm build`, `js-budget` | `88bb86e90` | passed; `/admin/privacy/[id]` 187.4 of 189 kB, `/customers/[accountId]` 192.5 of 193, `/inbox` 192.0 of 193 |
| web suites touched (11 files) | `fb0baef7e` | 133 passed |
| db suites touched (14 files) | `fb0baef7e` | 768 passed, 1 failed: the register of shared writes, since mended; that file run again on `88bb86e90`, 126 passed |
| domain suites touched (35 files) | `fb0baef7e` | 836 passed, 3 failed: two expectations of new tests, one count that met rows left by the run on the code before |
| `assistants-erasure.test.ts` | `88bb86e90` | 35 passed, 1 failed: it looked for the number where a living customer has it on record; mended since, **not run again** |

`joined-retention.test.ts` is mended and **not run again** either: this database holds rows of its failed run. Both run in the whole suite.

**Cost** (made-up rows). A clean-up of 225 customers, the most a batch may reach: 8.6 s. 100 chats of five messages, of 10,000 due: 0.3 s. Choosing them: 20 ms, by reading the chats of the company once a night. The chats on a person's numbers, among 20,000: 0.15 ms by `whatsapp_threads_wa_idx`.

**Not run:** the whole `pnpm test:security`; the journeys, among them a new one of a chat on a phone two people have (`privacy.spec.ts`), so no picture of a new state has been looked at.

### 25-12-2026, seat 8: done (lane 1105)

**For the lead, first.**
1. **Question: a person's copy leaves out a chat with no customer**, though an erasure now takes it. The copy looks for chats by the phone record. Should it hold it, and which slice builds that?
2. **Question: who joins `fix/fu-lead-asker` and this one?** Both write `app.privacy_erasure_items()` and `app.erase_privacy_subject()`. The one that merges second carries the other's lines: from here, the four of the `union all` in the first and one condition of `v_threads` in the second. `fix/fu-field-server` changes one line of `app.privacy_export_records()`.
3. **Other slices' test files changed here:** `packages/domain/tests/commands/joined-retention.test.ts` lines 574, 589 and 590, and 1048 to 1053; `packages/domain/tests/commands/shared-erasure.test.ts` lines 1504 and 1506; `apps/web/tests/lead-anonymise.test.ts` lines 202 and 203. The mend of `packages/domain/tests/security/command-inputs.ts` reached `main` with #494.
4. **The clash with `fix/fu-told-whatsapp`:** its own `app.whatsapp_claim_send()` sends a message of an erased chat again, the answer to a STOP too. "a message still waiting is not taken to be sent, not even the answer to a STOP" (`assistant-words.test.ts`) was seen to fail with it, and to pass once `t.wa_id is not null` is added.
5. **Two pages near their limit.** `/customers/[accountId]` 192.5 of 193 kB, was 192.4: this slice added one line of text in the chat (`wordsErased` in `whatsapp-thread.tsx`). `/inbox` 192.0 of 193. The page of a case has 187.4 of 189. No limit was raised.
6. `main` has moved since (#492): it merges without a conflict and brings no migration. It is not taken in here: the runs below are on `main` with #494.

**Mended in this round, tests only.** Two new journeys failed on their first run, in all three projects: one looked for the paragraph in its older words, one found a text twice (the second is the choice's label for a screen reader). One case of `assistant-words.test.ts` failed in the whole suite: it compared rows with equal times in no fixed order. Nothing of the app or the migration changed.

**Checks** (each through the lock):

| Check | On | Result |
|---|---|---|
| `pnpm build`, `js-budget` | `be24a6dca` | passed; every page within its limit |
| `pnpm test:security`, db, on 54333 | `be24a6dca` | 4,009 passed, 1 failed, mended; its file again on `69e71d2ca`: 12 passed |
| the same, domain | `69e71d2ca` | 221 files, 4,037 passed |
| the same, web | `69e71d2ca` | 85 files, 1,029 passed, 3 skipped (they need the real reader of scanned papers, off here) |
| journeys `privacy`, `messages`, `customers`, `whatsapp-quotes`, `concierge` on 54331, in desktop light, desktop dark and phone | `be24a6dca` | 64 passed and 2 failed in each, both in `privacy.spec.ts` |
| journeys `privacy`, the same three | `a90c89c4d` | 41 passed in each, with the sign-ins, none on a second try |
| lint of the two files mended, typecheck of db | `69e71d2ca` | clean |
| typecheck of web, `format:check` | the last commit | clean |

The failure in the db part stopped `pnpm test:security` there, so the domain and web suites ran by themselves on the same database, after it. The whole-repository lint, the unit tests and `copy-lint` are of `88bb86e90` (the entry above); since then only test files, journeys and documents changed.

**Pictures looked at**, not compared with the baselines: a case erased, in desktop light, desktop dark and phone; the chat on a shared phone, in desktop dark and phone; the drafted answer and the dialog before erasing, in desktop light and phone; the choices and a case that can be finished, in desktop light; a case that waits for an order, in phone; the customer's page with the erased words, in all three.

**For the prep:** two new pictures, `privacy-chat-same-number` and `privacy-answer-draft`; `privacy-erased` and `privacy-erase-dialog` changed, and `privacy-can-finish` and `privacy-waits-for-order` hold the new paragraph. The drafted answer names other cases of the same person, so it is made on a fresh database.

**Not run:** the journeys of the other screens; the Linux baselines.

### 25-12-2026, the lead: the two questions

1. **Yes, the copy holds what an erasure takes,** and this slice builds it: a chat with no customer that is only on the person's number is in their copy, by the same rule and the same helper as the erasure's; one that more than one person may have written in is named to whoever handles the case and stays out until they say it is this person's. One test holds the two lists against each other: whatever `app.erase_privacy_subject()` takes from a person stands in `app.privacy_export_records()`, or in a list here with why not.
2. **`fix/fu-lead-asker` merges first, and you join it here:** both are yours. The four of the `union all` and the condition of `v_threads` go onto its text. `fix/fu-field-server`'s one line comes at its own join.
3. **`fix/fu-told-whatsapp`** takes `t.wa_id is not null` at its join; noted, and the test here holds it.
4. The page limits stand; a line of 0.1 kB is fine.

Seats 7 and 15 review it as it stands; point 1 and what they find is one round after both.

### 25-12-2026, the lead: both reviews, ruled

**All of R1-1 and R1-3 to R1-6, and R2-1 to R2-5 and R2-8, before the merge,** each with the test that fails without it; R1-2 is closed by `fix/fu-files-certain`, whose join holds a test of it. With them the person's copy (the word above).
- **R2-1:** the claim reads the chat again after it holds the message, so nothing goes out after the commit. Held by the real worker beside a real erasure.
- **R2-2:** one order of locks for both, the chat before the item.
- **R2-3:** the provider's ids of an erased chat become digests, in both tables, and a late receipt still finds its message by the digest. The register (`coverage.ts`) says what such an id holds. Look for the same in every other id a provider gives us (calls, lead forms, mail) and list them in the report.
- **R2-8 and R2-4:** chosen once, locked, looked at once more; whatever changed meanwhile is named in the case and never silently kept.
- **R2-6 is asked of the owner:** built so that it can be either: a number that said STOP may be kept as a digest for that alone, behind one setting in `WORKSHOP_DEFAULTS`, off until the answer. **R2-7** likewise waits for the owner's answer on the legal hold.

Then the join with `fix/fu-lead-asker` (both yours; its bodies first, this slice's lines onto them), then `origin/join/two` (the retention's two migrations stand there as 0488 and 0489: this branch's own copies fall away), then the whole checks and `report: fu-erase-assistants ready`. Seat 15 looks at R2-1, R2-2 and R2-8 once more.

### 25-12-2026, 15:35, the lead: review 2's last finding

**R2-9 belongs to this round (lane 1147):** one test each for the eight faults seat 15 lists; the two locks first, then the company's border. Each is seen red once with its fault put in, as seat 15 did it, and the report says so. The other rulings on R2-1 to R2-8 stand as they were; R2-6 and R2-7 are with the owner and hold nothing up.

At the merge: of the retention's two migrations only the pair on `main` stays (they came with #496); this branch's own copies fall away. `fix/fu-files-certain` is built and comes before or after this one: no function in common, only the numbers.

### 25-12-2026, 15:50, the lead: the owner has answered R2-6 and R2-7

- **R2-6: yes.** A number that wrote STOP stays blocked after its customer is erased or cleared, kept only as a **keyed** digest that serves this one question. A plain hash of a ten-digit number is read back in seconds, so the key is a secret of the app, never in the database beside it; if one of the existing keyed digests of a number does it, use that one and say which. It holds the digest, the company or the group it was said to, and the day, nothing else; no person's screen and no agent reads it. Every way a number comes in or a message goes out asks it (an import, an enquiry, a call, a typed number, the send itself), and whoever types the number is told it may not be written to, without being told whose it was. A person who writes START, or gives consent again by the way that exists today, is taken off it. The register of what is kept (`coverage.ts`) and the privacy words name it. It belongs to this branch; if it makes the round longer than half a day, say so and it goes to a branch of its own.
- **R2-7:** a hold stops every automatic clean-up and never an asked-for erasure. That is `fix/fu-hold-stops`, not this branch.

### 25-12-2026, seat 7: the review findings, before the joins (lane 1147)

Ran in the cloud, on 54331, Opus 5.6 at high; skill loaded: `add-command`. **It needs a fresh database next:** see "Checks".

**For the lead, first.**
1. **R2-6 is not built here, and why.** The switched-off version is taken out again, since it kept its key in a table of the database, which your answer rules out. Until R2-6 is built, a STOP goes with its number, as on `main`. What it needs is below; I ask for a branch of its own.
2. **There is no START today.** The chat knows the words for stop, a person and a status; nobody who writes START is taken off anything. The way back that exists is a recorded WhatsApp consent. Your answer names START, so it is new work.
3. **Three things a person's copy does not hold** though the erasure takes them: call recordings and their transcripts; what is told to a chat said to be somebody else's; and a chat *tied to a customer* on a shared number, which is only counted as left out, not named to the handler (your word spoke of chats with no customer). The register gives `no_personal_value` as the reason for recordings and for `idempotency_keys`, which is not true of either. For the owner and the lawyer.
4. **A Co-pilot brief about a lead that stays,** which read the erased person's chat, keeps its own wording; its trace goes.
5. **`packages/domain/src/ai` was touched** (`copilot/`), against the brief: R1-1's ruling needs it. No file of `EVAL_PATHS` is.
6. **The page of a case has 188.8 of 189 kB,** was 187.4; `fix/fu-lead-asker` adds a list to the same page, so measure it after the join. `/customers/[accountId]` 192.5 of 193, `/inbox` 192.0 of 193. No limit was raised.

**What was mended,** each with a test seen to fail without it:

| | How | Held by |
|---|---|---|
| R1-1 | what an assistant made of the person's own call goes with the call (suggestions, trace, summary), though the lead stays; `agent_runs` names its chat and call, `provider_calls.erased_at` marks the call, and what is filed later is refused | `erased-calls.test.ts`, `assistants-erasure.test.ts` |
| R1-3 | a delivery seen before, whose chat was emptied, is finished and makes nobody | `apps/web/tests/erased-chats.test.ts` |
| R1-4, R1-5, R1-6 | the document's row; the seed takes numbers in use alone; an emptied chat says "This file was erased." and no longer that the customer stopped | R1-6: `whatsapp-thread.test.tsx`. The other two have no test |
| R2-1 | the claim holds the chat, then reads it again; an erasure waits while a message is on its way (`privacy_message_on_its_way`, two minutes at most) | the real worker beside a real erasure, `erased-chats.test.ts` |
| R2-2 | one order for all: the chat before the item | `shared-erasure.test.ts`, each asking first |
| R2-3 | WhatsApp's ids of an emptied chat are digests in both tables; a repeat and a late receipt find their message | `erased-chats.test.ts`, `assistant-words.test.ts` |
| R2-4, R2-8 | what is the asker's is written down once, held, and looked at once more; what changed meanwhile is told as kept | `shared-erasure.test.ts` |
| R2-5 | the two definers of the night asked by every role, for another company, a short period and a limit outside 1 to 500 | `lead-anonymise.test.ts` |
| R2-9 | the eight faults, below | `assistants-erasure.test.ts`, `shared-erasure.test.ts` |
| The copy | a chat with no customer on a number that is theirs alone is in it, by the erasure's own helper; one on a number others have too is named to the handler and left out until they say so (`privacy.request.copy_chat.choose`); a new message asks again | `copy-and-erasure.test.ts`, `copy-chats.test.tsx`, `pages.test.tsx`, `privacy-items.test.ts` |

**R2-9, each fault put into the database once and seen red:** `app.records_gone()` not holding the chat; not holding the lead; `app.stale_chats()` without the company; without the limit; `app.anonymise_stale_chats()` not looking again; waiting for a chat in use; not counting a failure; `app.erase_privacy_subject()` not holding the chats. The last was seen by the two cases of R2-2 that already stood; the other seven by five new cases.

**The copy against the erasure.** `PRIVACY_TAKEN` (`packages/contracts/src/privacy/copy-and-erasure.ts`) says of every column the erasure changes where the copy holds it, or why not; the test compares every public table before and after a real erasure with the copy. Left out: how sure and why a paper's reader was, and its state; what kind of worker filed a paper; the file's own name; `opportunities.campaign_json`; what was said when a choice was made; the place of an offered visit in its list; a button's payload, the summary of a photo and the message id of WhatsApp. The tables the register leaves out whole: `agent_actions`, `agent_run_traces`, `audit_logs`, `copilot_notes`, `import_rows`, `inbox_items`, `notifications`, `provider_calls`, `voice_commands`.

**Every other id a provider gives us** (R2-3):
- `webhook_inbox.provider_event_id`: the row 90 days, its payload 30;
- `provider_calls.provider_call_sid`: emptied with the call; a lead form's id: kept only as the hash of an idempotency key; campaign ids in `opportunities.campaign_json`: emptied;
- `ingest_sources.external_id`, `entity_channels.provider_ref`: the company's own;
- the send worker's answer to the queue (`providerMessageId`) still holds WhatsApp's id, with the number in it, as long as the queue keeps answers; the key-value store's key of a one-time code holds the chat's number (`acceptance-code.ts`), and `copilot:answer:<id>` an answer for an hour;
- mail: we keep no id of it.

**What R2-6 needs.** None of the keyed digests that exist does it: they sign webhooks, a quote's button, a one-time code and a sync cursor, each bound to its own message, and none is of a number alone. So:
- one secret of the app (`turbo.json`, `.env.example`, `hosted-secrets.ts`, `productionConfigProblems()`, DEPLOY and the stack's secret), and what happens to the list when it is changed: it cannot be made again;
- one table of digest, company or group, and day, that no person's screen and no agent reads; an erasure and both rounds of the night are handed the digests by the app, since the database cannot make them, and pass by a stopped number whose digest is missing;
- every way in asks it and marks the number as stopped there, after which the send checks of today hold it: the enquiry form and ingest, the import, a typed lead or person, a call, a WhatsApp message; the sentence for whoever types it;
- START as a word of the chat, and consent, both taking it off; the register and the privacy words.

About one and a half hours of a seat with its suites, judged by this round, which took about four; the review is on top. It is not short, and it writes to every way a number comes in, so it is better after the joins. **To settle first:** a STOP holds in every company today, so I would keep the digest for the group; and whether a call to such a number is stopped too, or WhatsApp alone.

**Decisions taken here:** a message refused after an erasure is settled as `refused` with `opted_out`; a copy already made keeps what it held; another company's chat belongs to that company's own case; `agent_runs` and `provider_calls.erased_at` do not count as contact with a customer. Late recordings and photos are closed by `fix/fu-files-certain`.

**At the joins.** `fix/fu-lead-asker`: its three bodies first, this slice's lines onto them; `listPrivacyLeftOut`, its input and the `told` place on the page have its names already. `fix/fu-told-whatsapp`: its `app.whatsapp_claim_send()` must hold the chat first and ask `wa_id is not null`, and its `app.whatsapp_record_send()` keep the digest line.

**Checks** (each through the lock):

| Check | On | Result |
|---|---|---|
| typecheck of contracts, db, domain, web | `a7e0c0cb0` | clean |
| lint of contracts, db, web, folder by folder | `9302729a9`; db again, and the two folders of the page, on `a7e0c0cb0` | clean |
| lint of domain | `7b564bc8e`, the two test files changed since on `a7e0c0cb0` | clean |
| unit tests | `7b564bc8e` | db 249, domain 4,563, web 3,817 passed (1 skipped), contracts passed; the page's folders again on `a7e0c0cb0`: 78 |
| `copy-lint`, `format:check`, `db:generate` | `7b564bc8e` | clean; no schema change |
| `pnpm build`, `js-budget` | `a7e0c0cb0` | passed, after the choice on the case's page was made the only part of it that runs in the browser: 190.8 kB before |
| security suite, web, whole | `7b564bc8e` | 86 files, 1,038 passed, 3 skipped |
| the same, db, whole | `7b564bc8e` | **failed**: 15 files. Two cases of `retention-contact` were this slice's and are mended |
| the same, domain, whole | `7b564bc8e` | **failed**: 18 cases, 7 files that did not begin. One, `customer-merge-coverage`, was this slice's and is mended |
| this slice's files and their neighbours | `a7e0c0cb0` | db, 8 files, 470 passed; domain, 11 files, 443 passed, 2 failed on what the database holds |

**The whole db and domain suites are not verified.** I stopped the db suite part way to mend lint, which left the shared fixture's rows behind; the other failures are that fixture, which can then not be cleared, or counts and lists that expect a database not yet used (382 open inbox items of earlier runs). I read each error and they fit, but only a fresh database proves it.

`EXPLAIN (ANALYZE)` with 60,000 more chats: the chats of a person's numbers 0.04 ms by `whatsapp_threads_wa_idx` and `contact_phones_contact_e164_unique`; `app.privacy_copy_chats_on()` 0.8 ms.

**Not run:** the journeys, among them the new one of `privacy.spec.ts` ("leaves a chat on a phone somebody else has too out of the copy until it is marked as theirs"); the two migrations on an empty database in their present form; the Linux baselines. New pictures: `privacy-copy-chat`, besides `privacy-chat-same-number` and `privacy-answer-draft`. `check-doc-links.py` finds one bad link, in `fu-label-files.md`, not of this slice.

**Next, on a fresh database:** `pnpm db:migrate` and `pnpm db:seed`, the whole `pnpm test:security`, then the journeys `privacy`, `messages` and `customers`.

### 25-12-2026, 17:46, the lead: read; the last step, and the STOP on a branch of its own

Every finding answered by its own way of being found, and what is not built said first. Thank you, seat 7.

1. **R2-6 goes to `fix/fu-stop-kept`,** as you ask, after the joins; your list is its brief. Settled: the digest is **the group's**, since a STOP holds in every company today; it stops **WhatsApp alone**, as a STOP does today (calls go by the do-not-disturb check and consent); START, or consent recorded again, takes it off.
2. **The three things the copy does not hold** (recordings and transcripts, what is told to a chat said to be another's, a customer's chat on a shared number): I put them to the owner. Until the answer, the register's reason says the truth: mend `no_personal_value` for recordings and `idempotency_keys` here.
3. **The two tests that are missing** (R1-4, R1-5): one each, small.
4. **The join:** take `origin/join/two` (`d49054674` or later) in by one merge commit. I tried it: one test file and three documents clash. The retention's two migrations are there already; yours move behind its last, and every function they redefine is compared with the latest there (`app.on_staff()` never undone). Then a fresh database of your own slot (`fresh-db.sh`), the whole suites and the journeys of privacy, WhatsApp and the inbox. `report: fu-erase-assistants ready` starts seat 15's last look; I join it after.

### 25-12-2026, seat 7: the join with `origin/join/two`, before its database (lane 1182)

Cloud, slot 54331. Built and checked at `0e1b8bee0`. **No suite on the database and no journey has run on the joined tree:** the slot's journal holds the migrations under their old numbers. The checks below need no database.

**The two points of 17:46** (`b9443e8d4`). The register says why a copy holds no recording and no transcript (`own_words_undecided`) and why `idempotency_keys` holds words for a time (`short_lived_repeat`). R1-4 and R1-5 have a test each, both seen to fail without their mend. Naming a customer's chat on a shared number is with the owner: nothing was built.

**Three merge commits, not one.** `7fb25033f` took `a680914ec`. While its checks ran, `join/two` took Calling, Converting, Messages and a lead's own page, the pages these journeys walk, so `c7bbea4b1` took `ccf86e5b8` before the empty database is spent; and `0e1b8bee0` took `683777d47`, which mends the suites after the leads. The retention's two copies fell away (byte for byte 0488 and 0489 there). This slice's two are now `0512` and `0513`, with later journal times; `db:generate` finds nothing.

**What mine redefine, against the latest text in `join/two`:**

| Last written there in | What | Carried over |
|---|---|---|
| 0504 | `app.privacy_export_records()` | one change, taken in: `withinSite` is empty for a check-in at a job with no site |
| 0489 | `app.anonymise_stale_leads()` | nothing: the text mine was built on |
| 0478 | `app.erase_privacy_subject()`, `app.privacy_erasure_items()` | nothing |
| 0477 | the check `privacy_request_items_choice_check` | nothing |
| 0432 | `app.drop_voice_note()` | nothing |
| 0323 | `app.drop_anonymised_agent_traces()` | nothing |
| 0321 | `app.agent_actions_append_only()` | nothing |
| 0222 | `app.whatsapp_media_summary_guard()`, `app.whatsapp_expire_media()` | nothing |
| 0188 | `app.whatsapp_messages_guard()`, `app.whatsapp_claim_send()` | nothing |
| 0183 | `app.whatsapp_record_send()`, `app.whatsapp_record_status()` | nothing |
| 0142 | `app.in_lead_anonymise_scope()` | nothing |

Every other function of mine is new, and nobody else has one of its name. No policy is redefined. `app.on_staff()` is written by 0480 alone. `fix/fu-told-whatsapp`, `fix/fu-files-certain`, `fix/fu-lead-asker` and `fix/fu-stop-kept` are not in: the claim of `fu-told-whatsapp` is still to be compared when it comes.

**What the areas brought that could hold a person's words.** Read as a diff: tables, notices, events, workers and commands; of the queries, the inbox's and the chats'. No new table. The new columns hold ids and days, the new events ids, times and ids of people, the new notices ids. `app.close_routed_work()` takes the lead before the item, as the erasure does. Nothing had to join the lists but the two points below.

**The join found four things, mended:**
1. `seen` is a new key of two kinds of suggestion (`crm.opportunity.assign`, `documents.request.create`). `ASSISTANT_WORDS` names it as a code: it holds an id and keys of papers.
2. **A choice about a chat could stand for a message nobody had read** (`privacy.request.copy_chat.choose`). The choice was saved for the chat as it stood at the press, so a message that came after the page was opened, which may be another person's, went into the copy. The press now sends when the last message shown came, and is refused with "The last message" when another came since (`7aee33b00`). `privacy.request.item.choose` stays on the list of the safe ones, as `join/two` has it: the erasure itself is held to what its page showed.
3. A chat open on somebody's screen reads itself again now. The earlier pages stayed, with their words, after an erasure; they go when the number does.
4. The new list of chats said of an erased message that the customer sent a file. It says that the words were erased (`d9f8fd5a7`).

The erased chat's sentences (words and files erased, no "stopped messages") were carried into the new chat screen, with their tests.

| Check, all on `0e1b8bee0` | Result |
|---|---|
| Typecheck, every workspace | passed |
| Unit tests | contracts 404, db 259, domain 4,911, web 5,444 (1 skipped), ui 309 |
| Lint of contracts, db, domain and web; copy lint; format | clean |
| Build, page weights | passed; the case page 188.7 of 189, `/inbox` 193.0 of 193, `/messages` 189.6 of 195, a customer 190.7 of 193 |
| `db:generate`, `db:docs` | nothing to migrate, no change |

**Not this slice's, for the lead:**
- `/inbox` stands at its limit.
- Other entries of the register still say `no_personal_value` though they hold names or words for a time: `webhook_inbox` (30 days), `package_label_sheet`, and the printed quote, proforma and challan. Only the two asked for were changed.
- On a customer others share, a call, a note or a task that nobody can place is counted as left out and not named, as the chat is: the same question, with the owner.

**Until `fix/fu-stop-kept`, a STOP goes with its number:** a number erased or cleaned that comes back in an import may be written to again.

**Next, on an empty database:** the whole suite, first and alone (`pnpm exec turbo run test:security --concurrency=1 --continue=always`); then, on a seeded one, the journeys `privacy`, `messages`, the inbox and `customers`.

### 25-12-2026, seat 7: the whole suite on the joined tree (lane 1182)

Cloud, 54331, empty before it. One run, alone (14:18 to 15:06 UTC), on `b821af7ca`, whose code is `0e1b8bee0`. The tree is frozen there: `join/two` from `48dc4ad91` on is not in.

| Suite | Files | Tests |
|---|---|---|
| db | 132 passed | 4,088 passed |
| domain | 256 passed, 2 failed | 5,157 passed, **2 failed** |
| web | 93 passed | 1,127 passed, 3 skipped |

**The run is not green.** The two:
1. `joined-retention.test.ts`, "writes one audit row for each…": **mine, in the test alone.** `retention-contact.test.ts` leaves a chat of company 1 on no customer, dated 2001. The clean-up counts it as due, rightly; my count said none was. Seen to fail again with those two files in that order. The test now lets the chats that are due go first (`bc5aa305c`), and passes in the same order, and once more after it.
2. `reader-parity.test.ts`, "refuses loadCustomerHolder on the reader pool…": **not this slice's.** The refusal is right (`permission denied for function enquiry_holder`); the test expects the code `42501`. `join/two` mends the sentence in `ae6dfae50`, which this tree does not hold, so it fails here until the lead joins. Left as it is.

After the mend `retention-contact` (69) and `joined-retention` (49) pass by file; no second whole run, and no journey yet.

## Review

### Review 1, places and people (seat 7)

On `5d9ca708d` (the code of `f4e606592`), on the slot's local Postgres (54332), with made-up people. "Confirmed" was tried there with the commands and workers as they run, the model and the store replaced by stand-ins; "read" was not run.

**Verdict: not yet.** In first: R1-1. With it, in the round after both reviews: R1-3, and the person's copy with the chats of no customer, as the lead has asked. The joins with `fix/fu-lead-asker` and `fix/fu-told-whatsapp` go by the list below. R1-2 needs `fix/fu-files-certain`, not this slice. The rest can follow.

**First, for the merge** (compared by `git merge-tree` and body by body; read, not merged):
1. **`main` (`f89d5d880`) redefines nothing of this slice's.** It has no migration after 0478 and no change of an `app.` function since the base `dc077ccf3`; it merges with no conflict. Nothing is dropped there.
2. **`fix/fu-lead-asker` is where a merge drops something, and Git shows no conflict in the SQL.** Its 0480 writes `app.erase_privacy_subject()`, `app.privacy_erasure_items()` and `app.privacy_export_records()` anew, as 0481 here does. 0481 moved behind it takes its work out again: the chats and records found by who asked, the records kept or asked about elsewhere (`app.privacy_asked_elsewhere()`), the leads of an erased customer that somebody chose to keep, `contact_id`, the `crm.enquiry.take` rows of the trail, and the copy's part of all that. So these three bodies are written again from its text, with this slice's lines put in: the call of `app.erase_assistant_words()` and its two counts in place of the statements on `agent_actions` and `whatsapp_messages`; the last digits of a file deleted before (`bytes_pending`); the condition of `v_threads`; the four lines of the `union all`; the template's two keys of the copy. More than "the four and one condition" of the report. **The leads given to `app.erase_assistant_words()` are the ones that go**, without those kept by choice, or a kept lead loses its suggestions.
3. **`fix/fu-told-whatsapp`** writes `app.whatsapp_claim_send()` twice (0480 and 0482), neither with `t.wa_id is not null`; the test here holds it. **The numbers 0479 to 0482 are taken by all three branches.**

| | Severity | Where | What happens | The smallest fix |
|---|---|---|---|---|
| R1-1 | high, *confirmed* | `0481:319`, called with leads and chats only (`0481`, step 10); `packages/domain/src/ai/copilot/summarise-call.ts`, `run-copilot.ts` | **What the Co-pilot wrote from the asker's own call stays, when the lead is the customer's others'.** Two people on a customer, a recorded call with one, summarised by the real `summariseCall()`; that person erased, the lead kept. The answer counts the call and its two files. Left: the suggestion "Ring Person …" with the name, the facts of the call, both still open in the Agent Inbox, and the run's trace, which holds the whole transcript (up to 30 days). The suggestions stay as long as the lead does. The same erased **while the model answers**: the summary's note is written too, with the name, on a call whose recording is gone; nothing refuses it | keep the call's id on the run (`agent_runs.provider_call_id`, as a trace keeps its chat), give `app.erase_assistant_words()` the calls that go, and let `app.records_gone()` and the insert of a `call_summary` refuse a call whose recording was erased |
| R1-2 | medium, *confirmed*, older than this slice, closed by `fix/fu-files-certain` (read) | `packages/domain/src/commands/files/check-file.ts` (`markFileReady`), `apps/web/src/workers/files/handle-file-uploaded.ts`; `app.whatsapp_attach_media()` (0185) | **A photo finished later stays for good.** Its checks end after the erasure and after its event deleted the bytes: the checked copy goes into the store, the file reads "Erased file", deleted, `ready`, nothing due, and the hourly sweep leaves the copy there. Tried with the real webhook, checks, erasure and sweep. And a photo whose *download* ends after the erasure is hung on the emptied chat, with its checks sent, and is kept like any other | nothing here: that branch refuses a deleted file's checks, drops the bytes stored since, and refuses the attach. Until it is on `main`, this stays open |
| R1-3 | medium, *confirmed*, new with the erasure of such chats | `app.whatsapp_record_inbound()` (0225), the branch of a delivery seen before; `apps/web/src/workers/webhooks/whatsapp.ts:440` | **A delivery given again makes the person anew.** A photo from a number two customers have cannot be fetched, so the delivery is tried again; both are erased, and the chat with them. The second delivery finds its message, a chat with no customer and no number, and so nobody who holds it: it files a new customer, person, number and lead, by the name on WhatsApp | a delivery seen before whose chat has no number is finished: the function says so, or the worker stops there |
| R1-4 | low, *read* | `docs/05-database.md:513` | The row says that `app.erase_privacy_subject()` and `app.anonymise_stale_leads()` alone call `app.erase_assistant_words()`; `app.anonymise_stale_chats()` calls it too | name it there |
| R1-5 | low, *confirmed* | `apps/web/e2e/setup/privacy.ts:71` (`addChat`) and `:114` (`addNumberChat`) | The seed takes every WhatsApp number of company 1, in use or not. On a database that has two, it stops with a duplicate key. CI's is fresh and has one | `and c.is_active` in both |
| R1-6 | low, *confirmed*, older than this slice | `apps/web/src/screens/messaging/whatsapp-thread.tsx` (`MessageItem`, `CustomerFile`) | In an emptied chat of a customer the law keeps, a photo still says "Open" and a voice note "Play", for good. Pressed, they answer in red: "We could not find this file. It may have been removed, or it belongs to a company you do not work in." and "There is no recording of this call to play." The words beside them say plainly that they were erased; the files do not. The chat also says "This customer stopped WhatsApp messages", which nobody did | with `erased`, a message with a file says that the file was erased, and the line about stopping is left out |

**Tried and sound**
- **Everything of one person, both ways.** A person made by the commands (lead, second number, e-mail, GSTIN, site with its place, note, task, facts, papers, uploads, a consent with its proof), with a chat both ways, a template, a photo, a sizing, a brief, a voice command, a notice, four rows of an import, and suggestions by the real `agents.run.record`: one open, one changed and accepted, one turned down, and a drafted reply. Erased by the request, and by the real nightly worker. Every column of every table of ours was searched for each planted word, number and place. Nothing of the two tables of the brief is left. What is left is older and by design: tehsil and district, a consent's proof with its file's name, and an import row that was skipped because the customer was known, until the import purge.
- **The person beside them.** Same name, same customer's name, a row in the same import, joined and parted again: every row that names them is the same to the byte. The one row that changed is the trail's record of the join, which is the erased customer's. Every other suggestion in the database is as it was.
- **A chat with no customer** on a number two people have, both erased at the same time: both finish, and the words, draft, trace and number are gone.
- **A second time:** the same request sent twice at once is refused once (`privacy_already_erased`); a second request finds nothing to erase.
- **The night cut off** in the middle by ending its connection: nothing half done; the next run takes all three customers and all five chats, and a third finds nothing. The scope table is empty.
- **No name in a log line or an event** of any of these runs.
- **Rights:** the two new definers of the clean-up answer `system:workers` in the company named, and nobody else (an Executive, a General Manager, a caller and the Co-pilot refused); `app.erase_assistant_words()`, `app.records_gone()` and the scope table answer nobody. Every function sets an empty `search_path`; none is open to `public` or `readonly_reporter`.
- **Cost** (60,000 chats, 480,000 messages, 200,000 suggestions): the suggestions of a chat 0.07 ms by `agent_actions_thread_idx`; choosing the chats due 23 ms; emptying 100 chats of 8 messages and 4 suggestions 0.15 s.
- **Suites:** `assistants-erasure`, `joined-retention`, `shared-erasure`, `privacy` (domain), `assistant-words`, `two-ways`, `whatsapp`, `lead-anonymise` (db), `lead-anonymise`, `whatsapp` (web): all passed. One case of the first failed once on settings this review had left in the database, and passed with them gone.
- **Screens:** `pnpm build` passed. The journeys of `privacy`, `messages` and `customers` at 1280 and 400 light, and of `privacy` at 1280 and 400 dark: all pass. In the first run five cases of `privacy` failed, on the cases other suites had left and on a seed stopped half way (R1-5), and passed once those were put right. The case page, the dialog, the question about a chat, the answer's draft and an emptied chat were looked at in light and dark at both widths: nothing cut off, out of line or empty but for R1-6.

**Not checked:** the whole `pnpm test:security`, lint and typecheck; the pictures against the Linux baselines; `messages` and `customers` in dark; the page's JavaScript limit (`/customers/[accountId]` had 0.5 kB left before the joins: measure it again after them); a real merge with any of the branches named. The person's own copy was read, not tried. Two at once was left to review 2.

**For whoever comes next:** 54332 holds this review's rows, and two of its WhatsApp numbers were set aside by hand. It needs a fresh database before anything is measured or drawn on it.

### Review 2, rights and moments (seat 15, lane 1132)

**New since the lead's ruling: R2-9, alone** (what the tests do not hold); R2-1 to R2-8 are as they were ruled on.

Tested on `5d9ca708d` (the code of `f4e606592`), on 54332, with made-up people. Judged on that code; the mends begun since (lane 1147) were not looked at. Nothing critical or high was found here. R2-1, R2-2, R2-3 and R2-8 are worth mending before the merge.

| | Severity | Where | What happens | The smallest fix |
|---|---|---|---|---|
| R2-1 | medium, *confirmed* | `0481:262`, `app.whatsapp_claim_send()`; `apps/web/src/workers/messaging/send.ts` | A message waiting to be sent goes out **after** the person was erased. The worker reads the words and the number, then asks to take the message. An erasure not yet committed holds the message's row, so the claim waits; when the erasure commits, Postgres asks the claim's own row again but reads `whatsapp_threads` as it stood before, with its number, and the message is taken. The real worker sent "Waiting Person …" to the number 4 to 7 ms after the commit, 3 of 3; the claim answered true 12 of 12, by an erasure and by the clean-up of chats. `assistant-words.test.ts` asks one after the other, so it passes | hold the chat first, in a statement of its own: `perform 1 from public.whatsapp_threads t join public.whatsapp_messages x on x.thread_id = t.id where x.id = p_message for share of t;`. With it: nothing sent, 3 of 3 |
| R2-2 | medium, *confirmed* | `packages/domain/src/commands/agents/inbox.ts:43` (`lockSuggestion`) against `0481:319` | Approving a drafted reply while its chat is erased is a deadlock. The approval holds the inbox item and then asks for the chat; the erasure holds the chat and then asks for the item. Of 14 at once: 7 approvals and 1 erasure ended by Postgres after a second; at the clean-up 7 of 14. New here: with the base's `app.erase_privacy_subject()` put in place, none in 30. Nothing is half done and both say that something changed, but the brief asks for none, and at the clean-up it can be recorded as a customer that failed | hold the chat a reply names before the item, as `lockSuggestion` holds the lead: with it, none in 60 |
| R2-3 | medium, *confirmed*, older than this slice | `whatsapp_messages.provider_message_id`, `whatsapp_message_keys.provider_message_id`; `packages/contracts/src/privacy/coverage.ts:950` | The person's number stays for good, in Meta's own message ids: `wamid.` is base64 and holds it. The repository's own example, `wamid.HBgMOTE5ODI5MDEyMzQ1FQIAEhgg` (`ingest.test.ts:27`), reads `919829012345`. After an erasure by the real webhook, worker and command, 4 of 4 messages still gave the number. The register says these ids hold nothing personal, and the page that the number went | once the chat is erased, keep a digest of the id in both tables (a repeated delivery is still known), or say in the register and to the person that they stay. Every fixture writes `wamid.<uuid>`, so no search could see it |
| R2-4 | low, *confirmed* | `0481`, step 10, `v_threads` | The erasure chooses the chats, then waits for them, and does not look again. A chat with no customer that staff match to somebody else in that moment is emptied, though it is that person's by then | after the lock, drop from `v_threads` those of `app.privacy_unmatched_to_erase()` that have an `account_id` now |
| R2-8 | medium, *confirmed* | `0481:480`, `app.privacy_unmatched_to_erase()`; `0481` step 10, `v_kept_chats` | **A chat stays and the case says nothing of it.** The erasure first writes down what is the asker's (`v_told_all`), and a moment later asks anew whose number the chat is on. An import, an enquiry or a call that enters somebody with the same number between the two makes a chat with no customer "unclear": it is not erased, not asked about, and not among what was kept, since `v_kept_chats` looks only at chats tied to a phone record. An import of one row beside the erasure: 2 to 4 of 24, the chat whole with its words, its file's name and the number, the answer telling one chat erased and none kept | go by what was written down: a chat goes when `p_told` holds it as `asker` or with the choice `erase`. With it: none in 24 |
| R2-5 | low, *confirmed* | `0481:620`, `0481:658`; `packages/db/tests/security/lead-anonymise.test.ts:465` | No test asks the two new definers of the clean-up directly. `app.stale_leads()` and `app.anonymise_stale_leads()` have theirs (every role, every agent, another company, a period under a year); `app.stale_chats()` and `app.anonymise_stale_chats()` stand only in the lists of grants. They answer rightly today (below). And `p_limit` takes null and any number, where a null limit empties every chat that is due in one transaction | add the two to the statements of that suite; refuse a limit under 1 or over 500 |
| R2-6 | low, a question | `0481:658` | A chat with no customer in which the person wrote STOP: when the clean-up takes the number, the STOP goes with it, and the number may be written to again if it comes back in an import. The same is so today of a customer erased or cleaned (tried: opted out before, not after) | the lead and the lawyer: may a number that said STOP be kept as a digest for that alone? |
| R2-7 | low, a question for the merge | `0480`, `0481:658`; `fix/fu-files-certain` (0480, `app.files_held()`) | A legal hold (`files.legal_hold`) stops only that branch's round of files with no row. The clean-up at 24 months, of customers and now of these chats, still marks a held company's files deleted, and the hourly sweep takes their bytes; so does an erasure somebody asked for | the lead: does a hold stop the clean-up? If so, one condition in `app.stale_leads()` and `app.stale_chats()` once both are on `main` |
| R2-9 | low, *confirmed* | `packages/domain/tests/commands/assistants-erasure.test.ts`, `packages/db/tests/security/assistant-words.test.ts`, `lead-anonymise.test.ts` | **Eight faults that no test saw**, listed below. The first two are the locks by which "nothing is written after" holds; the third is a company's border | one test each: a lead's facts, and then a reply with no trace, filed while an erasure is held open; the two definers called for another company and with a limit of 1; a chat held by a message while the night runs, and one written to between the choice and the lock; a chat that fails, counted in the answer and in `retention_runs` |

**Review 1's R1-2, seen here too, and closed by `fix/fu-files-certain`:** its `app.whatsapp_attach_media()` answers false for a chat with no number, and its file checks refuse a deleted file. Both go by what this slice sets, so nothing is to be built here.

**At the merge.** This slice and `fix/fu-files-certain` write no function, trigger, policy or constraint in common; what clashes is the numbers 0479 and 0480, the journal, the snapshots, `docs/05-database.md` and `docs/data/`. `main` has nothing new under these functions. `feat/vs-areas` and the branches built on it hold the retention's two migrations a second time, as 0488 and 0489: only one pair may land.

**Who may call what.** Each new or redefined definer, called on both pools by every person's role, every agent, `system:workers`, three voice sessions and nobody, for company 1, 2, both and none, with company 1's ids: 178 callers a definer.
- `app.stale_chats()` and `app.anonymise_stale_chats()` answer `system:workers` in the company named, and nobody else; `app_reader` may count and not empty.
- `app.erase_privacy_subject()` and `app.privacy_erasure_items()` answer an Executive of the case's company, also in a voice session, as before this slice (the commands are for people only); another company's case is refused or empty.
- `app.erase_assistant_words()`, `app.records_gone()`, `app.assistant_word_keys()` and the two `app.privacy_unmatched_…()` answer no request role. Every function fixes its `search_path`, none is open to `public` or `readonly_reporter`, and the volatility is right.
- As `app_user`, nobody takes words out of a message or a suggestion, or the number off a chat, or writes `app.lead_anonymise_scope`.
- Of a shared number's chat in company 2, a handler of company 1 alone sees that it is there and closed to them, cannot choose for it, and cannot erase until somebody who may does.

**Two at once**, on separate connections, both orders held by hand and then 14 to 30 rounds at random (seeds 5, 9, 13, 21, 41, 77, 1132): an erasure and the clean-up, each beside a message typed, a reply approved, changed or turned down, a run being filed, a Co-pilot's brief, a message coming in; an erasure beside a merge, an import of the same number, a second case on the same customer, and an approval of the other person's draft; the night beside a case, a second night, a matching. But for R2-1 to R2-4 and R2-8: nothing of the person is left or comes back, the other person's chat, draft, trace and name are the same to the byte, and what loses says so. A message that comes in while its chat is emptied is refused once and taken at the next try, into a new chat.

**Cut off and begun again.** The connection ended while the erasure, then the clean-up, stood at `agent_actions`, `inbox_items`, `agent_run_traces`, `whatsapp_messages`, `files`, `contact_phones` (the clean-up passes by there), `audit_logs` and `customer_sites`: each time everything was as before, nothing was told as done, `app.lead_anonymise_scope` was empty, and the second run took all.

**What is left.** One person, made by the real webhook, with a drafted reply, messages typed and sent by the real worker, and a chat with a second company. Every text, list, JSON, binary and search column of every schema was searched for the name, the number (plain, spaced, backwards, in base64), the e-mail and a word of theirs:
- `whatsapp_messages.provider_message_id` and `whatsapp_message_keys.provider_message_id`: the number, for good (R2-3);
- `idempotency_keys.response_json`: the answer to the message a person typed, with its words, for 7 days, as the brief says;
- nothing in the traces, the outbox, the inbox, notices, the audit trail, the search columns or the drafts. `webhook_inbox` was not filled here: its 30 days are the brief's.
- The app's log of an erasure, of a second click and of a run refused holds none of it: the values of a failed statement are redacted, as they are for Sentry, which takes the same lines.

**The plans** (made-up rows: 60,000 chats, 20,000 of them with no customer and 10,000 due; 480,000 messages; 200,000 runs and suggestions, 60,000 traces, 400,000 audit rows; nearly all in the default partitions). Each statement of `app.erase_assistant_words()`, the traces' trigger and the chats on a number go by an index, with a custom and with a generic plan, in 0.1 to 1.4 ms, and grow with the case alone. Only the choice of the chats due reads the table of chats: 14 to 18 ms, once a night for each company. A night's 100 chats of 60 messages and 10 suggestions: 3.6 s, in the transaction of the company's last batch, so about 13 s at the builder's 8.6 to 9.2 s for a full batch, inside the 20 left to it; 100 of 8 messages: 1.0 s. One person erased: 0.2 s; one with a chat of 5,000 messages: 0.4 s. No lock on a whole table beyond a write's own.

**The tests' own strength.** One fault at a time in a function of the database, then `assistants-erasure`, `assistant-words`, `two-ways`, `lead-anonymise`, `grants` and `shared-writes`, the web's `lead-anonymise` and `joined-retention`; each function put back and compared with its migration afterwards.
- Caught: a number on record that does not keep a chat; a chat's files that stay; a shared number taken for the asker's; one fault of the round of six below, by `shared-writes.test.ts` (the body no longer asks for its rule).
- **Not caught:**
  1. `app.records_gone()` does not hold the chat;
  2. `app.records_gone()` does not hold the lead;
  3. `app.stale_chats()` does not ask for the company;
  4. `app.stale_chats()` keeps no limit;
  5. `app.anonymise_stale_chats()` does not look again once it holds the chat;
  6. it waits for a chat in use, where it should pass it by;
  7. it does not count a chat that failed;
  8. `app.erase_privacy_subject()` does not hold the chats before it empties them.

  1, 2 and 4 were put in alone. 3 and 5 to 8 were put in together, and every suite named still passed (685 tests), so none of the five is seen.

**Not checked,** for the last look:
- The faults written and not run: the traces of the runs, the open suggestion, the audit rows, the trigger's traces by chat, a late trace, the number that stays, the last digits, the name of a voice note, the scope of another transaction, our own late message, a choice that is not "erase", and the claim that sends.
- The whole suites, the journeys and the pictures: the builder's runs cover this code.
- What is left of a person with calls, papers, an import, a voice session or a question to the assistant: the search above had none of them. R1-1 is of such a case.
- The plans over many monthly partitions: nearly every row stood in the default one.
- A second look at a case that waited for an order, with a chat that has no customer; and an erasure beside a document being taken in from a chat.
- The mends of lane 1147, and the joins with `fix/fu-lead-asker` and `origin/join/two`.
