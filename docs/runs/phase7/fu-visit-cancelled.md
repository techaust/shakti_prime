# A customer hears that their visit is cancelled

| | |
|---|---|
| Branch | `fix/fu-visit-cancelled` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B: a message to customers ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026; briefed by seat 10 (lane 736), Opus 5.6 at high |
| State | brief drafted |
| Next step | the lead reads and confirms it; the build waits for `fix/fu-visits-end` on `main` |

## Brief
**The owner, 23-12-2026:** a customer is told by WhatsApp when a confirmed visit of theirs is cancelled.

**Needs:** `fix/fu-visits-end` merged (it cancels visits with their project). `fu-messaging-controls` is on `main` already. **Skills:** `add-command` (its test list, for the changed commands and the definer).

Line numbers marked **M** are of `main` at `809114a64`; those marked **E** are of `fix/fu-visits-end` at `21dfbb8c0`, which is in its fix round. All E lines can move, and its migration (0444 there) must, since `main` ends at 0445. Find E's code by its function names.

### What is true today

| The visit is | The customer hears | Where |
|---|---|---|
| confirmed | `visit_booked`: who comes and when | M `schedule-slots.ts:170`, `workers/messaging/milestones.ts:137` |
| moved, or given to another engineer or crew, once confirmed | the same `visit_booked` again with the new time or person. It never says that the old time is off | M `schedule-slots.ts:241` |
| to come tomorrow | `visit_reminder`, at 6 pm the evening before | phase4 §8.2 |
| cancelled by hand | **nothing.** `projects.visit.cancelled` tells the engineer or crew only | M `schedule-slots.ts:290`, `qstash.ts:148`, `events/registry.ts:389`, `notify.ts:439` |
| cancelled by the end of its project | on `main` the visit stays booked; in E it is cancelled and the customer hears **nothing** | E `packages/domain/src/projects/end-visits.ts` |
| cancelled with its order | the same: E ends the project from `sales.order.cancelled`, when it is a standard project with no step done | E `cancel-for-order.ts` |
| on a project put on hold | nothing, and the visit stays confirmed. No booking message or reminder goes while the project is on hold | M `0380_j11_handover_milestones.sql:233`, `:238` |

- **A template** is chosen per company and milestone in Settings › **WhatsApp templates**. All are English (`language = 'en'`). The repository holds their names and blanks, never their words, which are written in WhatsApp Manager.
- **Template not approved:** the milestone is recorded `held` and never sent later (M `0380:260`). No template chosen: `not_mapped`, not recorded.
- **STOP and consent** are checked when the message is queued (M `0380:284`, `:288`). STOP, approval, budget and the text filter are checked again just before sending (M `send-checks.ts:71`).
- **Quiet hours do not exist for WhatsApp.** Only calls have hours.
- **A low quality rating** holds marketing templates only (M `send-checks.ts:88`; `fu-messaging-controls` added it). A service template goes on.
- **"Once"** is the unique key (milestone, subject, occasion) of `whatsapp_milestone_sends`; the occasion of a visit is its id and start.
- **The customer's number on the schedule** is shown to a person with `projects.schedule.write` for the company who may also read the customer (`visitContact()`), never to an agent.
- **A project's customer** never changes by a command. Joining two customers moves the chats but, on `main`, not the project, so its messages find no chat afterwards. `fix/fu-joined-customers` moves the project too, so nothing is built for it here.

**Two lines of the outline do not match the code:**
1. **"Or hold of its project".** No code cancels a visit on hold, and the confirmed brief of `fu-visits-end` says a held project keeps its visits. **A hold cancels nothing and tells nobody; the words are struck out (lead to confirm).**
2. **"The quiet hours of the other visit messages" and "held when quality is low".** There are no such hours, and a service template is not held. **The cancellation goes at once, like the booking message (lead to confirm).**

