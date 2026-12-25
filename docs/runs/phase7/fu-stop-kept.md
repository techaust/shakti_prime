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

## Review
