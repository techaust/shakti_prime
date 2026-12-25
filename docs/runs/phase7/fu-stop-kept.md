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

### 25-12-2026, seat 20 (lane 1210): the build

Skills loaded: none. I worked from AGENTS §5 and §6 directly.

#### Questions, with what I recommend
1. **A lost key stops every intake of new numbers. Is that what we want?** Built this way because the brief says a missing key must never be read as "did not stop".
   - **What the office sees.** A lead or a person typed in is refused with "New mobile numbers cannot be saved right now. Write the details down and tell your manager, so that it can be put right." An import stops as failed at that batch; the batches before it stay. Customers already on record are worked with as before, and their messages go out.
   - **What waits and what is lost.** WhatsApp messages, Meta and Google forms and calls are stored first and tried again for about two and a half hours, ten tries; then they stand as failed under Integration Health, and *Process again* takes them in once the key is back. **An enquiry from a company's own website is not stored:** the website gets an error, and unless it keeps the enquiry itself, it is lost.
   - **Who is told, and when.** The readiness check is down at once. Sentry's monitor on it asks every minute and emails the owner, so within minutes, once that monitor exists (DEPLOY §1). Each refused lead also writes an error line, which reaches Sentry. Nobody in the office is told but by the sentence.
   - **How likely.** A key that is missing altogether stops the app from starting, so a release with that fault never serves anybody. What is left is an old key taken out too early.
   - **The other way:** take the enquiry in and let its number stand as stopped until the key is back, then look it up. It would be **as safe for the customer**, since nothing can be sent meanwhile, and much kinder to the business. It needs a third state, "not looked up yet", which neither a consent nor START may clear by mistake, and a round that looks those numbers up later.
   - **I recommend the other way, as a slice of its own before the first real enquiry,** because of the website's enquiries. Nothing hosted runs today, so it holds up no merge.
2. **START is one word, "start".** STOP has Roman Hindi forms. Should START have some? They are the client's to give; until then a customer who writes another word stays stopped, and the office can record a consent.
3. **START gives a consent again for service messages alone,** though a STOP withdraws the one for offers too. I recommend leaving it so.
4. **An import does not say which of its numbers stopped.** A list of them would answer about thousands of numbers at once. I recommend leaving it so.
5. **The answer to an erasure does not name the sign.** The notice does. If the lawyer wants it in each answer, it is one line in the case.

#### What is built, by the brief's points

| Point | What | Held by |
|---|---|---|
| 1 The key | `WHATSAPP_STOP_KEYS`, one or more `<id>:<secret>`; an HMAC-SHA256 of the number, read by the function that reads every stored number (`normaliseIndianPhone()`). `stop-signs.ts` | `stop-signs.test.ts`, `deps.test.ts` |
| 2 The tables | `whatsapp_stops`, `whatsapp_stopped_phones`; forced row security, no policy, no grant | `whatsapp-stops.test.ts` |
| 3 Leaving | An erasure, both parts of the night's clean-up, and a number a person takes off | `stop-kept.test.ts`, "a number that leaves" |
| 4 Coming in | Seven ways, each looked up in the same transaction; START and consent; two at once | `stop-kept.test.ts`; `erased-chats.test.ts` with the real webhook handler and erasure |
| 5 The words | One entry in the public notice; the sentence under the lead form and the two forms of a customer's person | `privacy-notice.test.tsx`, `new-lead-form.test.tsx`, `customer-dialogs.test.tsx` |

#### The two tables of the early check, as they are now
**Leaving:** the three of the early check, and `crm.contact.update` (`keepStops()`, then the delete). A direct change of the table is refused by the trigger.
**Coming in:** the six statements of the early check, and `crm.contact.update` (`lookUpStops()` after the insert). `stop-signs.test.ts` finds every such statement in the domain package, whatever short name the file gives the table, and fails on one that does not call them.

#### Who can call what, and what it answers
All are definers with an empty search path, run by `app_user` alone.