### What to build
1. **A milestone `visit_cancelled`,** a service (`utility`) template with one blank, through the path the others use: `messaging.milestone.send`, `app.whatsapp_queue_milestone()`, the send worker.
   - One migration widens the two milestone checks (M `schema/whatsapp-milestones.ts:50`, `:108`) and redefines `app.whatsapp_queue_milestone()` from its latest text (0380 on `main` today; look again).
   - **Due** when the named visit is `cancelled`, starts later than now, and starts at the time the message says. The project may be active, on hold or ended.
   - **Not due** when another visit of the project is confirmed for the same start: the customer would be told that nobody comes at a time when somebody does.
   - A repeat of a `held` one answers `held`, not `already` (today `already`), so a retry after a crash still tells the office (point 5). Only for this milestone.
2. **One act, one message.** Only the end of a project cancels several visits at once, in one transaction, with one event per confirmed visit (E). The crews need those events, so they stay. `projects.visit.cancelled` gains two fields **(lead to confirm)**:
   - `cancelledBy`: the person, or null for the platform.
   - `visits`: on the **last** event of the act, the id and start of each confirmed visit still to come, earliest first; empty on the others. By hand it is the one visit, or empty when its time has come.
   - The message is sent for the event whose `visits` is not empty, once per its last visit. The rows cannot give the list afterwards: E clears `confirmed_at`, so a proposed visit looks the same as a confirmed one.
   - A separate event per act was the other way; it needs a new subscription and does nothing more.
3. **The handler.** `projects.visit.cancelled` leaves `EVENT_JOB_ROUTES` (M `qstash.ts:148`) and gets a handler like the one of `projects.visit.booked` (M `registry.ts:354`): the customer's message and the crew's notice each run, and neither failure stops the other. The blank holds the days of `visits` still ahead at that moment, in `visitTimeWords()`, on one line: "Thursday 03-12-2026, 10:30 am and Friday 04-12-2026, 2:00 pm"; beyond three, "and 2 more" **(lead to confirm)**.
4. **A message that is no longer true is not sent (lead to confirm).** Today a booking message still waiting when its visit is cancelled goes out afterwards. It can then arrive after the cancellation and say that the visit is on. `app.whatsapp_send_extras()` (M 0296) also answers whether the message still holds, and the send worker refuses one that does not, with a new refusal `visit_changed`:
   - `visit_booked` and `visit_reminder` hold while the visit is confirmed for the time and people of its record;
   - `visit_cancelled` holds while no other visit of the project is confirmed for the same start.
   - This refusal tells nobody (the next message says what is so). It needs the refusal check (M `schema/whatsapp.ts:203`), the refusal list in `packages/contracts/src/api/messaging.ts` and a sentence beside M `en.json:8144`: "The visit had changed before this was sent."
5. **When the customer is not told, a person is.** A cancelled visit is on no board or list, so the schedule has no place to say it. **A new notice `visit_cancel_not_told` says it (lead to confirm):**
   - to `cancelledBy`; when the platform did it, to `app.notice_project_people()` (the project's owner, else those who manage the company's projects);
   - once per act, for `not_mapped`, `held`, `no_chat`, `opted_out` and `no_consent`, and for a later refusal or hold by the send worker: `tellQuoteSender()` (M `send.ts:148`) learns this milestone and stays as it is for quotes;
   - in the browser, not on phones; it links to the project and carries no number, no name and no reason;
   - not for `not_due` or `already`. A failure that WhatsApp reports after sending tells nobody, as for every message today.
