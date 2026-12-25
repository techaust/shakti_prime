# fu-chat-readers: a customer's chat is read by who works with their leads

**Branch:** `fix/fu-chat-readers`, from `join/two`. **Tier A** (who reads a customer's own words), two reviews. **Model:** Opus 5.6 at high.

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
