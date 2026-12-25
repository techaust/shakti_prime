# fu-stop-kept: a STOP stays in force after its number is erased

**Slice:** a follow-up of `fix/fu-erase-assistants` (finding R2-6). **Branch:** `fix/fu-stop-kept`, from `join/two`. **Tier:** A, two reviews by seats that built none of it. **Model:** Opus 5.6 at high.

## Why
A customer who wrote STOP on WhatsApp gets no message from any company of the group. An erasure, and the nightly clean-ups that take a number away, take the STOP with it: when the same number comes in again by a form, an import or a call, the BOS writes to somebody who said no. The owner decided on 25-12-2026: a sign made from the number with a key, from which nobody can read the number, is kept.

## Settled
- **WhatsApp alone,** as a STOP is today. A call goes by the do-not-disturb check and by consent.
- **For the whole group:** a STOP holds in every company, so its sign has no company.
- **START in the chat, and consent recorded again for that number, take it off.** Nothing else does.
- No screen, no report, no assistant and no copy of a person's records shows the list or its size. A person who types a stopped number reads one plain sentence, and it says nothing of an earlier customer.

## What to do
The builder's own list is in [fu-erase-assistants.md](fu-erase-assistants.md) under "What R2-6 needs". In short:
1. **The key.** One secret of the app: `turbo.json`, `.env.example` (a low-entropy phrase for local use), `hosted-secrets.ts`, `productionConfigProblems()`, DEPLOY's list and `infra/aws/app.yaml`. A mobile number is easy to guess, so the sign is an HMAC with that key and never a plain hash; the database never holds the key and never makes the sign. **The list cannot be made again,** so each sign says which key made it, and a change of key keeps the old one for looking up: write in DEPLOY how, and what losing it means.
2. **The table:** sign, key, day. Follow AGENTS §6: forced row-level security with no policy for anybody, reached only through narrow definers; the testing lists; the retention and the register of processing in `docs/07-security.md`, with why it is kept.
3. **Taking a number away** (an erasure on request, the clean-up of old leads, that of old contacts, and every other way `phone` leaves for good: find them by what they write, not from this list): the app hands the signs of the numbers to the definer. **A number that was stopped and whose sign is missing is passed by and stays until the next night,** and never erased without one; an erasure on request says it could not finish instead.
4. **Every way a number comes in** (the enquiry form and ingest, an import, a typed lead or person, a number added or changed, a call from an unknown number, a WhatsApp message): the number is looked up and stands as stopped in its chat, so that today's checks before each send hold it. Two at once, and a START that comes at the same moment as an erasure, end the same whichever is first.
5. **The privacy words:** one sentence in the notice (`docs/07-security.md` and its page) that a STOP is remembered by a sign the number cannot be read from.

**First the early check:** the ways a number leaves and the ways it comes in, as two tables by file and line, with where the sign is made in each; how the night's rounds get their signs in portions; and what the lookup costs a file of 20,000 rows. Report it as `report: fu-stop-kept early check` and go on without waiting.

`fix/fu-hold-stops`, `fix/fu-files-certain` and `fix/fu-told-whatsapp` touch the same rounds and definers: say in the report which bodies of theirs yours must keep at the join.

## Done when
- For each way out and each way in, a test that fails without it; one that a send to a number that came back is refused in all four companies; one that START and consent take it off.
- No test, log line, audit row, event or error holds a number beside its sign, and a test says so.
- The three suites, a journey for the sentence a person reads, no page limit raised.
- `report: fu-stop-kept done`, with what did not run.

## Report

### 25-12-2026, seat 20 (lane 1210): early check

Cloud, slot 54332, Opus 5.6 at high; skills loaded: none yet. Found by what is written: every function of the migrated database and every statement of `packages/domain/src`, `apps/web/src`, the workers and the seeds that inserts, changes or deletes a row of `contact_phones` or `whatsapp_threads`.

**One finding first, which changes the shape:** a chat is made by one statement alone, that of a message the customer sends (`app.whatsapp_record_inbound()`), and every message we send needs a chat. So a number that comes in by a form, an import or a person has no chat to mark. It is marked on its phone, in a table no request role may read, and `app.whatsapp_number_opted_out()`, the one function every check before a send already asks, reads that mark as well.

**Ways a number leaves,** each in `0523_fu_erase_assistants_rls.sql`:

| Way | Statement | Who runs it | Where the sign is made |
|---|---|---|---|
| An erasure on request | `app.erase_privacy_subject()`: the phones at line 1676, the chats at 1685 | a person with `privacy.write`, `privacy.request.erase` | the command, just before, of the numbers `app.privacy_subject_stops()` names |
| The clean-up of old leads, with the customers, people and chats of all who are joined | `app.anonymise_stale_leads()`: 2183 and 2188 | the night, `crm.lead.anonymise` | the command, for the batch's leads (`app.stale_lead_stops()`) |
| The clean-up of old chats of no customer | `app.anonymise_stale_chats()`: 1053 | the night, with a company's last batch | the command (`app.stale_chat_stops()`) |
| A direct change or delete of a phone | none in the code; `app_user` holds the right to both on `contact_phones` | nobody today | nowhere, so it is refused: a trigger on both tables lets a stopped number go only through the function that keeps its sign |

There is no other: no statement changes a number, undoing an import and joining customers archive and move, and no seed writes one. "The clean-up of old contacts" is that of old leads: contacts go with their customers.

**Ways a number comes in:**

