# A customer hears that their visit is cancelled

| | |
|---|---|
| Branch | `fix/fu-visit-cancelled` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B: a message to customers ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026; briefed by seat 10 (lane 736), Opus 5.6 at high; built to the early check by seat 10 (lane 741), Opus 5.6 at high; the screens by seat 10 (lane 759), read and checked by seat 12 (lane 820), finished by seat 6 (lane 848), reviewed by seat 11 (lane 884), fixed by seat 16 (lane 891), all Opus 5.6 at high |
| State | built, reviewed and its findings fixed on 24-12-2026 |
| Next step | the prep: take `main` (#485 on), the pictures |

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

### 23-12-2026, seat 10 (lane 741): early check
In the cloud, on 54331. Points 1 to 5, and the check of point 6 with its tests. No screen, and nothing of an agent's prompt, facts, evals or settings. Skill: the checklist of `add-command`, read as a file.

**It stands on** `fix/fu-visits-end` at `ed84f86ec` (its fixes, with its report still a draft: "checks still running") and on `fix/fu-phone-signout` at `b71ceea69`.

#### Migrations
| Number here | What | Undo |
|---|---|---|
| 0447 | `fu_visits_end`, 0446 on its own branch, the same SQL byte for byte | take its own number back |
| 0448 | `fu_visit_cancelled`: the new values of five checks, added `NOT VALID` | move after `main`'s last with `renumber-migrations.mjs` |
| 0449 | `fu_visit_cancelled_rls`: validates them; the functions | the same |

- **Not 0451, as the lane said:** `assertAllApplied()` (`packages/db/src/migrate.ts`) refuses a gap in the numbers ("idx 451 should be 448"), so mine follow the last one. Journal times are in order.
- **Redefined:** `app.whatsapp_queue_milestone()` from 0380 and `app.whatsapp_send_extras()` from 0296, the last definition of each in the tree. No migration from 0444 to 0447 redefines a function or a check that these two do.

#### What was built
| Point | Where |
|---|---|
| 1, the milestone | `packages/contracts/src/whatsapp.ts`, `packages/db/src/schema/whatsapp-milestones.ts`, 0449. The queue and the check ask the same internal functions, closed to every login role: `app.whatsapp_milestone_template()`, `app.whatsapp_customer_chat()`, `app.visit_time_taken()`, `app.whatsapp_milestone_repeat()` |
| 2, the event's two fields | `VisitCancelledPayload` in `packages/contracts/src/projects/visits.ts`; `schedule-slots.ts`, `end-visits.ts` |
| 3, the handler and the days | `handleVisitCancelled()` in `workers/messaging/milestones.ts`, `workers/events/registry.ts`, `workers/qstash.ts`; `cancelledVisitWords()` in `packages/domain/src/projects/visits.ts` |
| 4, a message no longer true | `visitMessageStands()` beside it, `messaging/send-checks.ts`, `workers/messaging/send.ts`; the refusal `visit_changed`, decided right after the STOP |
| 5, the notice | `visit_cancel_not_told`: `notifications.ts`, `notify.ts`, `screens/notices.ts`, `en.json`; `tellNotReached()` in `send.ts` takes the place of `tellQuoteSender()` and does the same for quotes |
| 6, the check only | `app.visit_cancel_check()`; no query, action or screen reads it yet |

Documents: DATABASE, API §6, SECURITY §11, phase 2, phase 4 §8.2, INCIDENTS §23, `docs/data`.

#### Tests
| Suite | Tests | On the old code |
|---|---|---|
| `packages/domain/tests/commands/visit-cancelled.test.ts` | 19: each act's events, the milestone's rules, the check against the queue for each reason, who may ask, the notice, the races with two transactions really open | 19 failed |
| `apps/web/tests/visit-cancelled.test.ts` | 22: through the workers, from the event to the sent message or the notice | 20 failed; 2 passed and must stay so (a visit whose time has come; a time booked again first) |
| `send-checks.test.ts`, `projects/visits.test.ts` | 1 and 8 new units; the days are run through the text filter and the masking for 1,500 starts | written with the code |

One of the 19 failed at first for a wrong reason (my own set-up met the visit guard); I rewrote it before the build. Existing tests that name the event's whole payload or the message's extras follow the new fields (`schedule`, `project-end-visits`, `whatsapp-quotes`), and the sweep and the grants list hold the new functions.

#### Plans
As the migrator, on 20,000 made-up customers, 40,000 visits, 40,000 message records and 20,000 messages, rolled back.

| Read | First | Again |
|---|---|---|
| `app.visit_cancel_check()` | 6.4 ms | 1.2 ms, 89 buffers |
| `app.whatsapp_send_extras()` | 6.1 ms | 2.7 ms, 71 buffers |
| inside it: `whatsapp_milestone_sends_message_idx`, then `schedule_slots_project_idx` | | 0.07 ms |
| a visit at the same start: `schedule_slots_project_idx` | | 0.02 ms |

#### Checks, on the final tree
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 |
| lint | clean: `packages/contracts`, `packages/db`, `packages/domain`, `apps/web`; the web folders changed after that run were linted again |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| unit tests | contracts 382, db 240, domain 4,329, web 2,652 and 1 skipped, field 300; none failed |
| `pnpm db:generate`, `db:docs`, `machines:docs` | nothing left to write |
| `pnpm test:security` | **not green: three tests failed, none by this slice's code (below).** db 3,857 passed, 2 failed. That stopped the run, so I ran the other two parts by themselves: domain 3,144 passed, 1 failed; web 884 passed, 3 skipped |
| `pnpm build`, `pnpm --filter web js-budget` | passed; 137 pages within budget |
| `check-doc-links.py` | one orphan, `docs/runs/phase7/vs-kit.md`, which came with the line |

**The three failures**

| Test | Cause | Who |
|---|---|---|
| `phase4-sweep.test.ts` "answers its control" | `app.hold_visit_project()`, `app.hold_visit_reply_project()` and `app.visit_replies_of_ended_projects()` stand in the sweep without a control that gets an answer | `fu-visits-end`. Its branch has the same entries, and its own full suite was still running when I looked |
| `right-deciders.test.ts` "is really asked" | `app.hold_visit_reply_project()` refuses a stranger and is not in `REFUSES_A_STRANGER` | `fu-visits-end`, the same |
| `domain/tests/security/shared-writes.test.ts` | `agents.inbox.reject` and `.dismiss` are missing from the list. A probe finds the same with the line's own `inbox.ts` | the line at `b71ceea69`; mended on `main` since, in `cf4c09d00` |

`tax.test.ts` did not fail. Not run: journeys and pictures, since there is no screen yet.

**`main` has moved since:** it holds #471 and #472, ends at 0446, and took the phone's sign-out back out (`e77d556f6`). This branch still holds the sign-out from `fix/fu-phone-signout`, so the prep must look at that when it takes `main` in.

#### Choices the brief did not settle
- **STOP goes before `visit_changed`:** a waiting cancellation whose customer stopped messages brings the notice, even when somebody comes at that time after all.
- **A cancellation is compared with the last visit it names only.** Several are named only when a project ended, and an ended project takes no new visit.
- **A renamed or changed person makes a waiting booking message stale too,** since the message names them. The visit's next event sends the right one, but a mere change of the engineer's name sends none.
- **The log line** `messaging.quote_refusal_notice_failed` is now `messaging.refusal_notice_failed`, since it serves both. Nothing else read it.

#### Left for the next stage
The sentences in the questions (point 6), the order's fixed sentence, the help pages, the client's pack with the template's words, and the journeys.

### 24-12-2026, seat 12 (lane 820) and seat 6 (lane 848): done
In the cloud, on 54335 and then on 54332. Seat 12 read the code and ran the suites; seat 6 ran the whole lint, a new build, the journeys and the look. Skill: none new; the change adds no command or table since the early check.

**`main` is in** (#475, `4ca005c5c`). The slice's two migrations are 0455 and 0456, after the last of `main` at #475, and `pnpm db:generate` writes nothing. `app.whatsapp_queue_milestone()` differs from 0380 and `app.whatsapp_send_extras()` from 0296, their latest in the tree, only by the lines of this slice; each of the five checks keeps every value it had and gains one. No key stands twice in a shared list.

#### Seat 10's work, read against the brief
Read in the code by seat 12; the look is below.

| Part | Verdict |
|---|---|
| **Cancel visit** on the schedule | whole: read when the question opens, only for a confirmed visit still to come; the button waits for nothing |
| The four questions that end a project | whole. The answer is a read of its own (`visitCancelCheck()`), not a field of `visitsToCome()`: that read holds the button back until the count is known, and this answer must not |
| The order's one sentence | whole |
| The template in **WhatsApp templates** | whole: the label, the helper, one blank |
| The client's pack | its new paragraph stood against the table with no empty line, so it was drawn as a row of the table; mended |
| The help | the schedule, projects and templates pages whole; the **Subsidy approvals** page said nothing of the customer; added |
| DATABASE | it cited the slice's old migration numbers; mended |
| The journeys | the Project Manager's whole. The other is the General Manager's, who runs projects too: no role of the seed only books visits, and such a person cannot open the schedule (below) |

`apps/web/tests/no-order-amounts.test.ts`, new on `main`, lists what every milestone sends: it has the cancellation's days now.

#### Checks, on the merged code
| Check | Result |
|---|---|
| `pnpm typecheck` | passed |
| unit tests | contracts 382, db 240, domain 4,432, web 2,803 and 1 skipped, ui 253, tokens 209, voice 51, voice-agent 71, tally-connector 148 and 1 skipped, copy-lint 20; none failed |
| `pnpm test:security` | **all passed**: db 3,898, domain 3,322, web 881 and 3 skipped (skipped before too) |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| `pnpm db:generate`, `db:docs`, `machines:docs` | nothing left to write |
| `pnpm build`, `pnpm --filter web js-budget` | passed; 137 pages within budget |
| `check-doc-links.py` | one bad path, `main`'s own, in `fu-label-files.md`: a branch's name written as a path |
| `pnpm lint` | passed (seat 6, 24-12-2026) |

After seat 12's suites only documents and one help sentence changed: the help's and the two dialogs' unit tests ran again (80 passed), and copy lint is clean.

#### Journeys (seat 6, on 54332, pictures not compared)
| Run | Result |
|---|---|
| New seed: `visits`, `project-visits`, `orders` (its name also picks `purchase-orders`), the sign-ins; three browser projects | 82 passed, none on a second try |
| The same database afterwards: `projects`, `subsidy`, `project-handover`, `schedule`, `notifications`, `whatsapp-quotes`, `field-notices`, `messages`, `help` | 133 passed, 6 skipped by the specs themselves, **3 failed**: `projects.spec.ts:31`, once in each browser project |
| Seeded again, the projects made by the run before dated back by hand: `projects` alone | 31 passed |

**The three failures are not this slice's.** `/projects` shows 50 rows, newest change first, and that journey's project stands 46th to 48th by the first seed's own times. The first run had cancelled three projects on this database, which put them above it. CI gives each browser project a database of its own, where one is cancelled. This slice's three seeded projects are dated April and come last. Two or three more seeded projects of today's date from any slice would make it fail in CI: the lead may want the journey to filter its list.

#### The look (seat 6)
On the production build, on a computer and a phone, light and dark, each as the person meets it. The accessibility check passed on every question with its answer read or failed.

| Where | States seen |
|---|---|
| **Cancel visit** on the schedule | told; stopped messages; never agreed; no approved template; being read; not read, with the customer's number and without it |
| **Cancel project** | told, with 2 confirmed visits and 1 proposed; only a proposed one, where nothing is said of the customer; no chat; being read; not read |
| **Complete project**, **Subsidy received**, **Cancel project** on the Subsidy tab | no chat |
| **Cancel the order** | its fixed sentence |
| **WhatsApp templates**, the notice, its line in the notification settings, the chat with "The visit had changed before this was sent." | as they are |

- Nothing is cut off or out of line, and the button works in every state. The words keep to design system §11.
- A template not chosen reads the same as one not approved, by the same key, so only the second was pictured. The no-chat answer on the schedule is the journey's.
- The client's pack was read as a document: the words stand under their table, apart from it.
- **Mended:** the help of **WhatsApp templates** said that whoever cancelled the visit is told to call. When an order was cancelled it is the project's people, and it says so now.

#### Somebody who only books visits
No journey can be made honestly, and not only for want of a role:
- All eleven staff roles are held by people the other journeys sign in as. Saving a role signs all of them out, which `roles.spec.ts` avoids for that reason.
- Tried by hand on this slot: the Executive gave HR Admin **Schedule engineer visits** in Admin › Roles. The menu then showed **Visit schedule**, and the page said "You don't have access to this." The page reads `listProjectPeople()`, which asks for `projects.write` (`packages/domain/src/queries/projects/list-projects.ts:474`). It is so on `main` too.
- So today only a person who also runs the company's projects can use the schedule. The rule for the other person is held by the test of `visitCancelCheck()` on both pools (`visit-cancelled.test.ts:442`).

#### Questions for the lead
| Question | Recommendation |
|---|---|
| The dialog shows "+91 … (asked not to be called)" for a number on the DND list or a customer who refused calls, and the new sentence beside it can say "Please call them." The words are the brief's, so I left them. May the office call about the customer's own visit? | The owner decides. If yes, the number's note stays and the two are both true; if no, the sentence needs a second form without the call |
| The right to schedule visits gives a menu entry to a page that refuses | A slice of its own: let `listProjectPeople()` answer a person who schedules too |

#### For the prep
- **Pictures to make**, each for the three browser projects:
  - new: `visit-cancel-customer-told` (`visits`), `visit-cancel-customer-not-told` (`project-visits`);
  - changed: `project-cancel-visits-dialog` (`project-visits`), `whatsapp-templates` (`whatsapp-quotes`), `notification-settings` (`notifications`).
  - Named from the code: no picture was compared here, and none was made.
- **`main` has moved** to #481 since this branch took it (#475), and it is not taken in here. Its `fu_teams` holds 0455 to 0458, so this slice's 0455 and 0456 must move after them. None of the four names a function or a check this slice redefines.
- The database on 54332 is used: the look wrote visits and notices into it.

#### Not done
Nothing of the brief is open but the questions above and the pictures.

### 24-12-2026, the owner: the call about the customer's own visit

When a confirmed visit is cancelled and WhatsApp may not be used, the office may call a customer who asked not to be called, once and about that visit alone. "Please call them." stays; beside a number with the note it says that the call is about this visit only.

### 24-12-2026, seat 16 (lane 891): the fix round
In the cloud, on 54332. No skill was loaded: the round adds no command and no table. Every fix had its test first, and each was seen to fail on the code before it (26 cases of `apps/web/tests/visit-cancelled.test.ts` failed at once on the reviewed migrations and code; the others are named in their rows).

**One place says what the customer was really told of a visit:** `app.visits_told()`, closed to every login role: the start and the chat of the last `visit_booked` or `visit_reminder` that WhatsApp took. A message that waits, was held, refused or not delivered does not count. It reads a new column, `whatsapp_milestone_sends.visit_times`, the starts a visit's message names. The words, the clock, the chat, the repeats and the question on the screen all ask it.

| | Done | The test seen to fail |
|---|---|---|
| M1 | The message names the day the customer was told; a move not told yet, and its new day, are not spoken of. While WhatsApp has the move's message and has not answered, the event waits and comes again | "the day named is the one the customer was told": close together, waiting, refused, failed, held, the reminder, several visits, an answer not in yet, somebody else at the time told |
| M2 | Nothing is sent once the first time a message names has come: a new refusal, `visit_time_passed`, at the last step, in the queue and in the handler. A cancellation then tells the office to call, also when the time told had passed though the visit had been moved to a later day | "nothing is sent once the time the customer was told has passed" (7 cases); `visits.test.ts` and `send-checks.test.ts` |
| M3 | A chat on a number out of use is no chat, in the shared function, so for all eight milestones it chooses a chat for. The question on the screen says so. The same rule went into the two places that copy it: the quote's own question (`quoteWhatsAppReadiness()`), which now says "no chat" before the press, and `app.field_alert_counts()`, which would have counted such a customer's reminder as left out every hour | per milestone: `visit_cancelled`, `visit_booked` and `visit_reminder` (visit-cancelled), `installed` and `handover_kit` (handover-milestones), `quote_sent` and `order_confirmed` (whatsapp-quotes), `dispatched` (dispatch); `field-alert-counts.test.ts` |
| M4 | A message WhatsApp does not take at once tells the office. **A failure WhatsApp reports later told nobody; it tells them now too** (`handleStatus()`), once, so the help is true. Not when somebody comes at that time after all. Quotes stay as they were | "WhatsApp does not take the message" (2 cases) |
| L1 | Equal starts are named once; a time already called off on that chat, and not told of again since, is `already` | "one time is told once", `visits.test.ts` |
| L2 | The cancellation goes to the chat the booking went to, and the question asks of the same chat. The reminder keeps today's rule, the latest chat | "the chat the booking went to" |
| L3 | The project's people, when whoever cancelled may get no notice (`app.notice_visit_cancel_people()`) | "who is told to call" |
| L4 | No notice when the customer was erased and no number of theirs is left | the same, with the real erasure commands |
| L5 | Stays, as the lead answered | |
| L6 | The pack's row says approved **and chosen for each company** | |
| L7 | DATABASE names the final migrations, 0466 and 0467 | |
| The owner's answer | Beside a number with the note, **Cancel visit** says "(asked not to be called; you may call once, about this visit only)" when WhatsApp cannot tell them, and only then. The notice shows no number, and neither does the project it opens, so the notice says it in words: "If they asked not to be called, call once, about this visit only." The help says it too. **No dial rule was touched** | `customer-told.test.tsx`: a customer with the note, one without it, and one WhatsApp tells |

#### Decisions the lead should know
- **A customer never told of the visit on WhatsApp** is still told that it is cancelled, by the visit's own time: the lead answered so before, and the office often gives the time by phone.
- **A late booking or reminder tells nobody.** Its visit has begun or is over; a call then helps no one, and the chat says "The time of the visit had come before this was sent."
- **A visit cancelled after its own start** is in the event now: a customer who was told a later day still waits. When both times had passed before the cancel, nothing is sent and nobody is told, as before. The question on the schedule says nothing of such a visit, as today.
- **The call button for a customer with the note:** the schedule shows the number as text, never as a link; the customer's page the same. The calling screen refuses every call to a customer who withdrew consent to calls (`call_consent_withdrawn`), whatever it is about, so the one call the owner allows is dialled by hand. A number only on the do-not-disturb list may get a service call with consent.
- The merge joined two edits of one sentence, **Cancel the order**: `main`'s new words on what is kept, then this slice's on the customer.

#### The numbers
The migrations are `0466` and `0467`, timed after the last of `main` and of `fix/fu-missing-papers`. `main` was taken in once, at #482, where it ended at 0460: 0461 to 0465 were left free for `fix/fu-missing-papers`, and the journal's own count (`idx` 461 and 462, and the two snapshots) stayed without a gap, which `journalProblems()` asks for. Each function, check and foreign key this slice writes again was compared with `main` and with `fix/fu-missing-papers`: neither changes one of them.

**`fix/fu-missing-papers` merged while the last suite ran (#485), and is not taken in, as asked.** Tried in a copy that is thrown away: `renumber-migrations.mjs` gives the same two numbers, now with a journal that has no difference between name and count, so DATABASE needs no change. Conflicts, all small: `docs/data` and the snapshots (generated), and the imports of `packages/db/src/testing/index.ts` and `packages/domain/tests/commands/dispatch.test.ts`, a union, with the two WhatsApp helpers exported once (this slice's line).

#### Checks, on the merged code (`main` at #482)
| Check | Result |
|---|---|
| `pnpm test:security` and `db:verify`, a clean run on 54340 on the final code | rc 0, **all passed**: db 3,907, domain 3,472, web 959 and 3 skipped (skipped before too) |
| `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm copy-lint` | passed |
| unit tests | contracts 382, db 242, domain 4,448, web 3,320 and 1 skipped; none failed. The other packages have no change of this round |
| `pnpm db:generate`, `pnpm db:docs` | nothing left to write |
| `pnpm build`, `js-budget` | passed; 138 pages within budget. Run before the last commit, which changes one test file alone |
| `check-doc-links.py` | one bad path, `main`'s own (`fu-label-files.md`) |
| Journeys on a fresh 54332, light, dark and phone, pictures not compared: `visits`, `project-visits`, `schedule`, `orders`, `notifications` | 80 passed, 2 skipped by the specs themselves |
| Seeded again: `whatsapp-quotes`, `messages`, `project-handover`, quotes, help | 102 passed, 4 skipped by the specs themselves |

**Reads:** `app.visits_told()` for a project with 20 visits, among 60,000 other records and 60,000 messages: 3.6 ms (`EXPLAIN (ANALYZE)`), by the unique key and the messages' primary key; `app.visit_times_called_off()`: 0.8 ms.

#### For the prep
- Pictures: seat 6's list stands. No other picture holds a sentence this round changed: the three schedule sentences that differ are not in one.
- Follow-ups, not touched: payment reminders and document requests choose a chat of their own and can still pick one on a number out of use; a message already queued when its number is put out of use still waits.

### 24-12-2026, the lead: the fixes are accepted, one last look

M4's second half (a failure WhatsApp reports later told nobody) is a find of its own. The decisions stand, all five. Payment reminders and document requests that can pick a chat on a number out of use go to `fix/fu-chance-tests`' neighbour list as a follow-up of the lead's. Seat 5 looks once more; then the merge line, behind `feat/vs-print`.

### 24-12-2026, seat 16 (lane 958): the two new pictures

Made in the Linux image on `63c436938` (code as at the merge of `main`, `75e306c9a`), on a build of that commit, one project at a time: a fresh database on 54333 to write them (`--update-snapshots=missing`), then another fresh one to compare them, with no update flag. Both spec files ran whole each time. `main` was not taken in and no other picture was written.

| Project | Written | Compared on a second database |
|---|---|---|
| desktop-light | 27 passed, 1 failed | 27 passed, 1 failed; both new pictures match |
| desktop-dark | 27 passed, 1 failed | 27 passed, 1 failed; both new pictures match |
| phone | 27 passed, 1 failed | 27 passed, 1 failed; both new pictures match |

**The one that failed, the same in all six runs:** `project-cancel-visits-dialog` (`project-visits.spec.ts`), a stored picture this slice changes: the question now holds "The customer is not told: they have no WhatsApp chat with this company. Please call them.", so it is taller (428 to 484 pixels on a desktop, 560 to 636 on the phone). It was that journey's only error on its first try; the second try stops earlier, since the first had already cancelled its project. Not updated here: the lead takes it from GitHub's run. No other picture of the two files differed.

**What they show,** each looked at in light, dark and phone:
- `visit-cancel-customer-told`: the booked visit's details with **Cancel visit** pressed once: "The customer is told on WhatsApp.", the empty reason, **Back** and **Cancel visit**.
- `visit-cancel-customer-not-told`: the same for a customer with no chat: "The customer is not told: they have no WhatsApp chat with this company. Please call them."

The text is whole in all six, nothing overlaps, and the dark ones read clearly. On the phone the heading and the sentence wrap and the buttons are stacked. Every name, number and day is the journeys' own, the days fixed in 2098, so nothing changes from day to day. The customer in the second has "No number saved" beside "Please call them": that is the seed's customer, who has no number, not a fault of the picture.

## Review

### 24-12-2026, seat 11 (lane 884)
Read at `e2fbd6788` against `main` at `c02a70fa5` (#481) and `feat/vs-shell`. Every row marked *confirmed* was shown by running the real commands, event workers and messaging worker on 54332, with WhatsApp stood in for, in a test that is thrown away.

**No critical or high finding. Four medium ones say something untrue to a customer or to the office, so I would fix M1 to M4 in this slice: each is small.**

| | Severity | Finding | Failure | Fix |
|---|---|---|---|---|
| M1 | medium, confirmed three ways | **The wrong day.** `handleVisitCancelled()` (`apps/web/src/workers/messaging/milestones.ts`) names the visit's last start, not the one the customer was told | Told Saturday; the visit is moved to Sunday; it is cancelled before Sunday reached the customer. They get "Our team will not come on Sunday" and wait at home on Saturday. It happens when the move and the cancel come close together, when the move's message is still waiting (point 4 then refuses it as `visit_changed`), and with no hurry at all when the booking template is paused or its message was refused or failed | Read the start of the last `visit_booked` or `visit_reminder` that was really sent for the visit (`whatsapp_milestone_sends`, its message's status). When it is another one and still ahead, name it too |
| M2 | medium, confirmed | **Sent after the visit's time.** `visitMessageStands()` (`packages/domain/src/projects/visits.ts:120`) does not look at the clock. The handler and the queue do; the last step does not | The message waits (WhatsApp down, the chat over its hourly limit, a dead letter sent again) and reaches the customer hours after the visit's time: "Our team will not come on Thursday, 2:47 pm" at 7:47 pm | Pass the time in and refuse when the visit's start has come. It mends a late booking message as well |
| M3 | medium, confirmed | **The company's WhatsApp number is out of use.** `app.whatsapp_customer_chat()` does not look at the chat's channel, so the question answers `queued`, "The customer is told on WhatsApp." The messaging worker then throws "WhatsApp is not set up here" at each try, the message stays queued, and nobody is told to call | Seen on the screen too: with the number archived, **Cancel visit** still says that the customer is told. Not only an archived number: `org.entity_channel.set` archives the old number when a company changes it, and older chats stay with the old one. Every customer who last wrote to it is promised a message that never goes | In the shared function, a chat whose channel is not in use is no chat to send on. That changes every milestone's outcome from a stuck message to `no_chat`; if that is too wide here, do it for `visit_cancelled` alone, as `whatsapp_milestone_repeat()` does |
| M4 | medium, confirmed | **WhatsApp refuses the send at once.** `send.ts` records `failed` and tells nobody | The brief leaves out a failure *reported after* sending; this one is known in our own worker. The help (`projects-schedule.md`) promises "If it later turns out that the customer was not told, you get a notification to call them", and so does the question's unread sentence | Call `tellNotReached()` there for `visit_cancelled`, quotes left as they are. A failure reported later by WhatsApp still tells nobody: say so in the help, or tell them there too |
| L1 | low, confirmed | **One time twice.** Two confirmed visits of a project may start together (an engineer and a crew) | The project ends: "Saturday 26-12-2026, 12:47 pm and Saturday 26-12-2026, 12:47 pm". Both cancelled by hand before the worker ran: two messages, word for word the same. The same when a visit is booked again for its time and cancelled again while the first message waits | Take equal starts once in `cancelledVisitWords()` (one line). For the second, answer `already` when a `visit_cancelled` of the project and that start is queued or sent since the last booking |
| L2 | low, confirmed | **Another person of the same customer.** The message goes to the chat with the latest message, not to the one the booking went to (`threadId: null`) | The farmer got the booking; his son wrote from his own number since. The son is told that nobody comes; the farmer is not. The reminder has the same rule today | Name the thread of the visit's sent booking; the function already prefers a named one |
| L3 | low, confirmed | **Nobody is told when whoever cancelled has gone.** `app.write_notices()` leaves out a person with no role in the company or a switched-off account, and the notice has no other receiver | Someone cancels and leaves that day; the customer has no chat: no message and no notice | Fall back to `app.notice_project_people()` when `cancelledBy` may not get notices |
| L4 | low, confirmed | **An erased customer.** Their chat has no number, which reads as `no_chat` before the queue and `opted_out` after it | The office is told to call a customer whose name and number are gone | No notice when the customer was erased. Rare: note it, or leave it |
| L5 | low, read | **A refusal recorded, then a stop** before the notice (`send.ts`): a second delivery finds the message refused and skips it | Nobody is told. The code says so, and quotes are the same | Leave, or tell first and record after, since the notice has its own key |
| L6 | low, read | **The client's pack** (`exit-gate-actions.md`, J5 and J9) asks for the template *approved*, not *chosen*. S3's row says "chosen in Settings › **WhatsApp templates**" | An approved template that nobody chose sends nothing (`not_mapped`) | Add "and chosen, for each company" to the row |
| L7 | low, read | **DATABASE** line 154 gives `app.visit_cancel_check()` the migration 0454 (the dealers' orders); it is in 0456 | A reader opens the wrong file | One number, with the prep's renumbering |

#### Each way a visit ends
Counted per customer, after each event was delivered twice and every waiting message was put through the messaging worker.

| The way | The customer gets | The office gets (beside each crew's own notice, once) |
|---|---|---|
| **Cancel visit**, one visit | 1 message, its day | nothing |
| **Cancel visit**, two visits one after another | 2 messages, a day each | nothing |
| Two people press at once | 1 message; the second press is refused | nothing |
| **Cancel visit** beside **Cancel project** | 2 messages, about different visits | nothing |
| Project cancelled: 5 confirmed, 1 proposed | 1 message: three days "and 2 more" | nothing |
| Project completed | 1 message | nothing |
| Order cancelled | 1 message | nothing; with no chat, 1 notice to the project's owner |
| Subsidy received, subsidy cancelled | not run: the same function (`cancelVisitsToCome()`) | |
| Moved | the booking again with the new time; no cancellation | nothing |
| Moved, then cancelled before the move reached them | 1 message with **the wrong day** (M1) | nothing |
| Project held | nothing; the visit stands | nothing |
| A proposed visit; a visit whose time has come | nothing | nothing |
| Leave, and an assistant | cannot cancel a visit: leave writes only time away, and the command is for people only | |
| The customer joined to another, before the cancel or while the message waits | 1 message, on their own number | nothing |
| No chat, never agreed, STOP, template not chosen or not approved | nothing | 1 notice, to whoever cancelled or the project's people |
| STOP, or the template paused, while it waits | nothing | 1 notice |
| Number out of use; WhatsApp refuses the send | nothing | **nothing** (M3, M4) |
| Booked again for the same time before it went | the booking alone | nothing |
| Booked again for another time before it went | both, both true | nothing |
| Whoever cancelled has left | nothing (no chat) | **nothing** (L3) |

**A stop between the queue and the send:** the message and its job are written in one transaction, so the job comes again and the message goes once (the claim). A stop between a held record and its notice is tried again and told once (the slice's own test).

#### Wrong day, at the edge of the day
Visits at 18:29 and 18:30 UTC on 27-12-2026 read "Sunday 27-12-2026, 11:59 pm and Monday 28-12-2026, 12:00 am". The words are India's time throughout; the comparisons are of instants.

#### At 23:30
- **No written rule forbids it.** PRD TEL-04, SECURITY §7 and `dial-policy.ts` set 9 AM to 9 PM for **calls**. PRD NFR-06 says only "WhatsApp policy", and quiet hours (RPT-04) are a staff member's own, for push. No decision speaks of the hours of a WhatsApp message, and the lead answered "the message goes at once".
- **Nothing stops it:** with the worker's clock at 23:30 IST the message was sent.
- **What does meet a rule is the other half.** At 23:30 the question and the notice say "Please call them.", and calls to customers are allowed only from 9 AM to 9 PM. It reads the same for a customer who refused calls, of whom other screens say "Do not call them."

#### The migrations
- 0455 and 0456: `main` has files of both numbers (`fu_teams`, to 0458) and `feat/vs-shell` goes to 0460. The prep moves them after the last one, with DATABASE's numbers.
- `app.whatsapp_queue_milestone()` compared with 0380 and `app.whatsapp_send_extras()` with 0296: the latest text of each on `main` and on `feat/vs-shell`; no other branch on GitHub redefines one of them, or a check, from 0440 on. Only this slice's lines differ. The five checks lose no value and gain one each.
- A trial merge with `main` conflicts only in generated files (`docs/data`, the two snapshots, the journal); with `feat/vs-shell`, in `en.json` too.
- The new functions: an empty `search_path`; the internal ones closed to every login role; `app.visit_cancel_check()` refuses an agent and anyone without the right, and answers null outside the request's companies.

#### The words, as a farmer reads them
> Your site visit is cancelled. Our team will not come on Thursday 03-12-2026, 10:30 am. If you have a question, reply here or call us on ...

- Plain, and right for one visit. The template is English, as every template is (ADR 0014); the repository holds its name and its one blank, and the client or the owner writes it in WhatsApp Manager.
- For several, the comma inside each day and between the days runs together: "Saturday 26-12-2026, 12:46 pm, Sunday 27-12-2026, 12:46 pm, Monday 28-12-2026, 12:46 pm and 2 more". "at" in place of the inner comma would part them, for this message alone; the booking message uses the same words. A choice for the lead.
- "and 2 more" leaves two days unnamed. The message says to ask, so it is no finding.
- Before the first message can go, for each company: its number, the template registered in Settings, approved by Meta, and chosen. The pack says all but the last (L6).

#### Questions
| For | Question | Recommendation |
|---|---|---|
| The owner | A visit cancelled late in the evening tells the customer at that hour, and tells our people to call when WhatsApp cannot. Is a message at night right, and may they call at night? | The message at once. Add "between 9 am and 9 pm" to the sentences that say to call |
| The owner | May the office call about the customer's own visit when they asked not to be called? | As the builder asked; the calling rules refuse it today |

#### Sound
- One act, one message: the event twice, two workers at once, two people at once.
- STOP, consent, approval and the wrong company: the slice's 22 web tests, the 114 tests of the four domain files it touches, and the sweep and the grants list (491) passed here.
- The tests assert what they name; none is skipped or weakened. No agent's file is touched. The notice holds no name, number or reason.

#### On the screen
The production build on 3032, signed in as the Project Manager: a computer in light, a phone in dark. **Cancel visit** (told; no chat) and **Cancel project** (no chat) each say it above the reason and before the press. Nothing is cut off or out of line.
- A customer with no number reads "No number saved" and "Please call them." together, in **Cancel visit**. True, and rare; no finding.

#### Not checked
- **No journey was run.** I read `visits.spec.ts`, `project-visits.spec.ts` and the lines added to `orders.spec.ts`: each checks what it names, and none is skipped. No picture was made or compared; the prep's list above stands.
- The states being read, not read, STOP, never agreed and no template were not looked at again: seat 6 saw them, and `customer-told.test.tsx` holds them.
- The whole security suite, lint and typecheck were not run again, nor the plans of the reads measured again: the builders' results stand.
- The message as Meta shows it, and its approval: there is no account.
- The database on 54332 is used: the tests, a seed and three visits set to confirmed by hand.

### The check of the fixes (24-12-2026, seat 5, lane 946)
**Verdict: it can go on the merge line. M1 to M4 and L1 to L4 are mended for every case they were found by, and what is left is low.**

Read at `a3c9cdcd2` against `main` at `7ccf03c51` (#485 and #486 in). Shown by running the real commands, event workers, messaging worker and WhatsApp webhook worker on 54332, with WhatsApp stood in for, in a test that is taken away again. Every event was delivered twice.

#### The review's findings
| | Now | Proof |
|---|---|---|
| M1, the wrong day | mended | `app.visits_told()` in 0467, `milestones.ts:236`; the first table below. Three narrow ways are left: N4 |
| M2, after the visit's time | mended | `visitMessageRefusal()` in `packages/domain/src/projects/visits.ts`; told day 3, moved to day 7 untold, the message waiting past day 3: refused as `visit_time_passed`, one notice |
| M3, a number out of use | mended | `app.whatsapp_customer_chat()` in 0467; the question answers `no_chat` and one notice comes. A message already waiting when the number is put out of use still hangs: N3 |
| M4, WhatsApp does not take it | mended | `not-reached.ts`, `send.ts:293`, `webhooks/whatsapp.ts:557`; at once, by a timeout, and reported later (twice): one notice each |
| L1, one time twice | mended | one message for two visits of one time, also with both cancelled at once and four deliveries at once (6 runs). The mend is silent in one case: N1 |
| L2, another person of the customer | partly | one visit and one booking message: right. Not when the customer's messages went to two chats: N2 |
| L3, whoever cancelled has left | mended | `app.notice_visit_cancel_people()`; one notice to the project's owner, also when they left between the sending and WhatsApp's report. That the owner has left too was read, not run: `app.notice_project_people()` then names those who manage the company's projects |
| L4, an erased customer | mended | the slice's own test with the real erasure commands, run here |
| L5, a stop between the refusal and the notice | left on purpose | as the lead answered. A failure WhatsApp reports later has no such gap: the report comes again |
| L6, the client's pack | mended | `exit-gate-actions.md:130`, "approved and chosen for each company" |
| L7, DATABASE's number | mended, and due again | it says 0466 and 0467, which `main` has given away since: the prep's renumbering |

#### What the customer was told, what the message names, who is told to call
"Told" is what WhatsApp took and did not report as failed. The visit was told for Sunday and moved to Monday.

| The move's message | Told last | The cancellation names | Office |
|---|---|---|---|
| sent | Monday | Monday | nobody |
| waiting (then refused, `visit_changed`) | Sunday | Sunday | nobody |
| refused; failed at once; reported failed before the cancel | Sunday | Sunday | nobody |
| booking template paused, or not chosen | Sunday | Sunday | nobody |
| the cancel's event handled before the move's | Sunday | Sunday | nobody |
| moved away and back, all sent | Sunday | Sunday | nobody |
| **reported failed after the cancellation went** | Sunday | **Monday** (N4) | **nobody** |
| **sent while the cancel is being handled** | Monday | **Sunday** (N4) | **nobody** |

| Other cases | The customer gets | Office |
|---|---|---|
| Project ends: one moved untold, one equal to it, one other, one never told | 1 message, three days, each once | nobody |
| Project ends after the day told of its first visit has passed | 1 message, the day still ahead | 1 notice, rightly |
| The same, and the message then fails | nothing | 1 notice, not 2 |
| Cancellation template not approved, not chosen, or paused while it waits | nothing | 1 notice each |
| Two people cancel at once (4 runs) | 1 message; one press refused | nobody |
| One moves while another cancels, two real transactions, both orders (8 runs) | 1 message, always the day told | nobody |

In all 12 runs of two people the crew was told once.

#### New findings
No critical, high or medium one. All are *confirmed* by a run.

| | Severity | Finding | Failure | Mend |
|---|---|---|---|---|
| N1 | low, from L1's mend | **Booked again for its own time, then cancelled again: silence.** `app.visit_times_called_off()` answers `already` when a sent cancellation named that time and no booking message was sent since | A visit is cancelled by mistake and the customer is told. It is booked again for the same time, and the booking message fails, or its template is not chosen, or its event is not handled yet; the office rings instead. It is cancelled again: the question says "The customer is told on WhatsApp.", no message goes, and nobody is told to call. Before the fix round a second message went | A sent cancellation counts only for a visit that was there when it went: compare the visit's `created_at` with the cancellation's `send_attempted_at`. Two visits cancelled together stay one message |
| N2 | low, what is left of L2 | **Two chats of one customer.** `handleVisitCancelled()` sends one message, to the chat last written to; `app.visits_told()` keeps only the last message of each visit | The booking goes to the farmer, his son writes, and the reminder (or the move) goes to the son. Cancelled: the son is told, the farmer waits. The same when a project ends with one visit told to each, and for two visits of one time. The question says "told", and nobody is asked to call | A message to each chat that was told of a day still ahead; or booking, move and reminder all stay on the visit's first chat. A slice of its own |
| N3 | low, what is left of M3 | **The number is put out of use while the cancellation waits.** `send.ts:244` throws "WhatsApp is not set up here", and the message stays `queued` | The customer hears nothing and nobody is told. The builder named it as a follow-up, for every message; for this one it breaks "you get a notification" | A template message whose chat's number is out of use is refused and told as other refusals are |
| N4 | low, what is left of M1 | **The day is judged once, as the message is made.** The last step does not ask `app.visits_told()` again | (a) The move's message is taken and reported failed only after the cancellation went: Monday is named, and the customer knows of Sunday. The same phone will mostly fail the cancellation too, and then the office calls. (b) The move's message is sent in the moment between its check and its claim, while the cancel is handled: Sunday is named, last word Monday. (c) The move's message ends in a timeout, which "does not prove Meta did not deliver it": it counts as not told | For (b), ask again in `app.whatsapp_send_extras()`, and refuse and tell when the day told is no longer among those named. For (a), when a booking reported failed belongs to a cancelled visit, tell the office. For (c), name both days, or leave it |
| N5 | low | **The question does not know of another visit at the same time.** `app.visit_cancel_check()` does not ask `app.visit_time_taken()`, which the queue does | An engineer and a crew are booked for one time, and one of the two is cancelled. "The customer is told on WhatsApp.", and rightly nothing is sent, since somebody still comes. Only the sentence is untrue | An answer of its own, or no sentence |

**A call though the customer was told** came in one case only: of two visits of one time, the second's event is handled first after that time has come, days late. Not worth a mend.

#### The question before Cancel, against what then happened
The same in every case above but N1 to N5: `queued` for each message that went, `held`, `not_mapped` and `no_chat` where nothing did, and `not_due` for a visit whose told day had passed. For a project with one such visit and one still ahead it says `queued`, and a message and a notice both come. What happens after the press (a failure, a pause) it cannot know, and then the notice came, but for N3.

#### The two migrations against `main` now
- **`main` has redefined nothing of this slice's since the merge base `37cee8df4`.** Its new files are 0461 to 0471. None of them names a function, a check or a column that 0466 or 0467 creates, drops or replaces, and none calls one whose arguments change.
- Found by a search of all of `main`'s migrations: `app.whatsapp_queue_milestone()` is last in 0380, `app.whatsapp_send_extras()` in 0296, `app.field_alert_counts()` in 0401. Compared line by line, only this slice's lines differ; the guards, the company filters and the empty `search_path` stand. The other nine functions are new.
- **Grants:** the six internal functions are closed to every login role. `app.visit_cancel_check()`, `app.visit_messages_told()` and `app.whatsapp_send_extras()` go to `app_user` and `app_reader`, the queue and `app.notice_visit_cancel_people()` to `app_user`; each is revoked from `public` and `readonly_reporter`. `app.field_alert_counts()` is replaced in place and keeps its grants. The two that are dropped first have theirs written again.
- **Checks:** the two notice checks were last written in 0387, the refusals in 0182, the two milestone checks in 0200. No value is lost. They gain `visit_cancel_not_told`; `visit_changed` and `visit_time_passed`; `visit_cancelled`.

**For the prep**
- `main` has its own 0466 and 0467 (`fu_leave_cancel`) and ends at 0471. This slice's two move after it, with DATABASE's lines.
- A trial merge conflicts in twelve files: the generated ones and the two imports named above, and now also `slot-dialog.tsx`, `en.json`, `help/projects-schedule.md` and `07-security.md`.
- `slot-dialog.tsx`: both sides stay, this slice's two constants and `main`'s `book()`.
- `en.json`: `main` moved `noCalls`, `noPhone` and `phoneLoading` of the visit's dialog, and `teamCreate` with its neighbours. Keeping both sides writes those keys twice; keep `main`'s place and add only `noCallsButVisit` there.

#### The tests
- Run here, all passed: the slice's own two files and the four beside them (`handover-milestones`, `whatsapp-quotes`, `dispatch`, `schedule`), `project-end-visits`, `field-alert-counts`, `grants`, `phase4-sweep`: 740 tests. They hold the new rules for bookings, reminders, quotes, dispatches and the handover on a number out of use.
- Each of four mends taken out for a moment was caught by `visit-cancelled.test.ts`: the day told (9 tests fail), the clock (3), the failure at once (1), the failure reported later (1).
- No test holds N1 to N5.

#### Not checked
- The merged code: `main` is not taken in here. The whole security suite, typecheck, lint, build, journeys and pictures were not run; the fix round's results stand.
- The screens were not opened. The question was asked through its own query; that its words are drawn was read, in `customer-told.test.tsx`.
- An assistant's draft reply beside a cancelled visit, and the plans of the reads.
- The database on 54332 is used: it holds the tests' customers and visits.