| Function | Who | Answers |
|---|---|---|
| `whatsapp_stops_arrived()` | who may write a customer, the lead intake, the WhatsApp platform; only for rows the same transaction and caller wrote | which of those rows stand as stopped |
| `whatsapp_stops_leave()` | who may write that customer | nothing |
| `privacy_subject_stops()` | the handler of an erasure in hand | the numbers of that case that stopped |
| `stale_lead_stops()`, `stale_chat_stops()` | the nightly platform job | the same of its own batch |
| `whatsapp_record_opt_in()`, `whatsapp_erased_word()`, `whatsapp_erased_sign()` | the WhatsApp platform | whether it changed something, or whether anything has the number |
| `whatsapp_stop_keys_known()` | anybody signed in to the database as the app | whether every sign is of a key named; an empty list says yes too |

**Asking about somebody's number** takes entering it: a row in one's own name that stays, with its audit row. The answer is the same whether the number was here before, is here at another customer, or stopped an hour ago.
**The size of the list** is in no answer or error, and no plan can be asked for. Whoever holds the app's own database login could guess it from `pg_class`; Postgres shows that to every login.

#### What is trusted, and to whom
That a sign belongs to the row it comes with: the app's process, which alone has the key. The database decides which numbers stopped, under its own locks, and refuses: a stopped number without a sign, one sign for two numbers, a sign of a wrong shape, a lookup with fewer secrets than the list needs. **It cannot see a wrong sign of the right shape.** An app that signed wrongly would lose STOPs unseen; `stop-kept.test.ts` holds the whole way round for each way in.

#### Changing the key
Step by step in DEPLOY §5: add the new one last and deploy; when no old instance runs, put it first and deploy; keep the old one for as long as `app.whatsapp_stop_keys_known()` says it is needed. In the other order an instance on the old value refuses new numbers. A key lost for good: its signs are deleted by a migration on the owner's word, and those STOPs are gone.

#### Each rule taken out once
24 rules, each taken out of this slot's database or of its file, the test file run, and the rule put back. **22 were caught at the first try.** One was not: a chat opened by a number that only its phone marks as stopped; it has a test now, seen to fail. One told nothing: with the check on the case gone, my change refused everybody, so every test failed; who may ask is tested directly. A 25th, one sign for two numbers, was added and seen to fail.

#### What the join must keep
Tried with `git merge-tree`; nothing was merged.

| Branch | Files that clash with mine | What must stay |
|---|---|---|
| `join/two` (`b80598ef2`) | none | – |
| `fix/fu-files-certain` | the migrations' numbers and journal; the imports of `platform.ts` | both imports. No function in common |
| `fix/fu-next-person` (`5584fa460`) | of its 14, mine are `en.json`, `domain/src/index.ts`, the two generated `docs/data` files and the journal; its other clashes are not with lines of mine | both sides. No function in common: it writes `record_notice_push()` and `write_notices()` |
| `fix/fu-told-whatsapp` | behind `join/two` by a lot: 28 files, few of them mine | its `whatsapp_claim_send()`, `whatsapp_send_facts()`, `whatsapp_customer_chat()` all ask `app.whatsapp_number_opted_out()`, so they hold as they are. **That function must stay mine,** with the third line of `greatest()` |
| `fix/fu-hold-stops` | nothing built yet | it will write `anonymise_stale_leads()` and `anonymise_stale_chats()` again: start from 0527, keep `p_signs`, the call of `app.keep_whatsapp_stops()` after the last `continue` and before anything is changed, and `unsigned` in the answer. A hold comes before it, so that no sign is made for somebody who stays |

Whoever writes `erase_privacy_subject()` again: keep `p_signs` and the call after the chats are held, before the phones go. My migrations move behind the last of `join/two`, and DATABASE §6 names their numbers for the two tables (`data-docs.test.ts` holds it to them); both tables, the trigger and the three `drop function` lines go with them.

