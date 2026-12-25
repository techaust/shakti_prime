# fu-chat-readers: a customer's chat is read by who works with their leads

**Branch:** `fix/fu-chat-readers`, from `join/two`. **Tier A** (who reads a customer's own words), two reviews. **Model:** Opus 5.6 at high.

| | |
|---|---|
| Runs on | a seat of the push from 23-12-2026, in a worktree of its own; Postgres on 54331, the app on 3031 |
| Usage | built by seat 8 (lane 1134), Opus 5.6 at high, 25-12-2026 |
| State | done: ready for its two reviews |
| Next step | the reviews; then its turn into `join/two`, after `feat/vs-leads` |

## Why
Seat 14's review of `feat/vs-customers` (finding D5): the redrawn customer page shows the chats only to a reader of leads, while the policy `whatsapp_threads_read` (0183) lets everybody who may open the customer read every word: an Inventory Manager or a Field Engineer who asks for a chat gets its text. The lead's ruling: **the screen is right, and the server follows.** A chat holds what a customer tells the company in confidence; it is read by who works with that customer's leads or answers them, and by nobody whose work only passes by.

## What to do
1. **Find every read of `whatsapp_threads` and `whatsapp_messages`** (queries, definers, the assistants' tools, notices, the inbox, exports, the erasure and the person's copy, projects' papers asked for on WhatsApp, visits' "was the customer told", warranty) and write down who asks it, for what, and what they need of it: the words, or only that something was sent, reached or not, and when.
2. **The early check, before the policy:** the table of roles × reads as it is and as it should be, each change named with the person who loses it and what they have in its place. Whoever needs only the fact (a visit's customer was told; the papers were asked for on 3 December) gets the fact by a read of its own, never the words. Commit it as `report: fu-chat-readers early check` and go on.
3. **The policy:** a chat of a customer is read by who may read one of that customer's leads in that company (the leads' own rule, `own`, `team` and `entity` as it stands), or who may send to them (`app.whatsapp_send_scope_ok()`), or handles their privacy case. A chat with no customer stays with `messaging.send:entity`. The messages follow the thread. Agents keep what their own rules give them. Fail closed with no context.
4. **The cost:** the Messages page, a customer's chats and the callers' queue at 50,000 customers and 500,000 messages, before and after, in the plan. A policy that asks per row what it could ask once is written again.
5. The role × company matrix, the isolation suites and `several-company-reads` say the new rule; the role table of SECURITY and the customers' help page with it.

## Beside you
`fix/fu-told-whatsapp` (what a customer is told), `fix/fu-erase-assistants` (yours) and `feat/vs-visits` read chats through definers of their own: read them on their branches, change nothing of theirs, and name in the report what each needs at its join. `feat/vs-customers` has the page (`chats={header.readsLeads}`).

## Report

### 25-12-2026, seat 8: early check

**What decides today.** `whatsapp_threads_read` asks one thing of a customer's chat: may you open the customer in that company. `whatsapp_messages_read`, `files_whatsapp_read` (the photos, papers and voice notes in a chat) and one line of `visit_offers_read` follow the thread, so this one policy moves all four.

**The rule it becomes.** You read a customer's chat when you may open the customer, as today, **and** one of these holds in that company:
1. you may read one of the customer's leads that is not put away (`opportunities_read` decides, at `own`, `team` or `entity`);
2. you may write to them (`app.whatsapp_send_scope_ok()`);
3. you are an assistant: its own rules stay as they are.

Or you handle an open privacy case of a person on that customer (`privacy.write` for the company). A chat with no customer stays with `messaging.send:entity`. "As today" is kept in front on purpose: nobody gains a chat, but for the person with the privacy case, whom the brief names. Without it an owner of a lead put away would gain the chat bound to it, and the Triage and Co-pilot assistants, who read every lead and no customer, would gain every chat.

**Role by role, as seeded** (a customer's chats, words and files):

| Role | Today | To be | Loses |
|---|---|---|---|
| Executive, General Manager | every chat of their companies | the same | nothing |
| Sales Team Lead | customers and leads of the team | the same | nothing |
| Tele-caller, Lead Converter, Store Manager | their own customers and leads | the same | nothing |
| Project Manager, Accounts | every customer's | customers with a lead in the company | the chat of a customer with no lead there |
| Inventory Manager | every customer's | none | every customer's chat |
| Field Engineer | a customer they look after themselves, which is rare | none | that one |
| HR Administrator | none | none | nothing |
| A role the Executive has changed | whoever opens the customer | by its grants on leads and on sending | as its grants say |
| Triage, Co-pilot, Orchestrator | none by the policy | the same | nothing |
| Concierge | the one chat its run is bound to | the same | nothing |
| Sizing, Chief of Staff | every customer's, by the policy; no tool of theirs reads a chat | the same (see the question) | nothing |
| The workers' principal | none by the policy; it reads through definers | the same | nothing |

**Every read, who asks it, and what they need:**

| Read | Who | Needs | After |
|---|---|---|---|
| Messages, and "Chats waiting" on Home (`listWaitingThreads`, `homeChatsWaiting`) | holders of `messaging.send` | the words | no change: both already keep to chats the reader may answer |
| The chats on a customer's page and beside a lead in Converting (`listAccountThreads`, `readWhatsAppThread`), a file or voice note in them, the assistant's draft and the visit times offered in them | whoever opens the page | the words, for those who work with the leads; the fact, for the others | **changes**: words by the new rule, else the fact |
| Send, hand over, give back, reply, template request | `messaging.send` | the words | no change |
| Whether a quote can go by WhatsApp (`quoteWhatsAppReadiness`) | `sales.quote.send`: roles that all hold `messaging.send` at the same scope | only yes, or why not | no change as seeded. A changed role with quotes and no grant on leads or sending would be told "no chat" |
| "Message" beside a payment due (`readCustomerReach`) | asks for a chat only for `messaging.send` | the way to the chat | no change |
| The suggestions in the inbox (`answeredMessagesSql`, `decidable()`) | whoever may decide the suggestion | the customer's message it answers | no change: only a person who may answer decides a drafted reply |
| The assistants' review pack | Executive, General Manager | the words | no change |
| Integration Health's counts | Executive | counts | no change |
| Records of a privacy case (`privacyItemsFrom`) | `privacy.write`, `privacy.read` | the words, to choose | no change as seeded; a changed role that handles cases gains what the brief gives it |
| Papers asked for on WhatsApp, and the papers that came | `projects.read` | who, when, sent or not; the masked paper | no change: `document_requests` and `document_intakes` hold the fact, and the masked copy has a rule of its own |
| Payment reminders | who reads the order's money | sent or not, when | no change: `payment_reminders` |
| Was the customer told of the installation, the kit, a visit | `projects.read` | sent, reached or not, when | no change: `app.project_milestone_sends()` and the visits' definers |
| Warranty, dispatches, reports, search, the activity log | | | none of them reads a chat |
| Notices of a chat that waits, sending, receiving, retention, erasure, a person's copy, merging | the workers' principal, or a definer | | no change: see below |

**What each person who loses a read has in its place.** The place is the "WhatsApp" part of the customer's page. Today it would say "No WhatsApp chat with this customer yet.", which would be untrue. It will say that there is a chat, that the people who work with the customer's leads read it, when the customer last wrote, and when we last wrote and whether it arrived. That comes from a read of its own, `app.whatsapp_customer_facts()`: times and a delivery state, never a word, a number, a name or what a message was about.
- **Inventory Manager:** the fact, on the customer's page.
- **Project Manager and Accounts,** for a customer with no lead in the company (one brought in by an import, say): the fact there; on the project, the papers asked for, the handover and the visits, as now; on the order, the reminders, as now.
- **Field Engineer:** the fact, if they open the customer at all. On their jobs nothing changes.

**The definers of the last slice, and the assistants.** The definers belong to a role that passes over row security, so the policy does not touch them: not `app.privacy_unmatched_chats()`, not `app.stale_chats()`, not the erasure nor the copy. The workers' principal holds no grant on customers and reads no chat by the policy, before or after. Of the assistants, only the Concierge reads a chat by the policy, the one it is bound to; the Co-pilot reads through its two definers.

**No other open branch writes this policy.** What each needs at its join comes with the report.

**Questions, while I go on:**
1. Sizing and the Chief of Staff may read every chat by the policy (they hold `crm.account.read:entity`), and nothing they do needs it. "Agents keep what their own rules give them", so I leave it. Shall the policy shut them out? It is one line, and no file of an agent.
2. An Inventory Manager who sends out a delivery no longer sees in the chat that the customer was told of it. The dispatch page has never said so. Is that fact wanted there? If so, it is a slice of its own.

### 25-12-2026, the lead: the early check is approved

The table stands, row by row; "as today" in front is right, and so is saying that there is a chat in place of saying there is none.

1. **Yes, the policy shuts out Sizing and the Chief of Staff,** and any assistant whose own rules name no chat: a principal of an agent reads a chat only where a run is bound to it. One line and a case for each agent.
2. **Not in this slice.** That a customer was told of a delivery belongs on the dispatch's page with who told them and when; it goes on the list of what comes after the areas.

The second review looks at the cost and the matrix; the first at the page of each role that loses something.

### 25-12-2026, seat 8: built

**The policy** (`packages/db/migrations/0501_fu_chat_readers_rls.sql`). A customer's chat is read by a person who may open the customer in that company **and** reads one of their leads there that is not put away, or may write to them; and by whoever handles an open privacy case of theirs. A chat with no customer stays with `messaging.send` for the company. An agent reads a chat only in a run bound to it (your answer 1). The messages, the files and the visit times offered follow. With no context, nothing.

**The table cannot drift from the policy.** SECURITY §3.2 now holds the table (11 roles × 7 kinds of customer: `chat`, `times`, –). `chat-readers.test.ts` reads that table out of the document and asks each cell of the database in all four companies, for the chat, its message and its photo. A changed cell, or a changed policy, fails it. Beside it: each of the six agents with a run bound to a chat and with none, the workers and the connector, another company, a lead in one company and a chat in two, no context, the privacy case (open, in hand, closed, by the person, by the lead), and the times.

**The fact.** `app.whatsapp_customer_facts()`: when the customer last wrote, when we last wrote, and that message's status; for people only. The answer has a strict shape, so a word, a number or a name cannot travel with it. The WhatsApp part of the customer's page asks for it only when the reader has no chat, and says for example: *This customer has a WhatsApp chat with us. Only people who work with the customer's leads can read it. The customer last wrote on 25-12-2026 10:00. We last wrote on 25-12-2026 11:30. Message status: Delivered.*

**What else moved.**
- A person who may write to a customer they cannot find by a lead reads the chat under All companies too: the scope of one customer's chat now counts `messaging.send` as well (`chatScope()`), for a team lead of several companies.
- The Messages page and Home's count asked `app.whatsapp_send_scope_ok()` of every waiting chat, even for somebody who may write to all or to none. That is asked once now (`MAY_ANSWER`).
- Tests of others that rested on the old rule, each changed to the new one and none made weaker: `agent-thread-binding.test.ts` (the Chief of Staff read two chats with no run bound, now none), `voice-notes.test.ts` (the same agent now reads the chat bound, and still may not listen), `no-order-amounts.test.ts` (its reader was the seeded Inventory Manager, who reads no chat now; it is one an Executive gave `messaging.send`, so the rule of hidden amounts is still proved).

**The cost,** at 50,000 customers with a chat each and 500,000 messages, 16,818 of the chats waiting, in milliseconds, before | after, the rows rolled back:

| Read | General Manager | Tele-caller | Team lead | Accounts | Inventory Manager |
|---|---|---|---|---|---|
| Messages, one page | 1,158 \| 49 | 141 \| 120 | 326 \| 354 | – | – |
| Chats waiting, counted (Home) | 1,105 \| 44 | 115 \| 118 | 320 \| 353 | – | – |
| A customer's chats | 0.27 \| 0.36 | 0.37 \| 0.35 | 0.22 \| 0.37 | 0.34 \| 0.37 | 0.22 \| 0.31 |
| A chat's messages | 2.3 \| 0.4 | 0.36 \| 0.52 | 0.38 \| 0.46 | 0.33 \| 0.51 | 0.31 \| 0.41 |
| Messages not delivered in a day, counted | 72 \| 40 | 40 \| 41 | 48 \| 55 | 43 \| 39 | 39 \| 39 |
| The times of a chat (new) | 2.3 | 1.7 | 1.6 | 1.6 | 1.7 |

In the plan each right is one InitPlan, run once. The customer and the lead are each one index probe a chat (`SubPlan 101`: 0.002 ms, 16,812 times); for the General Manager neither the lead, nor `app.whatsapp_send_scope_ok()`, nor the privacy case is ever asked ("never executed"). A customer's chats are found by `whatsapp_threads_account_idx`, 11 pages. What is left for a tele-caller and a team lead is the question of who may answer, asked for each waiting chat by the page itself, as before this slice. **Why the team lead's page is not faster (326 \| 354 ms):** no one right of theirs settles it, so the page still walks all 16,818 waiting chats and calls `app.whatsapp_send_scope_ok()` for each of the 3,333 of their team, and the policy adds one probe of the lead to each; it would be fast if the page began at the team's own customers and leads, as the leads' lists do, in place of the company's waiting chats. The callers' queue reads no chat: there is nothing to measure.

**The definers, the workers and the assistants.** The policy touches no definer: they belong to a role that passes over row security. The workers' principal held no right to read a chat by the policy and holds none. Of the assistants only the Concierge reads one by the policy, the chat of its run, as before; no file of an assistant changed.

**What each open branch needs at its join, the silent clashes first.** None of the four writes this policy, or `app.whatsapp_send_scope_ok()`, or one of the two new functions, so no later text puts the old rule back.
1. **`feat/vs-customers`, silent:** `lastContactsOf()` (`queries/crm/customer-work.ts`) reads `whatsapp_threads` as the caller. Nothing fails, but the Inventory Manager, and the Project Manager and Accounts for a customer with no lead, stop seeing the day of the last message in the customers' list. If that day is wanted, it comes from `app.whatsapp_customer_facts()`, one customer at a time.
2. **`feat/vs-customers`, silent:** `history-view.tsx` draws the chats only with `chats={header.readsLeads}`. Whoever may write but reads no lead is shown nothing, and the times are shown to nobody. At the join the condition goes, and the part is drawn for everybody: it decides by itself.
3. **`feat/vs-customers`, in conflict:** `whatsapp-chats.tsx` (both changed the read; keep its `PartFailure`, whose retry must read the times too, and this slice's `ChatFacts`), and `queries/messaging/whatsapp.ts` (it took the waiting list out to `chats.ts`; its `ANSWERABLE` says the same as `MAY_ANSWER`, and Home's `calls.ts` then imports the one that stays). `no-order-amounts.test.ts`: its lists with this slice's reader.
4. **`fix/fu-told-whatsapp`:** nothing of this slice in its functions; all it reads chats by are definers (`app.whatsapp_customer_chat()`, `app.whatsapp_claim_send()`, `app.whatsapp_queue_milestone()`, `app.documents_request_route()`, `app.payment_reminder_queue()`, `visits_told`, and the two of messages that wait). If it changes how long a message handed over may go unanswered (120 seconds, `SEND_ANSWER_SECONDS`), the same two minutes stand in `app.whatsapp_customer_facts()`. The clash of its `app.whatsapp_claim_send()` with `fix/fu-erase-assistants` stands as reported there.
5. **`fix/fu-erase-assistants`, `fix/fu-lead-asker`:** nothing. Their reads are definers.
6. **All four** add names to the list of `grants.test.ts` and rows to DATABASE §4.1: both sides stay.

**`feat/vs-visits`, done here** (`join/two` at 1c9389a03 is taken in; this slice's migration stands after its two, at 0501). Its functions were read one by one against the new rule, and none needs a change:
- `app.visit_booked_check()` is its one read of chats: a definer over `app.whatsapp_customer_chat()`, for a person who books the company's visits. It answers one word, whether the customer will be told and why not. That is the fact without the words, which a Project Manager keeps for a customer with no lead.
- `app.visit_offer_busy()`, `app.visit_booked_by()`, `app.notice_visit_change_people()`, `app.people_not_going()` and `app.visits_of_leave()` read visits, crews and leave, no chat.
- What its pages read as the caller are visits, papers and requests; the times offered in a chat (`visit_offers`) stay open to whoever schedules or reads the company's projects, and otherwise follow the chat.

### 25-12-2026, seat 8: the runs on clean databases

**The new tests, seen to fail on the old rule.** My first try proved nothing: with the journal one entry short the set-up stopped ("migrations do not match") and no test ran. So, after the whole suite had finished on the second database, the old rule was put back there by hand, the tests run, and the migration's own text put back; the policy's fingerprint is the same as before, and `chat-readers.test.ts` passes 70 of 70 on it again. The worktree was not touched.

| | The old policy, the two functions still there | Nothing of 0501 |
|---|---|---|
| `chat-readers.test.ts` | 21 of 70 fail | 24 fail |
| `role-entity-matrix.test.ts` | 16 fail | 16 fail |
| `agent-thread-binding.test.ts` | 1 fails | 1 fails |
| `grants.test.ts` | passes | 1 fails |
| `actions.test.ts` | 1 fails | 1 fails |
| `voice-notes.test.ts`, `reader-parity.test.ts`, `no-order-amounts.test.ts` | pass | pass |

What fails on the old policy: the table's cells of the Inventory Manager, the Project Manager, Accounts and the Field Engineer in each of the four companies (16); Sizing and the Chief of Staff with no run bound (2); a lead in one company and a chat in two (1); the privacy case by the person and by the lead (2). In the matrix, the Inventory Manager, the Field Engineer, Sizing and the Chief of Staff in each company (16). Without the functions also the two of the times and the one with no context.

What passes on the old rule too, and why it is there:
- **The seven roles whose reading does not change** (Executive, General Manager, Sales Team Lead, both callers, Store Manager, HR), a company outside the request, the four other agents, the workers and the connector: they hold that the new rule took nothing from them and gave nothing.
- **The matrix for the Project Manager and Accounts:** its customers all have a lead, and there both keep the chat. Their loss is a customer with no lead, which `chat-readers.test.ts` holds.
- **`voice-notes.test.ts` and `no-order-amounts.test.ts`:** changed only so that their reader still reads a chat under the new rule. What they prove is not of this slice.
- **`reader-parity.test.ts`:** holds that a read answers alike on both connections, not what it answers.
- **`whatsapp-chats.test.tsx`** on the part of the page as it was: 3 of its 5 fail there, and the 2 that pass hold what did not change (a reader sees the chat as before; no part of the page for a customer with no chat).

**The whole suite** (`pnpm test:security`, database 54333, new and empty, on `674f05669`): db 4,125 in 131 files, domain 4,783 in 242 files, web 1,075 passed and 3 skipped in 88 files. `document-collection.test.ts` and `joined-retention.test.ts` pass in it: what they said earlier came of a database that many runs had aged.

**The journeys** (database 54331, new and empty, on `674f05669`): messages, customers, converting, concierge, documents and help. Desktop light 73 passed, 2 skipped; desktop dark 72 and 3; phone 73 and 2. The skips are written in those specs: the upload that needs the text reader, a phone case at computer width, and the print of the guides outside desktop light. After a look at the pictures one thing was mended: the words of the new part were a size smaller than their neighbours on a phone. On `f1526393f` with that mend: web typecheck, lint of the folder, 28 unit tests of `screens/messaging`, build, page budgets (`/customers/[accountId]` 191.8 of 193 kB, `/messages` 191.7 of 195) and messages with customers again, 52 passed in each project. A second look showed the seeded chat of that customer with a time of its own two hours before its one message, and no end of the time to reply, which the app never writes; the seed now has them write three days ago and be answered within the hour. The seed was then run where it had never been (the second database, after the suite) and messages passed again, 41 in each project; web typecheck and lint of `apps/web/e2e` are clean.

**The pictures** the first review looks at are made by `apps/web/e2e/messages.spec.ts` in each of the three projects: `customer-chat-times-inventoryManager.png`, `customer-chat-times-projectManager.png`, `customer-chat-times-accounts.png` and `customer-chat-times-fieldEngineer.png`, each the whole page of a customer with a chat and no lead. The Linux baselines are the prep's to make; none is committed. Opened by me: the four pages in light and phone whole, in dark down to the documents, and the WhatsApp part alone with its times unmasked for each of the four, beside the General Manager's, who still reads the chat.

**Seen, and not of this slice:** on that page Accounts read "You can see this customer through your leads", though the customer has none. The sentence was there before (`feat/vs-customers` draws the page anew).

## Review

### 25-12-2026, seat 5 (lane 1135): the matrix and the cost

**Verdict: the rule is right and closed for every role, company, agent and connection I asked, and nothing I found blocks the join; two medium findings should be mended with it: chats lost under All companies by a person of two roles (1), and a team lead's Messages page over 300 ms, with a fix I measured at 45 ms (2).**

**Run** marks what I ran, **read** what I only read.

**1. Medium. With All companies chosen, a person of two roles loses chats that one of the companies alone still gives them** (`packages/db/migrations/0501_fu_chat_readers_rls.sql:44-52` with `intersectGrants()`, `packages/domain/src/auth/resolve-principal.ts:99`; the chat's actions, `apps/web/src/actions/messaging.ts:121-150`).
- **Who.** All companies gives a person only the rights that both roles hold, each at the narrower reach. The old policy asked for `crm.account.read`, which ten of the eleven roles hold, so the chats stayed. The new one asks besides for `crm.lead.read` or `messaging.send`, which an Inventory Manager and a Field Engineer do not hold: with either of them as the second role both rights are gone. With a Project Manager or Accounts as the second role only `messaging.send` is gone, so the chats of customers with no lead are.
- **Which chats (run).** 28 of the 55 pairs of two different roles lose some. Of my 607 chats, those lost under All companies that the role in the chat's own company still reads:

| Role in company 1 and in company 2 | Read under All before, now | Lost, though the chat's company alone gives it |
|---|---|---|
| General Manager, Inventory Manager | 600, 0 | 300 |
| Executive, Inventory Manager | 600, 0 | 300 |
| Accounts, Inventory Manager | 600, 0 | 200 |
| Project Manager, Inventory Manager | 600, 0 | 200 |
| Tele-caller, Lead Converter, Store Manager or Sales Team Lead, with Inventory Manager | 148, 0 | 74 |
| the same four, General Manager or Executive, with Field Engineer | 148, 0 | 74 |
| Project Manager or Accounts, with Field Engineer | 148, 0 | 50 |
| General Manager or Executive, with Project Manager or Accounts | 600, 400 | 100 |
| a seller, with Project Manager or Accounts | 262, 152 | 86 |

  The rights were made by the app's own `resolvePrincipalFromGrants()` from rows of `user_entity_roles`, and read on both connections.
- **The words shown (read).** The customer opens as before, since `crm.account.read` is left. Its WhatsApp part says: *This customer has a WhatsApp chat with us. Only people who work with the customer's leads can read it.* That is said to the General Manager of the company, or to the caller whose own lead it is. It is untrue of them, and nothing tells them to choose the company.
- **Was it so before?** No: before this slice each of them read these chats under All companies. The narrower rights are older than the slice: under All they could not answer the chat, nor see the lead, before either. The early check's "Executive, General Manager: the same, loses nothing" holds for one company, or for the same role in several; it does not hold here.
- **The smallest fix.** `readAcrossCompanies()` is the right kind of thing and not enough by itself: it, and `companyScope()` under `chatScope()`, narrow the companies and keep the rights both roles share, and they do so only for a reader of a team. What is needed is the role the person has in the chat's company, which `currentPrincipalIn(entityId)` already answers (`apps/web/src/auth/current-principal.ts:88`) and the actions reach as `signedInIn(entityId)` (`apps/web/src/actions/support.ts:38`). `listAccountThreads`, `customerChatFacts` and `loadThread` name their company, so they can read as that principal, and so should the files and voice notes opened from the chat; one case with a General Manager who is an Inventory Manager elsewhere holds it. If that is not wanted now, the sentence must at least be true: for a person of several roles it should say to choose the company.

**2. Medium. The policy asks who may write of every row, and once more for every message of a chat** (`packages/db/migrations/0501_fu_chat_readers_rls.sql:51-52`; `MAY_ANSWER`, `packages/domain/src/queries/messaging/whatsapp.ts:106-108`). `app.whatsapp_send_scope_ok()` is a call the planner cannot open up, 0.15 to 0.2 ms each, where the customer beside it costs 0.004 ms (run, in the plan).
- **What passes 300 ms (run).** The Messages page of a team lead of 40 people: median 273 ms, slowest twentieth 301; with two companies 290 and 440, and Home's count of them 291 and 413. Before the slice 236 and 248, 244 and 346, 231 and 341: it was slow already, and the slice adds about a sixth. The page walks the company's 2,518 waiting chats to give 26.
- **What grew (run).** The newest messages of a chat, for a team lead: 9 ms before, 25 now, the median over the 40 longest chats of the company; in the plan of one of 127 messages the page of 31 looks at all 127, and where no lead of theirs settles it the policy asks the call for each. The time grows with the chat's length: some 0.15 ms a message, so about 300 ms at 2,000 messages (reasoned from the plan, not run).
- **The smallest fix, tried and taken back.** The same question written into the policy and into `MAY_ANSWER`: the customer's row, or the chat's lead, whose `team_id` is `(select app.team_id())` with `(select app.has_perm('messaging.send:team'))`, or whose `owner_id` is `(select app.user_id())` with `messaging.send:own`. Median and slowest twentieth, in ms:

| | As it is | Asked of the row |
|---|---|---|
| Team lead, Messages | 265 / 282 | 45 / 50 |
| Team lead, the newest messages of that chat | 25 / 43 | 12 / 14 |
| Converter, Messages | 49 / 57 | 40 / 44 |
| Converter, the newest messages | 10 / 11 | 13 / 15 |

  The team lead reads the same 10,777 chats and the converter the same 271 both ways, compared id by id. It needs a migration of its own text and the matrix again.

**3. Low. Parts of the rule that can be taken out with no test failing (run).** I took 22 parts out of the database one at a time, ran `chat-readers`, `agent-thread-binding` and `whatsapp` (117 tests) on each, and put the migration's text back; its fingerprint is the same as at the start. Fifteen make a test fail: a lead put away, a lead of another company, the customer who must open, an agent with no chat bound, the right to write, a chat with no customer, an agent's own branch, the company, the privacy case (its branch, its right, its being open), and of the times the person, the customer, the company and the newest message. Seven do not:

| Taken out | What it would do | Worth a test |
|---|---|---|
| in `app.privacy_case_customer()`, the case's company (`r.entity_id = p_entity`) | a case in one company opens the customer's chat in another to whoever handles cases in both | yes: the present case asks as a handler of the other company alone, whom the policy's own line already stops |
| in the same function, the company of the request | asked directly, it answers yes or no about a company outside the request | yes, one line |
| in `app.whatsapp_customer_facts()`, `o.archived_at is null` | a person whose only lead there is put away is told the times of a customer they may not open | yes, one line |
| `app_reader` on the policy | every read of a chat on the readers' connection finds nothing | no: `reader-parity` and three cases of `apps/web/tests` fail |
| the chat's own lead in the question of who may write | nothing for the seeded roles: whoever writes by that lead reads by it | no |
| `messaging.send` for the company, asked once | nothing but speed | no |
| in the times, the way through a lead | nothing: whoever opens the customer by a lead reads the chat itself | no |

**4. Low. Four comments still say the old rule (read):** `packages/domain/src/sales/quote-whatsapp.ts:24`, `commands/messaging/shared.ts:58`, `commands/messaging/voice-notes.ts:22` (that `crm.account.read` is the grant a chat is read with) and `ai/copilot/read-facts.ts:184`, all in `packages/domain/src`, and `packages/db/src/testing/index.ts:563`.

**The cost (run).** 52,893 customers, 67,928 of them by company, 77,434 leads, 53,360 chats, 5,450 waiting (2,619 in company 1), 714,660 messages, the longest chat 304, 7,500 drafts of the Concierge. The app's own reads on the readers' connection, 25 to 120 times each, with nothing else running; "before" is the policy of 0213 with the base's statement. Median / slowest twentieth, in ms, before → now:

| | Messages, one page | Chats waiting (Home) | One customer's chats | Agent Inbox, one page |
|---|---|---|---|---|
| Executive, four companies | 690 / 759 → 56 / 63 | 421 / 473 → 38 / 46 | 10 / 14 → 10 / 13 | 58 / 66 → 60 / 66 |
| General Manager | 297 / 331 → 27 / 34 | 291 / 306 → 27 / 32 | 9 / 14 → 9 / 12 | 33 / 44 → 34 / 43 |
| Team lead of 40 | 236 / 248 → 273 / **301** | 231 / 240 → 266 / 286 | 10 / 15 → 10 / 13 | 43 / 57 → 61 / 69 |
| Team lead of 40 in each of two companies | 244 / 346 → 291 / **440** | 231 / 341 → 291 / **413** | 9 / 13 → 11 / 15 | 46 / 61 → 62 / 74 |
| Lead Converter | 44 / 47 → 50 / 57 | 42 / 47 → 48 / 61 | 9 / 12 → 10 / 12 | 37 / 40 → 51 / 60 |
| Tele-caller in 1, General Manager in 2, All | 58 / 64 → 64 / 73 | 47 / 55 → 57 / 69 | 9 / 11 → 11 / 15 | 37 / 43 → 51 / 66 |
| Project Manager in 1, General Manager in 2, All | – | – | 9 / 11 → 9 / 12 | 25 / 29 → 21 / 24 |
| Accounts | – | – | 9 / 12 → 10 / 13 | 14 / 19 → 14 / 16 |
| Inventory Manager | – | – | 8 / 11 → 9 / 13 | 13 / 19 → 14 / 18 |

The times of a chat take 3 to 4 ms, 8 at most. The inbox's count stays under 45. The callers' queue reads no chat (read: no reader of the four tables in `queries/calls`). The builder's table holds: the General Manager's page is many times faster, the team lead's is not. All my messages lie in this month's partition, since a new database has none for earlier months; with a year of partitions a chat's messages take more index probes, before and now alike.

**What I ran and found sound**
- **The matrix.** The expected answer worked out by a script from the rows and the rule's words. 607 chats; eleven roles in one company, with a team and without; all 121 pairs of roles in two companies, with the one chosen, the other, and both; threads, messages, files (photo, paper, voice note) and the times offered; both connections, and the old policy put back in a transaction rolled back. 2,964,588 answers, none wrong. In one company nobody gains a chat. It holds chats of a number out of use, chats with no customer, customers of two companies with their lead in one and the chat in the other, and cases in hand, closed, by the person, by the lead and of the other company.
- **A customer with no lead at all** is read by the Executive, the General Manager, and the seller or team lead who looks after them; by Accounts and the Project Manager no longer. That is what the early check says and the lead approved.
- **A customer's life, by the app's own commands:** the lead given to another, lost, two customers joined and separated, a lead put away, a case in hand, the customer erased. 660 answers, none wrong. After an erasure the chat has no number and no words, and Accounts no longer reads it.
- **A role changed or taken away while a request is open:** that request keeps its answer, the next one has the new role's.
- **The agents:** the Chief of Staff and Sizing read 600 of 606 chats with none bound before, and none now; with a chat bound each agent reads the same as before. The workers and the connector read none, before and now. 822 tests of the assistants, the workers and the messages pass, so no job rested on what the two lost.
- **Settings missing or half there:** no context, no companies, `{}`, `{NULL}`, no rights, a made-up company: nothing. A company the person does not hold is refused by `withRequestContext()` (read). A General Manager's rights with no person set read as they did before the slice.
- **The times:** for each role exactly the customers they may open, 6,622 answers; refused with no context, with no person and outside the request; the reporter's, sign-in, outbox and webhook logins can call neither function.
- **The migration (read):** no later text of the policy on `origin/main` or `join/two`; the bound chat of 0213 is kept; both functions set `search_path`, are taken from `public` and `readonly_reporter` and given to both connections.
- **The early check's table** is true in both columns for one company, and for the agents; under All companies see finding 1. Beside it I searched every function, policy and query for the four tables: 64 functions name them, the chats' files or the new ones; I read what right seventeen of them ask for, the reads a person or an agent might reach, and not the others, which by their names write or serve the workers. The one a person can ask that the table does not name is `app.whatsapp_thread_opted_out()`: yes or no by the chat's id, to whoever opens customers, as before.
- **Writes that rested on reading (read).** Hand over, give back, send, reply and play a voice note first read the chat and answer "not found" in plain words, never silence. Whoever holds `messaging.send` over a customer they may open still reads the chat, and the roles that lost chats hold no `messaging.send`, so no seeded role keeps a button without its chat. Whether a quote can go by WhatsApp is asked by roles that all send.

**Not checked:** the pages in a browser and their pictures; the whole suites and the build (the builder's runs stand); the review pack and the privacy case's page at volume; the page with some 17,000 chats waiting, which the builder measured; what each person has in place of a chat, and the words by another way, which are the other review's. My rows are left in the database on 54333, whose policy is the migration's own text again.
