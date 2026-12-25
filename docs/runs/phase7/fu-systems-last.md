# fu-systems-last: no lost call under a Yes

**Branch:** `fix/fu-systems-last`, from `join/two` (the systems' settings are there). **Tier B,** small; seat 16 looks once more. **Model:** Opus 5.6 at high.

Seat 16's last look at `feat/vs-settings-systems` (lane 1129, on that branch's run file, with the way each was found) is the brief. Build **L, M, N and O** by the smallest mends it names:

1. **L, high:** a customer's call to a number no company has here (`call_number_unknown`), to one two companies share, or one that cannot be read, is a cause of the last days at the calls' connection: the answer is No, with how many, since when and what to do, and the list in the details. Nothing of them counts as handled. Look at every other reason with which a delivery is dropped, for all six systems: a table of each reason against what the page says, so that this fault is not found a third time.
2. **M:** what was lost stays on the first page for three days, the counts are kept as long, and the sentence says so. A Saturday's loss is seen on Monday.
3. **N:** answers to customers that wait an hour or are held back are WhatsApp's own line.
4. **O:** the company in the name.

The function `app.webhook_health()` is written anew once more, from its latest text (`0513_vs_systems_truth_rls`). No limit is raised.

## Done when
- States 1 to 3 of the look, tried again as it did, say what is true; the table's test fails for a new reason that nobody placed.
- `report: fu-systems-last done`.

## Report

### Where it stands
- **Done:** L, M, N and O in code with their tests, each seen to fail; `origin/join/two` at `b80598ef2` taken in; migrations 0526 and 0527; help and documents.
- **Not done:** states 1 to 3 on a built app, whole lint, unit tests of every workspace, build, page weights, journeys.
- **Failed last:** nothing open.
- **Next:** the build, then the three states, then the journeys of the connections and assistants pages.
- **Not on GitHub:** nothing of the work. The database on 54332 holds the journeys' seed and what the single suites left.

### 25-12-2026, seat 9, lane 1200 (cloud worktree): L, M, N and O

**Usage:** Opus 5.6 at high.

**What was built**
| | The mend | Test, and how it was seen to fail |
|---|---|---|
| L | A delivery that reached no company says why, in a word of `WEBHOOK_NOTES` (contracts), and that table says what the page makes of it. `app.webhook_health()` takes nothing for handled that has a code and no company, whatever the code. Calls to a number no company has, to one that two companies have, and calls that could not be read are causes of their own at Calls: how many, since when, what to do. The details list each with its system and why, for 30 days | db `webhooks.test.ts`, 22 new; on the old function 14 of the file fail. `connections.test.ts` and `page.test.tsx`; with the three rules off 3 fail |
| M | `LOST_FOR_DAYS`, three, in one place: the function, the store's counts and how long they are kept, the sentences and the details; also the messages to customers that did not arrive | `receive.test.ts`, a Saturday read on Monday and on Tuesday on the store's own clock; kept for 25 hours 1 fails, read for a day 1 fails. db: 71 and 73 hours |
| N | Messages to customers that wait an hour, or were held back, are WhatsApp's own two lines and no longer among the updates between screens; Send again there sends these alone. "Every message was sent." only while none waits and none is held | `connections.test.ts`, `page.test.tsx`, `connection-details.test.tsx`; each rule off: 2, 3 and 1 fail |
| O | "{agent} may now do this on its own at {company}: {action}" | `assistants-overview.test.tsx`; with the old words 1 fails |

**Every way a delivery is let go**, and what the page says. The codes are the types a handler must name: `WebhookHandled` takes no other, and one that reached no company and says nothing does not compile, but for WhatsApp and Talk to Shakti, of which one delivery may be of several companies. The first three groups are walked by a test over the constants themselves.
| Reason | System | Page before | Page now |
|---|---|---|---|
| `whatsapp_number_unknown` | WhatsApp | No, for a day; listed | No, for three days; listed |
| **`call_number_unknown`**, **`call_number_shared`**, **`call_unreadable`** | calls received | Yes, "The last message went through" | No, for three days; listed |
| **`caller_number_unreadable`** (the caller hid the number) | calls received | Yes, and named nowhere | the call reached its company, so it shows that calls work; listed, to whoever views that company. No line under What to do: nobody can call back |
| `call_of_other_company`, `test_lead` | calls, Google | Yes | Yes, rightly: recorded at the other company, and a trial |
| **a report of a call that is not ours** (no code before; now `call_report_unmatched`) | calls made | counted as handled | shows nothing: "Not known" if there is no other |
| **a talk that is not ours** (no code before; now `voice_session_unknown`) | Talk to Shakti | counted as handled | the same |
| `no_handler` | any | the row said nothing; the details counted it as handled | shows nothing, counted nowhere as handled |
| `form_unmapped`; `form_map_incomplete`; `page_token_missing`, `page_token_refused` | lead forms | No, whatever its age, each with its own line | the same |
| `payload_unreadable`, `handler_failed`, `too_many_attempts`, `lead_unreadable`, `lead_fetch_refused`, and any other code of a failure | any | No, "not handled", with Process again | the same |
| a wrong secret (`bad_signature`, `bad_key`, `bad_token`, `bad_body_hash`, `expired`, `no_secret`) | any | three in a row: No. Three in the day and one let in since: named | the same, over three days |
| no secret at all (`unsigned`) | any | counted, alarms nobody (E) | the same |
| **too large to read** | any | logged, counted nowhere | counted as a stranger's, alarms nobody |
| **a call that the database did not take** (answered 503, and the calling service tells of a call once) | calls received | logged, counted nowhere, Yes | counted with those that may be missing: from three, named under What to do. The other systems send again, so nothing is counted |
| its settings are gone | any | No, once it was heard | the same |
| waits over a quarter of an hour | any | No | the same |
| a file of a message too large or of another kind; a reaction | WhatsApp | the message stands in the chat, without its file | the same |
| **a recording that is not on one of the calling service's own addresses**, or with no place to keep it | calls made | the call is recorded, its recording is not; logged for the developer only | the same: open, below |
| every `TallyCompanyProblem`; records set aside; too many waiting; the computer silent, never heard or without a company; Tally closed a day; changes to come and no record | Tally | No, or not known for the last | the same; a test walks every problem of the type |
| updates that wait an hour or were held back | updates | No | the same, without the messages to customers (N) |

**`app.webhook_health()`** was written anew from its text in `vs_systems_truth_rls`, the latest here and in `origin/join/two` (0161, 0442 and 0513 define it; 0514 to 0525 do not). The two bodies compared line by line: changed are the list of what reached nobody (more codes, its system and why), its three days, its counts for every system and not WhatsApp's alone, and the two places that say "handled". The rest is as it was, letter for letter. Definer, empty search path, the permission first, the same revoke and grant, said again.

**Migrations:** `0526_deliveries_that_reached_nobody` (one index in the place of another) and `0527_deliveries_that_reached_nobody_rls`, behind `join/two`'s 0525, with later times.

**What three days cost the store:** 96 short reads a system for each opening of the page in place of 48, sent together.

**Decided here**
- A number that was added since still stands under What to do for the three days: the calls before it are still to be called back, and the line says so in the order to do it. It cannot be cleared by hand.
- The three days hold for messages that did not reach a customer as well (`messages_failed` and the details' list), as something lost.
- The line for calls opens Settings › Companies, where a number is added; WhatsApp's still opens the details, since its number is the developer's to connect.

**Open**
- A recording that is not kept says nothing on the page (table above). It loses no customer; it needs a line of its own if it is wanted.
- Whether the calling service really never tells of a call twice when it is answered 503 is not tried against the real one.

## Review