`turbo.json` is a file of the checks, so **the pull request needs the owner's `checks-ok`.**
`infra/aws/app.yaml` is unchanged: it names no single secret. No limit was raised.

#### Decisions I took
- "Stopped" is what stops a send today: a STOP, or a WhatsApp consent withdrawn at the office with none given since. Both are kept.
- Only the day of a STOP is kept, so a consent dated on that same day does not lift it, unless it was given in the last five minutes.
- A STOP and a START in the same second: the STOP stands. WhatsApp gives times in whole seconds.
- Where nothing is hosted and the variable is empty, a published phrase is used, so CI and the journeys need no new setting. A hosted runtime refuses that phrase.
- A START that is a new customer's first word is greeted like any other.

#### Checks
Each through the lock.

| Check | On | Result |
|---|---|---|
| Typecheck, every workspace; `format:check`; `copy-lint` | `7fa667e6d` | clean |
| Unit tests | `7fa667e6d` | domain 4,964, web 6,679 (1 skipped), contracts 408, db 259, ui 313, the others green |
| Whole lint | the commit of this table | clean; it found one unused name on `7fa667e6d`, mended here |
| `pnpm build` with no `.env` | `29ea4b317` | passed |
| `js-budget` | `29ea4b317` | **fails on eleven pages, and fails on the same eleven on `df0cac485`,** which I built to compare: `/converting`, `/calling`, `/leads/board`, `/inbox`, `/admin/privacy/[id]`, `/targets`, `/leads/new`, `/leads/walk-in`, `/settings/notifications`, `/inventory/returns`, `/admin/agents/runs`. Mine adds 0.1 kB to `/leads/new`, `/leads/walk-in` and `/admin/activity`. No limit raised. For the lead: they come from `join/two` |
| `db:generate`, `db:docs`, `machines:docs` | `7fa667e6d` | nothing to migrate, no change |
| By file, on this slot's used database | `89c9a99b0` | `stop-kept` 32; `erased-chats`, `ready`, `lead-anonymise` 35; the whole db suite once at `5a5b8cf30`: 4,128 passed, 5 failed, all five mended and green by file |
| The secret scan | the diff at `9e539b04d` | gitleaks itself did not run here; I tried its general rule over the diff with a script of my own: nothing found |

**The whole security suite on an empty database** (54332, made new; `970882f96`; the three workspaces one after the other):

| Suite | Files | Tests |
|---|---|---|
| db | 134 passed | 4,134 passed |
| domain | 281 passed, 4 failed | 5,654 passed, **6 failed**, below |
| web | running | |

**The six of the domain suite:**
1. **Four are mine, in lists alone:** `customer-merge-coverage` (`whatsapp_stops.key_id` is an id with no foreign key) and three of `shared-writes` (the commands that look a number up, and an HMAC's `.update()` read as a write to a table). Mended; run again once web has ended.
2. **One is the base's, mended since:** `click-to-dial`, "never reaches the provider for a refused dial": the test presses with a number it has just changed. `join/two` has it right since `f51cc1e24`.
3. **One is the base's, by chance:** `claim-work`, "every staff role that reads the company's stock". It looks for `7654` in every claim of the company, those of other suites too, and the privacy fixture had drawn the random number 876549 for its claim (`PV…876549/WC/…`). Neither file is changed here. It should look at its own claims alone.

**Not run:** any journey.

**Pictures that change:** those of the public privacy notice, if there are any (one more entry under "How long we keep it"). The journey takes none.

### Where it stands
**Built whole;** nothing is half changed.
**Under way:** the web suite, the last of the three, on the same database. Then the four mended tests of domain again.
**Not done:** the journeys, which need a new database after it: `leads` ("a number that asked for no WhatsApp messages"), `customers`, `privacy`, `public`, in light, dark and phone.
**Next step:** what the two suites find, the journeys, then `report: fu-stop-kept done`.

## Review