6. **The question says it before the press.** A definer `app.visit_cancel_check(company, project)` answers one of `queued`, `not_mapped`, `held`, `no_chat`, `opted_out`, `no_consent`, and nothing else: no number, no customer.
   - For a person with `projects.schedule.write` or `projects.write` for the company; no agent; null outside the request's companies.
   - One shared function holds the rules for the check and for the queue, so the two cannot differ.
   - **Cancel visit** on the schedule reads it when the question opens, for a confirmed visit still to come. When the answer is no, the number already in the dialog is what the person calls.
   - **The questions that end a project** (complete, cancel, subsidy credited, subsidy cancelled): `visitsToCome()` answers it with its counts, as a field of its own, null when no confirmed visit is to come. It is not part of `seenVisits`: a changed answer does not refuse the end.
   - **The order's question** gets one fixed sentence and no read, since the platform ends the project later and only sometimes **(lead to confirm)**.
   - While it is read, or when the read fails, the button works and the sentence says that it could not be checked.
7. **Never told:** a proposed visit; one whose time has come (cancelling one by hand still tells the crew, as today); the company's reason; a new day. A project completed with a visit still to come tells the customer too, in the same words **(lead to confirm)**.
8. **A visit confirmed and cancelled before the booking message was made:** the customer hears only the cancellation. **Tell them anyway (lead to confirm):** the office often gives the time by phone as well, and nothing records that it did not.

**The races**

| What meets | What happens |
|---|---|
| One visit cancelled by hand while the project ends | The row's lock lets one act cancel it. Two acts, two messages, about different visits |
| An event delivered twice, or two workers at once | The unique key: the second answers `already`; the notices' own keys do the same |
| The booking message waits, the visit is cancelled | Point 4: it is not sent |
| The cancellation waits, the visit is booked again | A new visit is always a new row. At another time both messages go and both are true. At the same time only the booking goes (points 1 and 4) |
| A crash after the message, before the notice | The retry answers `already` for a queued one (rightly no notice) and `held` for a held one (notice once) |

### Words, for the lead and the client to confirm
English only, as every template (design-system §11, ADR 0014). The template, one per company, written in WhatsApp Manager by the owner:

> Your site visit is cancelled. Our team will not come on {{1}}. If you have a question, reply here or call us on (the company's own number).

- It reads right for one visit and for several.
- **Whom to call** is the company's number, typed into that company's template. It cannot be a blank: the text filter refuses a number that is not one of the company's channels.

| Where in `en.json` | Words |
|---|---|
| Milestone label (beside M `:4234`) | Site visit cancelled |
| Its helper (beside M `:9079`) | Sent when a confirmed site visit still to come is cancelled, by a person or with its project. Its blank: the date and time, or several when more visits are cancelled together. |
| Question, will be told | The customer is told on WhatsApp. |
| `no_chat` | The customer is not told: they have no WhatsApp chat with this company. Please call them. |
| `opted_out` | The customer is not told: they asked not to get WhatsApp messages. Please call them. |
| `no_consent` | The customer is not told: they have not agreed to get WhatsApp messages. Please call them. |
| `not_mapped`, `held` | The customer is not told: this company has no approved WhatsApp template for a cancelled visit yet. Please call them. |
| Not read | We could not check whether the customer can be told on WhatsApp. If they are not, you get a notification. |
| Order's question, added to E's sentence | The customer of a confirmed visit is told on WhatsApp. If they can't be, the people who look after the project are told to call them. |
| Notice, title | Call a customer about a cancelled visit |
| Notice, text | A confirmed visit was cancelled and the customer was not told on WhatsApp. Open the project and call them. |

### Reads and their cost
Measured on 23-12-2026 with `EXPLAIN (ANALYZE)` on 54331, as the migrator: 20,000 made-up customers with a chat, a number and a consent, 40,000 confirmed visits and as many message records, rolled back. The builder measures again through the functions.

| Read | Index | Time |
|---|---|---|
| The project's customer and newest chat | `projects_id_entity_unique`, `whatsapp_threads_account_idx` | 0.07 ms |
| A consent in force for the number | `contact_phones_e164_idx`, `consents_contact_idx`, `account_contacts_contact_idx` | 0.06 ms |
| STOP on the number (`app.whatsapp_number_opted_out()`) | inside the function | 0.9 ms, the first call |
| Whether this visit's message is recorded | `whatsapp_milestone_sends_subject_unique` | 0.03 ms |
| A confirmed visit of the project at the same start | `schedule_slots_project_idx` | 0.03 ms |

One check when a question opens, one message per act. No list, no new index.

### Early check
The migration, the event's fields, the milestone and its rules, the notice and the handler, with the tests below for points 1 to 5, before any screen. **Commit the failing tests first.**

### Tests that fail today
**Run** means shown on `main` at `809114a64` with a throwaway test on 54331. **Read** means from the code only.

| Test | Today | |
|---|---|---|
| A confirmed visit cancelled by hand queues one `visit_cancelled` message with its day | only the booking's message exists; the milestone's name is refused at the input | Run |
| A booking message waiting when its visit is cancelled is not sent | it is decided `send` and taken | Run |
| A visit confirmed and cancelled before the worker ran: one message, the cancellation | the booking answers `not_due` and nothing follows | Run |
| A visit past its time, cancelled by hand: no message to the customer, the crew told | the event goes out with nothing that says the time had come | Run |
| A held milestone delivered again answers `held` | `already` (tried with `visit_booked`) | Run |
| A project with three confirmed visits, one proposed and one past ends: one message, three days, three crews told | in E three events, none for the customer | Read |
| The same for each command that ends a project, and for its order | as above | Read |
| The event twice, and two workers at once: one message, one notice | nothing is sent | Read |
| Each reason not to tell brings one notice, to the person, or to the project's people for an order | no such notice | Read |
| STOP between queuing and sending: refused, and the person is told | only a quote's sender is told | Read |
| The check and the queue answer the same for each reason | there is no check | Read |
| The check: refused to an agent and without the permission, null for another company, answers one word | there is none | Read |
| Each question shows each sentence; the button works while it is read and when the read fails | no sentence | Read |

**Must stay so (green today):** a hold cancels nothing and tells nobody (run); a quote not sent tells its sender once; a moved visit sends the booking message again and no cancellation; the crew's notice comes once.

**Journeys:** cancel a confirmed visit from the board and see the sentence for a customer who will be told and for one who will not; end a project with a confirmed visit and see it there.

### Documents
- phase4 §8.2 (`phase4.md:384`) and the notices at `:467`; phase2 `:353` (the count of milestones).
- INCIDENTS §23 step 3 (`incidents.md:311`), which says "A cancel sends nothing".
- DATABASE: the functions, the milestones, the notice kinds, the refusals. Then `pnpm db:docs`.
- The help pages `projects-schedule.md` and `settings-whatsapp-templates.md`.
- The client's pack: `exit-gate-actions.md:130` names the approved templates of J5 and J9; add `visit_cancelled`. The words go to the owner with item 13 of the client's list, whose text does not change.

### Open questions
| For | Question | Recommendation |
|---|---|---|
| The client | Are the template's words right, and which number does each company want in it? | The words above; the number customers call today |
| The owner | Who sends the template for Meta's approval, once per company? | The owner, with the booking and reminder templates, in one go |
| The owner | A visit cancelled at 11 pm tells the customer at 11 pm. Is that right? | Yes: the booking message does the same, and an early visit needs it. Hours for all WhatsApp messages would be a slice of its own |
| The lead | The assistant sees this message in the chat only as "a WhatsApp template from the business" (`read-facts.ts:70`). A customer who writes "why?" gets an answer that does not know of the cancellation | Leave it here. Telling it changes the agent's facts and its evals: a slice of its own |

### Files owned
| Area | Files |
|---|---|
| Database | one migration (and its custom part); `schema/whatsapp-milestones.ts`, the refusal check of `schema/whatsapp.ts`, the two type checks of `schema/notifications.ts`; the testing lists for the new definer |
| Contracts | `whatsapp.ts` (milestone lists), `commands/messaging/whatsapp.ts`, `api/messaging.ts` (refusals), `notifications.ts`, the entry `projects.visit.cancelled` in `events/catalogue.ts`, `projects/visits.ts` (the check's answer) |
| Domain | `cancelSlot` in `commands/projects/schedule-slots.ts`; the emit in `projects/end-visits.ts`; `projects/visits.ts` (the words of the days); `queries/projects/project-visits.ts`; `commands/notifications/notify.ts`; `messaging/template-shape.ts`, `messaging/send-checks.ts` |
| Web | `workers/messaging/milestones.ts`, `workers/messaging/send.ts`, the one entry in `workers/events/registry.ts` and `workers/qstash.ts`; `actions/schedule.ts`; `components/schedule/slot-dialog.tsx`; `components/projects/visits-to-come.tsx`; `screens/notices.ts`, the contract values; `en.json` |
| Tests | `visits.test.ts`, `schedule.test.ts`, `domain/tests/commands/messaging.test.ts` and `web/tests/whatsapp.test.ts`, `e2e/visits.spec.ts`, `e2e/project-visits.spec.ts` |

### Do not touch
- An agent's prompt, facts, eval set or settings.
- Which visits an end cancels, `seenVisits`, and the refusal of draft replies: `fu-visits-end` owns them.
- The booking message's and the reminder's own rules (point 4 only stops a stale one); quotes; the holding of marketing templates; the crew's notice.
- `app.merge_customers()` (`fix/fu-joined-customers`).
- Who may cancel a visit, and who may see a number.

### Review checklist
- [ ] Nobody is told twice: the event twice, two workers at once, a hand cancel beside an end.
- [ ] Nobody is told of somebody else's visit: another project's, another customer's, another company's; the message goes only to the project's own customer, on that company's chat.
- [ ] Several visits of one act are one message, with only confirmed visits still to come.
- [ ] No message after STOP or a consent taken back, also between queuing and sending.
- [ ] No message for a hold, a move, a proposed visit or one whose time has come.
- [ ] A stale booking message or reminder is not sent after the cancellation; a cancellation is not sent when somebody comes at that time after all.
- [ ] Every way not to be told brings one notice, to the right person, also when the platform cancelled.
- [ ] The question's answer is the queue's own answer; it gives no number and no customer to one who may not read them.
- [ ] The message holds no reason, no promise of a new day, no person's name.
- [ ] The draft replies and the sentences of `fu-visits-end` do not say the opposite: "the people of that visit who can sign in are told" is about our people, the new sentence about the customer.
- [ ] Quotes, bookings, reminders and the crew's notice behave as before.
- [ ] The functions are redefined from `main`'s latest text, and the check constraints keep every value `main` has.
- [ ] No migration number in code; copy lint passes; the documents above say what is so.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-visit-cancelled <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-visit-cancelled blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
Same files on other branches, on 23-12-2026. Take `main` in before you start.

| Branch | What meets yours |
|---|---|
| `fix/fu-visits-end` | everything here stands on it; the build waits for it |
| `fix/fu-leave-cancel` | `schedule-slots.ts` (one line in `cancelSlot`) and `events/registry.ts` |
| `fix/fu-joined-customers` | the project's customer after a join; no file in common but the testing lists |
| `fix/fu-orders-without-prices`, `feat/vs-leads` | `packages/contracts/src/whatsapp.ts`, other lines |

## Report

### 23-12-2026, the lead's answers

Every mark (lead to confirm) stands as recommended. The outline's two lines were wrong and are struck out: a hold cancels nothing and tells nobody; the message goes at once. In short: `projects.visit.cancelled` gains `cancelledBy` and `visits`; at most three days are named, then "and 2 more"; a booking or reminder that is no longer true is not sent, with `visit_changed`; the notice `visit_cancel_not_told`; one fixed sentence in the order's question; a completed project's customer is told too; and a customer whose booking message was never made is told anyway. The template's proposed words go into the client's pack beside the others, in English, for Meta's approval. The build opens when `fix/fu-visits-end` has reported its fixes.

## Review