| Way | Statement | Sign made in |
|---|---|---|
| A typed lead; the field app; an enquiry taken over or sorted by triage; an import's rows one at a time | `commands/crm/create-lead.ts:275` | `crm.lead.create` |
| A person added to a customer | `commands/crm/add-contact.ts:49` | `crm.contact.add` |
| An import of customers; a new referral partner | `imports/commit-accounts.ts:171` | `commitAccountBatch()` |
| An import of leads | `imports/commit-leads.ts:256` | `commitLeadBatch()` |
| The enquiry form, Meta and Google lead forms, a website, a call from an unknown number, the lead made from a WhatsApp message | `app.ingest_lead_write()`, `0457:459` | `crm.lead.ingest` |
| A WhatsApp message (the chat itself) | `app.whatsapp_record_inbound()`, `0523:499` | `messaging.inbound.record` |

A consent is recorded in five places (`create-lead.ts:288`, `repeat-enquiry.ts:230`, `consent.ts:133`, `0457:483`, `0156:71`), always for somebody whose number is here by then, so none of them needs a sign.

**The rule that holds it together:** the list holds a sign only while no phone and no chat holds the number. As the number comes in, its STOP moves from the list to the phone or chat; as the last row of it goes, it moves back. So START and a consent work on rows the database can see, and no old sign is left to stop somebody who said yes.

**The rounds' portions.** A batch of the night looks at 75 leads, and at most 100 chats end a company. The command first asks which numbers of just those are stopped, makes their signs, and hands them with the batch, in one transaction. What was stopped since, or is held by somebody at that moment, is passed by for that customer alone and waits for the next night; a run that is stopped goes on at the next batch as today.

**The cost of the lookup, measured** in the database alone, with the function as drafted, on 60,000 phones, 30,000 consents (10,000 withdrawn) and a list of 100,000 signs: 20,000 numbers in 40 portions of 500, 800 of them on the list, take **1.3 seconds in all**, 34 ms a portion and 70 ms the longest. One call a portion, none a row. Not in it: making the signs in the app, and the import around it. Only a stopped number is held under a lock.

**The key.** `WHATSAPP_STOP_KEYS`, `<id>:<phrase>` one after another with a comma between; the first signs, all look up. The lookup refuses when the list holds signs of an id it was not handed: a lost key stops the intake loudly and is never read as "did not stop".

**No number beside its sign in any statement:** signs are handed by the id of the phone or chat they belong to.

**Corrected at 16:50 UTC: the two tables above missed one command.** `crm.contact.update` (`commands/crm/customer.ts:346` and `359` on `df0cac485`) takes a person's numbers off and adds new ones. It names the table by a short name of its own, and my search looked for the full one, so "no statement changes a number" and "nobody today" were wrong. The trigger would have refused such an edit of a stopped number, so no STOP was lost, but the edit would have failed. It is now a way out (`keepStops()`, `app.whatsapp_stops_leave()`) and a way in (`lookUpStops()`), and `stop-signs.test.ts` finds every such statement by any name it gives the table.

### Where it stands

**Built, and green when last run by file on this slot's database (17:05 UTC):**
- The schema (0526) and `0527_fu_stop_kept_rls.sql`; the lists and the register; `whatsapp-stops.test.ts`. The whole db suite ran once: 4,128 passed, 5 failed, all of them lists that had to learn the new names or my own new test; those five files pass since (578).
- The sign and its key (`packages/domain/src/messaging/stop-signs.ts` with its test), and the key's places: `.env.example`, `turbo.json`, `hosted-secrets.ts`, `productionConfigProblems()`, the readiness check `stop_keys`, the owner's two PowerShell scripts. `infra/aws/app.yaml` names no single secret, so it needs no change.
- The ways out and in, START, and a STOP or START whose chat was erased before it was handled: `stop-kept.test.ts` (domain), `erased-chats.test.ts` (web, 35 with its two neighbours).
- The sentence, in the lead form and the two forms of a customer's person, with unit tests; the notice; SECURITY, DATABASE, API, DEPLOY.

**Written, not run:** the last form of the two tests of `crm.contact.update` (their first form sent the page's facts wrongly); the journey in `leads.spec.ts` with its seed `e2e/setup/stopped-numbers.ts`, for which a browser must be asked.

**Under way, waiting for the lock behind another builder's journeys:** each rule taken out once to see its test fail (`faults.py` in my scratch folder; it changes functions of this slot's database and, for a moment each, one source file).

**Not begun:** the domain and web suites; typecheck, lint, build and page weights on the last commit.

**Point 3, as I answer it (not yet tested):** the database can hold it without seeing the key. It decides itself which numbers are stopped, under its locks, and refuses to let one go without a sign for that row. What it cannot check is that the sign is of that number: that is trusted to the app's process, which alone has the key. It does refuse one sign for two numbers and a sign of a wrong shape.

**What the code does not tell:**
- A STOP withdraws every WhatsApp consent of every holder, and a withdrawn consent stops the number by itself. So START must give a consent again (service only, source `whatsapp_opt_in`), or it changes nothing.
- An erasure deletes the phones first and empties the chats after. A consent that had lifted a STOP is found by the phone, so between the two the number looks stopped again: the numbers are judged before either, and the trigger goes by that.
- `ci-journeys.test.ts` holds the journeys' settings to `ci.yml`, which I may not touch. So the key is to have a published local phrase that a runtime which is not hosted falls back to, and a hosted one refuses.
- A list of the stopped numbers in an import's result would let anybody ask about 20,000 numbers at once: only a typed number is to be told.
- The size of the list can be guessed from the catalogue (`pg_class`) by whoever has the app's own database login. No person of the app can reach it.

**The slot's database** holds 0526 and 0527 as I applied them by hand, noted in its journal. Whoever takes over needs a new one.

**Next step:** the rules taken out one by one, then the last checks, then a new database for the whole suite and the journey.

## Review
