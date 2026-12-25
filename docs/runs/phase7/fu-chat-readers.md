# fu-chat-readers: a customer's chat is read by who works with their leads

**Branch:** `fix/fu-chat-readers`, from `join/two`. **Tier A** (who reads a customer's own words), two reviews. **Model:** Opus 5.6 at high.

| | |
|---|---|
| Runs on | a seat of the push from 23-12-2026, in a worktree of its own; Postgres on 54331, the app on 3031 |
| Usage | built by seat 8 (lane 1134), Opus 5.6 at high, 25-12-2026 |
| State | early check written; the policy is next |
| Next step | the policy, the read of the fact, the screens' words, the tests, the cost |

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

## Review
