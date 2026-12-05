# Identity numbers in stored webhook deliveries (security fix)

| | |
|---|---|
| Branch | `fix/inbox-identity-mask` on GitHub, from `main` `4628e32d7` |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): identity numbers at rest, a definer and the webhook front |
| Usage | briefed at lead, 05-12-2026 |
| State | briefed |
| Next step | build (seat 2), review (another seat) |

## Brief
G4's identity sweep (its early check, 05-12-2026, on `feat/g4-phase4-exit`) found that an Aadhaar number a customer types into a WhatsApp message or a photo's caption is masked in `whatsapp_messages`, but `webhook_inbox.payload_json` keeps Meta's delivery as received. The payload stays for `WORKSHOP_DEFAULTS.retention.webhookPayloadDays` (30) after processing, and a failed row keeps it until it is processed again. The rule in CLAUDE.md and [SECURITY](../../07-security.md) is that an Aadhaar number is never stored or logged, so this is a gap to close, not a retention question.

1. **Mask before the delivery is stored.** `apps/web/src/webhooks/receive.ts` verifies the signature on the raw bytes, takes `sha256` of the raw bytes and the event id from the parsed payload, then stores the payload (`deps.store(provider, eventId, payload, sha256)`). Mask identity numbers in the payload after the event id and the hash are taken and before it is stored, so the signature check, the idempotency key and the hash are unchanged and nothing downstream sees the number.
   - Use `maskIdentityNumbers()` from `@shakti/contracts/masking`, the masking `whatsapp_messages` and the agents' notes already use, so the stored text is masked exactly as the message row is.
   - **Only free text, per provider.** Never mask a whole payload's strings. A WhatsApp `wa_id` or `from` is a 12-digit phone number (`91…`) that can pass Aadhaar's check digit, and ids, timestamps and amounts must reach the worker unchanged. Each verifier names the paths of text a person typed:
     - WhatsApp (`integrations/whatsapp`): every `text.body`, every media `caption`, the titles and descriptions of `interactive` button and list replies, a `button.text`, a shared contact's names and fields, a location's `name` and `address`, and any other text field of a message type the worker reads. Read the worker (`workers/webhooks` and `integrations/whatsapp/webhook.ts`) for the full list. A message type the worker does not read is stored as it came: mask its text fields too, from Meta's message object as the worker's types describe it.
     - The Meta and Google lead forms (`integrations/meta-leadgen`, the Google lead form route): every answer a person typed (`field_data` values, `user_column_data` values) except the phone and email fields the importer reads as such. A phone field stays as it came, since the lead's number is needed.
     - Exotel and LiveKit: read their payloads. If none carries text a person typed (call states, numbers, ids, events), say so in the report and mask nothing there.
   - Put the paths beside each verifier (`WebhookVerifier` gains an optional `maskText(payload)` or the equivalent; keep the shape small) with a unit test per provider: a typed number masked in each named path, the phone number, `wa_id`, ids and amounts unchanged, and a payload with no number stored byte for byte as before.
2. **The worker still works on the masked payload.** The WhatsApp worker's message rows hold the same masked text as before (it masks again, which changes nothing). The lead-form importer's leads hold the masked answer. Process again on a failed row works from the masked payload. Show each with the existing worker tests plus one case per provider with a typed number.
3. **Nothing logged.** Check that no log line, Sentry event or audit row in the receive path or the workers carries a payload's text. G4's identity scan (`apps/web/tests/support/identity-scan.ts`, once G4 merges) will search `webhook_inbox`. Until then, add a web-suite case that delivers a WhatsApp text and a caption with a made-up number (Verhoeff check digit, as `phase4-identity.test.ts` builds it), then searches `webhook_inbox.payload_json`, the log lines and the Sentry calls for the number, its spaced form and its first eight digits, and finds none.
4. **Rows stored before this change.** WhatsApp and the lead forms are not connected in production yet (Meta's verification is pending, `docs/13-client-packs/client-actions.md`), and dev and staging hold only test deliveries, which purge within 30 days of processing. So no backfill. Say in the report if you find any other place an older delivery could be read.
5. **Documents:** SECURITY's identity-documents section and the webhook backbone's lines in DATABASE (`webhook_inbox`) say the payload's typed text is masked before it is stored; the phase 2 design §5.1 Built note.

**No early check:** build the whole slice, then report `done`. Tier A: the security suite runs.

Files owned: `apps/web/src/webhooks/receive.ts` and its types, the verifiers under `apps/web/src/integrations/whatsapp`, `meta-leadgen` and the Google lead form, their tests, the new web-suite case, and the documents named. Change no checks file, add no package, and edit no migration: if a definer must change, add a migration of your own after `main`'s last.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief.
- **Where:** a seat of the push (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Work only in your worktree with its own Postgres. Put every heavy command through `bash tools/integration/heavy.sh`.
- **Push:** commit as you go and push your branch after every commit, at least every 10 minutes.
- **Your checks before the report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; the unit tests of each package you touched; `pnpm test:security`; `pnpm format:check`.
- **Reporting:** write the report into this file's Report section, under a heading with the date and the seat. Commit it as `report: inbox-identity-mask done` (or `blocked`, with the question) and push.
- **Questions:** nobody answers in the session. For a minor gap, make the reasonable call, record it under "Assumptions" and continue.

## Report

### 05-12-2026, seat (cloud VM, worktree `inbox-identity-mask`, Postgres 54331)
**Built.** The whole slice; no early check (Tier A, the lead's note). `#385` had not merged, so `origin/fix/glob-advisory` came in first by a merge commit (`055ef75f1`).
- `apps/web/src/webhooks/typed-text.ts` (new): `updateAt()` and `maskTextAt()`, which apply a change only at named paths (`*` for every item or value) and give back the same object when nothing changed, so a delivery with no number is stored byte for byte; `maskedText()` (`maskIdentityNumbers()` from `@shakti/contracts/masking`); `maskedAnswer()` for a lead form's answer.
- `apps/web/src/webhooks/providers.ts`: `WebhookVerifier` gains an optional `maskText(payload)`. The paths sit beside each verifier.
  - WhatsApp (`WHATSAPP_TYPED_TEXT`): the sender's `contacts[].profile.name`; `text.body`; `caption` and `filename` of image, video, document, audio and sticker; `location.name` and `.address`; `button.text`; `interactive.button_reply.title`, `list_reply.title` and `.description`, `nfm_reply.body`; `nfm_reply.response_json` (a Flow's answers, JSON in a string: each answer masked, `flow_token` kept, the string unchanged when nothing changed); `order.text`; a shared card's `name.*`, `addresses[].*`, `emails[].email`, `org.*` and `urls[].url`. It never touches `from`, `wa_id`, `metadata`, a card's `phones`, `button.payload`, reply ids, `context`, `referral`, statuses, times or amounts.
  - Google: every `user_column_data[].string_value` except those of `PHONE_NUMBER`, `WORK_PHONE`, `EMAIL` and `WORK_EMAIL`.
  - Lead Ads: `entry[].changes[].value.field_data[].values[]` except those of `phone_number`, `email`, `work_phone_number` and `work_email`.
  - Exotel status, Exotel incoming and LiveKit: no `maskText`, with a comment saying why.
- `apps/web/src/webhooks/receive.ts`: `kept = verify.maskText?.(payload)` runs after `withoutNul`, the SHA-256 of the raw bytes and the event id, and before `deps.store()`. The check, the idempotency key and the checksum are unchanged.
- Documents: SECURITY §5 has a new "Webhook deliveries" item, and the Typed text item no longer says the raw body is outside the rule. DATABASE `webhook_inbox` has the definer line and the `payload_json` cell. The phase 2 design §5.1 has a "Built (inbox identity mask)" note.
- No migration, no definer change, no package, no checks file and no user-facing text.

**Provider findings.**
- **Meta Lead Ads:** the delivery carries ids only (`MetaLeadgenWebhook`); the worker fetches the answers from the Graph API. Those answers never reach `webhook_inbox`, and the command runner (`maskInputIdentity()`) masks them before the lead keeps them. The Lead Ads `maskText` only matters if Meta ever adds `field_data` to the delivery.
- **Exotel status:** call states, numbers, times, `CallSid`, the BOS's own `CustomField` and `bos_ref`, and `RecordingUrl`.
- **Exotel incoming (Passthru):** numbers, times, `flow_id`, and `digits`, the IVR key a caller pressed (`"1"`). The worker does not read `digits`. None of this is text a person typed, so nothing is masked.
- **LiveKit:** room and participant ids, states and events, so nothing is masked.

**Tests added (all pass).**
- `apps/web/src/webhooks/typed-text.test.ts` (new unit file), 14 cases:
  - the WhatsApp delivery with a typed number in every named path equals the same delivery with the masked text;
  - `wa_id`, `from`, ids, times and amounts are unchanged, and a sender's number is masked only where they typed it;
  - the two WhatsApp fixtures and a delivery with no number come back as the same object, byte for byte;
  - the input object is not changed;
  - Lead Ads: the ids-only fixture is kept, and the answers are masked with the phone and email exemptions;
  - Google: the same exemptions, and the fixture is kept;
  - Exotel and LiveKit have no `maskText`;
  - the path helpers, including key order and a `__proto__` key;
  - `maskedAnswer()`.
- `apps/web/src/webhooks/receive.test.ts`, +1 case (18 in the file): through the route, a WhatsApp text and a Google answer are stored masked; the SHA-256 is that of the raw bytes, which hold the number; the event id is unchanged; the stored JSON is the raw body with only the number masked; a repeat is the same row.
- `apps/web/tests/webhook-identity.test.ts` (new web-suite file), 1 case: a WhatsApp text (spaced number) and an image caption (bare number) go through the signed route on real Postgres and are processed in process.
  - `payload_json` holds the masked text and the sender's number as it came.
  - `whatsapp_messages.body_masked` holds the same masked text.
  - The number, its spaced form and its first eight digits (whole and spaced) appear in no stored payload, message row, audit row or outbox event since the case started. They appear in no captured output either: console lines, stdout (where the JSON logger writes info lines), the raw `logger.log` arguments before redaction, or the mocked Sentry calls.
  - The case fails when the route stores the unmasked payload (checked once by hand, then restored).
- `apps/web/tests/lead-ingest.test.ts`, +2 cases (13 in the file):
  - **Google:** a typed number in a mapped message answer. The form is not connected, so the row is set aside (`form_unmapped`); its payload holds the masked answer and the phone as it came. After the form is connected, Process again makes the lead from the masked payload, and its note is the masked answer.
  - **Lead Ads:** the Graph API's answer carries a number. The stored delivery holds no digits of it, and the lead's note is masked by the runner.

**Checks.**
- `pnpm test:security`: db `Test Files 99 passed (99)`, `Tests 3089 passed (3089)`; domain `Test Files 162 passed (162)`, `Tests 2445 passed (2445)`; web `Test Files 61 passed (61)`, `Tests 646 passed | 2 skipped (648)`; `Tasks: 4 successful, 4 total`.
- `pnpm --filter web exec vitest run`: `Test Files 213 passed (213)`, `Tests 1566 passed | 1 skipped (1567)`.
- `pnpm typecheck`: `Tasks: 12 successful, 12 total`.
- `pnpm lint` (the whole repository, the final check): no findings, exit 0. Before that, `pnpm exec eslint apps/web/src/webhooks apps/web/tests --max-warnings 0` was clean.
- `pnpm format:check`: `All matched files use Prettier code style!`
- `check-doc-links.py`: these edits add no bad link (the existing `MISSING`/`ORPHAN` lines are elsewhere).
- No journeys: the slice has no screen or spec.
- `EXPLAIN (ANALYZE)`: not applicable, since the slice adds no list or search.
- Skills: the brief names none, and none was loaded.

**Rows stored before this change.** The worker's `app.webhook_claim()` (with Process again's `app.webhook_replay()`) is the only reader of `payload_json`. `app.webhook_health()`, `app.alert_counts()` and the Integration Health queries answer counts, ids and codes, never a payload. Beyond the table itself, an older delivery could survive only in database backups:
- Supabase's own backups of dev and staging, which hold test deliveries only;
- the production backup (`infra/aws/backups.yaml`), which holds none, since WhatsApp and the lead forms are not connected in production.

No backfill, as the brief says.

**Assumptions (decisions the brief did not settle).**
1. **Phone and email by question key, plus a value check.** A lead-form answer stays as it came when:
   - its question is a standard phone or email question (Google `PHONE_NUMBER`, `WORK_PHONE`, `EMAIL`, `WORK_EMAIL`; Meta `phone_number`, `email`, `work_phone_number`, `work_email`); or
   - the whole answer reads as a phone number to `normaliseIndianPhone()` (what `PhoneInputSchema` uses) and its digits are not a valid Aadhaar number.

   The field map that says which question is the phone is per source and cannot be read at receive time, and without the value check `maskIdentityNumbers()` would mask every spaced twelve-digit phone (`+91 98765 43210`) as an unverified Aadhaar number. A phone typed as `91…` or `+91…` under a form's own question whose twelve digits happen to pass the check digit (about one in ten) is still masked, and that lead would be set aside as `form_map_incomplete`. I accepted that cost, since such a phone cannot be told from an Aadhaar number.
2. **The sender's WhatsApp profile name is masked** (`contacts[].profile.name`). It is text the person typed and the worker reads it (the new lead's name); a normal name is unchanged.
3. **A file's `filename` is masked** for every media type, and so is each item of a shared card's `name`, `addresses` and `org`. Phones, `wa_id` and `birthday` are not.
4. **A Flow's `response_json`** is parsed. Each top-level answer and each item of a list answer is masked, `flow_token` is kept, and text that is not a JSON object is masked as text.
5. **A `system` message's `body`** (WhatsApp's "number changed" text, which holds phone numbers), `referral` (the advertiser's ad text) and `message_template_status_update.reason` (Meta's) are not text the customer typed, so they stay.
6. **Lead Ads' `maskText`** exists even though Meta's delivery carries ids only. It costs nothing on the ids-only shape, which comes back as the same object.

**Seen, not changed (for the lead).** The command runner's `maskTypedIdentity()` reads `<number>, 5 HP` as one longer number and masks nine digits (`XXXXXXXXX149, 5 HP`) where `maskIdentityNumbers()` masks eight (`XXXXXXXX0149, 5 HP`). The new Lead Ads case avoids that text, and nothing in this slice depends on it; it is the runner's rule on `main`.

**Unfinished or uncertain.** None. When G4's identity scan (`apps/web/tests/support/identity-scan.ts`) merges, `webhook-identity.test.ts` can use it in place of its own search.

### 05-12-2026, fix round (seat, cloud VM, worktree `inbox-identity-mask`, Postgres 54331), of `9b219ef59`
**State: every finding is fixed, and `pnpm test:security` is green on the recreated slot database** (see "Security suite on the recreated database" below). Commits: `f967f8047` (code and tests), `4fefe2440` (documents), and this report.

**Decisions (the lead's, 05-12-2026, on the review's findings).**
1. **The checksum is of the masked payload (finding 1, high).**
   - `payload_sha256`, and every event id that falls back to it (WhatsApp's always, Lead Ads' batches, any id over 200 characters), is the SHA-256 of the payload as stored. It is computed by one helper, `storedChecksum()` in `apps/web/src/webhooks/receive.ts`: the SHA-256 of `JSON.stringify()` of the masked payload. That is the very text `storeWebhookDelivery()` sends to `app.webhook_receive()` (`JSON.stringify(payload)::text::jsonb`). It is not the text `jsonb` later prints, which reorders keys.
   - The signature check still reads the raw bytes. No HMAC and no new secret.
   - A retry of the same delivery parses and masks to the same text, so it finds its row.
   - **The checksum form changed.** A delivery stored before this change and delivered again after the deploy is stored as a new row, once. The WhatsApp worker's per-message idempotency absorbs that, as does the lead forms' keying on their own ids. WhatsApp is not connected in production, so nothing there is affected.
2. **Echo and history messages are masked (finding 2).** The message paths apply under `value.messages[*]`, `value.message_echoes[*]` (`smb_message_echoes`) and `value.history[*].threads[*].messages[*]`, from one list (`WHATSAPP_MESSAGE_LISTS` × `MESSAGE_TYPED_TEXT`). A Flow's answers are masked in all three lists.
3. **A Flow's answers are masked at any depth (finding 3).** Every string is masked, except the top-level `flow_token` (`maskEveryString()` in `typed-text.ts`).
4. **A lead-form answer written after a `+` is a phone (finding 4), as the command runner keeps a phone.** It stays unmasked whatever its digits. This replaces the first report's Assumption 1 for numbers written with a `+`:
   - a bare answer that reads as a phone stays only when its digits are not a valid Aadhaar number;
   - a bare twelve-digit run that passes the check is masked, as before;
   - phone and email questions stay exempt by key.

**Code.**
- `apps/web/src/webhooks/receive.ts`: masking runs straight after the check and `withoutNul`. Then come `storedChecksum(kept)` and `eventId(kept)`, and the store.
- `apps/web/src/webhooks/providers.ts`: the WhatsApp message lists, `MESSAGE_TYPED_TEXT`, `WHATSAPP_FLOW_ANSWERS`, the any-depth `maskFlowAnswers()`, and comments.
- `apps/web/src/webhooks/typed-text.ts`: `maskEveryString()`, and `maskedAnswer()` with the `+` rule.
- `packages/db/src/webhook-client.ts`: its comment only ("the checksum of the payload as stored"); no code changed.

**Tests (changed and added).**
- `apps/web/src/webhooks/receive.test.ts` (19 cases):
  - The Google case shows the checksum is of the stored payload and differs from that of the raw bytes.
  - The WhatsApp case with a typed number: the checksum equals the SHA-256 of the stored JSON and differs from that of the raw bytes; the event id equals the checksum; a repeat delivery is still one row, published once.
  - **New, the reviewer's search as a test.** It tries 1,001 candidates for the hidden digits: every Aadhaar-valid number with the four kept digits whose first eight lie within 5,000 of the real ones, the real number among them. Each is written back into the stored text, compact or spaced, hashed, and compared with the stored checksum and event id; none matches, and the stored payload holds none of their first eight digits. A control shows the same search does find the number against a checksum of the raw bytes, so the search itself works.
- `apps/web/src/webhooks/typed-text.test.ts` (15 cases): the WhatsApp delivery now also carries a `smb_message_echoes` change and a `history` change in the message shape, and a Flow reply with nested answers (an array of objects, an array in an array, an object two levels down). New cases test the `+` rule both ways and `maskEveryString()`.
- `apps/web/tests/webhook-identity.test.ts`: the row is found by its message id, not by a hash. Its checksum differs from the SHA-256 of the raw bytes, its event id equals the checksum, and a repeat delivery is still one row. The event id and the checksum join the columns searched for the number.

**Checks.**
- `pnpm typecheck`: `Tasks: 12 successful, 12 total`.
- `pnpm exec eslint apps/web/src/webhooks apps/web/tests packages/db/src --max-warnings 0`: clean.
- `pnpm --filter web exec vitest run`: `Test Files 213 passed (213)`, `Tests 1568 passed | 1 skipped (1569)`.
- `pnpm format:check`: `All matched files use Prettier code style!`
- `check-doc-links.py`: no new bad link (66 before and after, all elsewhere).
- The web-suite files this slice touches, on real Postgres (`webhook-identity`, `lead-ingest`, `webhooks`): `Test Files 3 passed (3)`, `Tests 28 passed (28)`.
- `pnpm test:security`, first run: db `Test Files 1 failed | 98 passed (99)`, `Tests 1 failed | 3088 passed (3089)`, and Turbo stopped before domain and web.
  - The one failure is `fail-closed.test.ts > pin_codes returns zero rows when the context has an empty entity scope`, the same order-dependent test on `main` that the review recorded on this database (recreated empty for the review). Alone it passes: `Tests 376 passed (376)`.
- **My mistake, then:** I ran `pnpm exec turbo run test:security --continue` without the root script's `--concurrency=1`. The db, domain and web suites ran at once on the one database and left rows that break the fixtures of unrelated files. For example, `projects.test.ts`'s set-up now fails with `update or delete on table "bins" violates foreign key constraint "stock_balances_bin_fk"`.
  - `pnpm test:security --continue` run afterwards still shows that pollution: db 9 files failed (projects, subsidy, schedule, job costs, handover, DISCOM packs, DCR loan gates, the role-entity matrix, project QC costs); domain 3 files (`reconciliation`, `crm-pipelines`, `projects`); web 3 files (`projects`, `orchestrator-scan`, `sync`).
  - None of these touches the webhook code, `webhook_inbox` or anything this slice changed. I did not try to repair the data by hand.

**Security suite on the recreated database.** The lead recreated the slot database (`fresh-db.sh` on 54331). Then `bash tools/integration/heavy.sh pnpm test:security` ran once, the root script, which migrates, seeds and keeps `--concurrency=1`, on the slice at `89f9a9986`:
- db: `Test Files 99 passed (99)`, `Tests 3089 passed (3089)`;
- domain: `Test Files 162 passed (162)`, `Tests 2445 passed (2445)`;
- web: `Test Files 61 passed (61)`, `Tests 646 passed | 2 skipped (648)`;
- `Tasks: 4 successful, 4 total`.

No failure, so the separate domain and web run was not needed; the `fail-closed` `pin_codes` order test passed in this run. The failures listed above were all the polluted database's.

**Documents.**
- SECURITY §5 "Webhook deliveries": the checksum is of the masked payload; echoes and history; Flow answers at any depth; the `+` rule; the search test.
- DATABASE `webhook_inbox`: `payload_sha256` is "the SHA-256 of the payload as stored … never of the raw bytes", and `provider_event_id` falls back to `payload_sha256`.
- API §3.4 pipeline: WhatsApp's event id.
- The phase 2 design §5.1: the Built note, and P5's decision 10 on the fallback.

## Review

### 05-12-2026, reviewer seat (cloud VM, worktree `inbox-identity-mask`, Postgres 54331), of `8066928fc`
Tier A review of seat 2's build: the brief, the report and `git diff origin/main...fix/inbox-identity-mask` (the `pnpm-workspace.yaml` lines are #385's glob entry, merged in). Suites: see "Checks run" below.

**Findings.**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | `apps/web/src/webhooks/receive.ts:193`, `:195`, `:201` | `payload_sha256`, and for WhatsApp the `provider_event_id` too (the same value, since Meta's batches have no id of their own), is an unkeyed SHA-256 of the raw bytes, which hold the whole number. It is stored beside a payload that is those same bytes with only the first eight digits written as X (the slice keeps everything else byte for byte, and `receive.test.ts` asserts `stored === raw.replace(aadhaar, masked)`). The hidden digits are about 23 bits once the first digit (2 to 9) and the Verhoeff check against the four kept digits are applied, so the hash is an offline oracle for them. | Anyone holding a copy of `webhook_inbox` (a backup, a database dump, a migrator session) lays the masked payload out as Meta does (compact JSON in Meta's key order, learnt from any one delivery) and tries the candidates. Reproduced on this VM: a `node` script with the inbound-text fixture's shape and a spaced number recovered the full Aadhaar number from the masked text and the stored SHA-256 after 745,679 hashes in 3.6 seconds on one core. The number is effectively still stored while the payload is (30 days after processing, and without limit on a failed row), against SECURITY §5's new "Webhook deliveries" item. A Google delivery's raw bytes hold its `google_key`, so its hash needs that secret; Exotel and LiveKit mask nothing. | Take the checksum, and the event id that falls back to it, as a keyed hash the database never holds: `createHmac('sha256', key).update(raw)`, with the provider's own secret (`secrets.appSecret` for Meta, which makes it Meta's `X-Hub-Signature-256` value) or a dedicated server key. Repeats still give the same row; a repeat across a secret rotation gives a second row, which the WhatsApp worker's per-message idempotency already absorbs. Alternatively hash the masked payload (`JSON.stringify(kept)`). Then change `receive.test.ts` and `webhook-identity.test.ts` (both compute the plain SHA-256 to find the row), DATABASE's `payload_sha256` cell ("of the raw bytes") and the SECURITY and phase 2 §5.1 lines. The brief asked for the hash to stay unchanged, so the lead decides the form; rows already stored need no backfill for the brief's reason. | confirmed |
| 2 | Low | `apps/web/src/webhooks/providers.ts:92` (`WHATSAPP_TYPED_TEXT`), `packages/contracts/src/api/webhooks-meta.ts:173` (`OtherChange`) | Only `value.messages[]` and `value.contacts[]` are masked. A WhatsApp change for a field the BOS does not handle is stored with its whole `value`, and two of Meta's fields carry the customer's or staff's typed text in the same message shape: `smb_message_echoes` (`value.message_echoes[]`) and `history` (`value.history[].threads[].messages[]`). | If a company's number is ever onboarded with WhatsApp Business app coexistence and those fields are subscribed in the Meta app, a typed number in a synced chat is stored whole for 30 days. Nothing in the repository says which fields are subscribed. | Either apply the message paths under `message_echoes[*]` and `history[*].threads[*].messages[*]`, or, failing closed, store an unhandled field's change without its `value` (the worker never reads it). | plausible |
| 3 | Low | `apps/web/src/webhooks/providers.ts:119`, `:132` (`maskFlowAnswers`) | A Flow's answers are masked only at `[key]` and `[key, '*']`. A string inside an array of objects or an object two levels down stays as it came, while SECURITY §5 and the §5.1 note say "Flow answers" are masked. | A Flow whose terminal payload nests (a list of items each with a note) carries a typed number into `payload_json` whole. Today the BOS sends no Flow, so no `nfm_reply` can arrive. | Walk every string under the parsed answers at any depth except the top-level `flow_token` (all of it is the customer's input), and add a nested case to `typed-text.test.ts`. | confirmed |
| 4 | Low | `apps/web/src/webhooks/typed-text.ts:65-71` (`maskedAnswer`) | A lead-form answer to a question of the form's own (not `PHONE_NUMBER`/`WORK_PHONE`, `EMAIL`/`WORK_EMAIL`) that is a `+91…` or `91…` mobile whose twelve digits pass the check (about one in ten) is masked. So is a custom email question's answer whose local part is twelve such digits. The command runner keeps "a phone after a `+`", so the two layers disagree. | A Google form whose phone question is custom and mapped to `phone` by the field map: one lead in ten is set aside as `form_map_incomplete`, and Process again cannot recover it, because the stored payload holds only the masked phone. The builder recorded this as Assumption 1. Google's standard phone question is exempt and Lead Ads deliveries carry no answers, so the exposure is small. | Accept it in DECISIONS as the run file proposes, or keep a whole answer that starts with `+` and that `normaliseIndianPhone()` reads, as the runner does. | confirmed |

**Checked and sound.**
- **Nothing a worker reads is masked.** The masking applies only at the named paths (`updateAt()` steps only into the named key or `*`, and returns the same object when nothing changed). `from`, `wa_id`, `metadata.*`, `statuses[].recipient_id`, a card's `phones`, `button.payload`, reply ids, `context`, `referral`, times, `order.product_items` amounts, Google's `lead_id`/`form_id`/ids and Lead Ads' ids are never on a path. The unit test's whole-delivery `toEqual(whatsapp(MASKED))` with a Verhoeff-valid `91…` `wa_id` and a Verhoeff-valid id proves it for every field in the fixture. Masking keeps a string's length and puts X only on digits, so no contract (`WhatsAppWebhook`, `StoredGoogleLead`, `MetaLeadgenWebhook`) refuses a masked payload. `codeOf()` (six digits), the STOP/HUMAN/STATUS keywords and `button.payload` still read the same.
- **Every free-text path the workers read is covered.** I read `workers/webhooks/whatsapp.ts` (`readMessage()`: `text.body`, `button.text`, `button_reply`/`list_reply.title`, `image`/`document.caption`; `profiles` from `contacts[].profile.name`), `integrations/whatsapp/webhook.ts` and `lead-forms.ts` (Google's `string_value`; Meta's answers come from the Graph API, never the delivery). The types the worker ignores are covered from the contract's `WHATSAPP_MESSAGE_TYPES` (`location`, `contacts`, `order`, `nfm_reply`, `video`/`audio`/`sticker`): `reaction` holds an emoji, `system` holds WhatsApp's own text, and `unsupported`/`unknown`/`request_welcome` hold Meta's errors only. Other fields: finding 2.
- **The check, the checksum and the event id still read the raw delivery.** In order: `verify.check(delivery)` on the raw bytes, `withoutNul`, `sha256(raw)`, `eventId(payload)`, then `maskText`. A repeat is the same row (unit test). `app.webhook_receive()` stores and never compares payloads. On the hash itself, see finding 1.
- **Process again and the importers work on the masked payload.** `app.webhook_claim()`/`webhook_replay()` hand the stored payload to the handlers; `lead-ingest.test.ts`'s Google case is set aside, then connected, then processed again into a lead whose note is masked. No other reader of `webhook_inbox.payload_json` exists in the code (grep of `packages/db`, `packages/domain`, `apps/web`).
- **Nothing logged.** In the receive path, the logs before the store carry no payload, and `webhooks.store_failed` sees an already-masked payload. `processWebhook()` and the handlers log ids, codes and `error` objects. `redactError()` keeps only `message`, `code` and `details`, never Postgres's `detail`/`where`, and `redactText()` scrubs Aadhaar-like runs. Sentry runs with `sendDefaultPii: false` and the scrubber. Audit rows come from commands whose input the runner masks. `webhook-identity.test.ts` searches the payload, the message rows, audit rows, events, console and stdout lines, the logger's raw arguments and the Sentry calls for the number, its spaced form and its first eight digits.
- **Exotel and LiveKit carry no typed text.** Their contracts hold numbers, times, ids, states, `digits` (an IVR key), `CustomField`/`bos_ref` (the BOS's own) and `RecordingUrl`. LiveKit's `room.metadata`/`participant.metadata` are written by the BOS (`VoiceDispatchMetadata`) and the voice worker (spend, timings, vault ids). The participant token sets no name.
- **One store path.** Every webhook route goes through `receiveWebhook()`, and `storeWebhookDelivery()` has no other caller.
- **The slice's limits.** No migration, definer, command, page, copy, package or checks file of the slice's own. The `pnpm-workspace.yaml` hunk is #385's: if this pull request goes up before #385 merges, it carries a checks file and waits for `checks-ok`.
- **Documents.** DATABASE (§4.1 line, `webhook_inbox` cell), SECURITY §5 and the phase 2 §5.1 Built note match the code, apart from findings 1 and 3. They contain no change-log wording.

**Tests.** The unit file's whole-delivery equality and its byte-for-byte identity cases can fail. The web case was checked failing by the builder with the mask removed. The Lead Ads web case (`lead-ingest.test.ts`) asserts that an ids-only delivery lacks digits it never held, and that the note is masked, which the runner already did before this slice: it would pass with Lead Ads' `maskText` removed. That `maskText` is proven only by the unit test. This is not a defect, since the delivery has no answers to mask.

**Checks run** (on the slot's own Postgres, 54331, recreated empty before the review, each through `heavy.sh`, one at a time):
- `pnpm test:security`, first run: db `Test Files 1 failed | 98 passed (99)`, `Tests 1 failed | 3088 passed (3089)`. The failure was `fail-closed.test.ts > pin_codes returns zero rows when the context has an empty entity scope` (`expected 0 to be greater than 0`). Turbo then stopped before domain and web.
  - The test expects a shared table to hold rows, but on a fresh database `pin_codes` has none until another file leaves some. The slice touches nothing in `packages/db`, so this is an order-dependent test on `main`, not this slice's defect.
  - The file alone afterwards: `376 passed (376)`. The db suite again: `Test Files 99 passed (99)`, `Tests 3089 passed (3089)`.
  - For the lead: the test fails on a freshly created database whenever it runs before a file that inserts a PIN code.
- Domain and web security suites (`turbo run test:security --continue --filter=@shakti/domain --filter=web`): domain `Test Files 162 passed (162)`, `Tests 2445 passed (2445)`; web `Test Files 61 passed (61)`, `Tests 646 passed | 2 skipped (648)`; `Tasks: 3 successful, 3 total`.
- Web unit tests (`pnpm --filter web exec vitest run`): `Test Files 213 passed (213)`, `Tests 1566 passed | 1 skipped (1567)`.
- Finding 1's proof: the `node` script described in that row, kept in the session's scratchpad. It is not part of the slice.

**Verdict.** Finding 1 (high) blocks the merge until the lead decides the checksum's form, since the brief prescribed the plain hash. Findings 2 to 4 are follow-ups.

**Not checked.** No journeys: the slice has no screen or journey spec, and none can sign in in this session. I did not check Meta's real byte layout against a live delivery for finding 1: the proof used the fixture's shape, compact as `JSON.stringify` writes it.

### Re-check, 05-12-2026, reviewer seat, of `89f9a9986` (the fix round `f967f8047`, `4fefe2440` and its report)
Read: the fix-round entry and `git diff 9b219ef59..89f9a9986`.

| # | Finding | State | Evidence |
|---|---|---|---|
| 1 | Raw-bytes SHA-256 beside the masked payload | fixed | `receive.ts:206-209`: `kept` is masked first, then `sha256 = storedChecksum(kept)`, the SHA-256 of `JSON.stringify(kept)`, the same text `storeWebhookDelivery()` sends (`${JSON.stringify(payload)}::text::jsonb`). Then `eventId(kept)`, with WhatsApp's fallback to that checksum. Since the checksum is a function of the stored text alone, it tells nothing the payload does not. After the check, `raw` is used only to decode `delivery.text`; nothing stored or logged is derived from it (grep of `receive.ts`, `checks.ts`, `providers.ts`; LiveKit's body hash is compared, never kept). A repeat parses and masks to the same text, so it finds its row: `receive.test.ts` (one row, published once) and `webhook-identity.test.ts` (one row on real Postgres). `receive.test.ts` now runs the reviewer's search as a test, with a control that finds the number against a raw-bytes hash. The oracle over stored rows: see "Checks" below. |
| 2 | Echo and history messages | fixed | `providers.ts`: `WHATSAPP_MESSAGE_LISTS` (`messages[*]`, `message_echoes[*]`, `history[*].threads[*].messages[*]`) × `MESSAGE_TYPED_TEXT`, and Flow answers in all three. `typed-text.test.ts`'s delivery carries a `smb_message_echoes` change and a `history` change, and its whole-delivery equality covers them. `from`, `to`, `wa_id` and ids stay off every path. |
| 3 | Nested Flow answers | fixed | `maskFlowAnswers()` masks each top-level key but `flow_token` with `maskEveryString()` (any depth, the same object when nothing changed). Nested cases are in the test: an array of objects, an array in an array, an object two levels down. |
| 4 | `+` phone in a lead-form answer | fixed as the lead decided | `maskedAnswer()`: an answer that `normaliseIndianPhone()` reads and that starts with `+` is kept whatever its digits, as the runner keeps it. A bare one is kept only when its digits fail Aadhaar's check, and a bare twelve-digit run that passes is masked. Tests cover both ways. By that decision a number typed `+` followed by twelve Aadhaar digits (a valid E.164 form) is kept too, the same as the runner. |

**New in the fix round.**

| # | Severity | Where | What is wrong | Fix | Status |
|---|---|---|---|---|---|
| 5 | Low | `docs/03-roadmap-appendix/phase2.md:137` (the `webhook_inbox` table line of §5.1) | It still says `provider_event_id` is "the SHA-256 of the raw body for WhatsApp". DATABASE, API, SECURITY and §5.1's Built note now say it is the checksum of the stored payload. | Change "the SHA-256 of the raw body" to "the checksum of the stored payload (`payload_sha256`)" in that line. | confirmed |

The changed form of the checksum means a delivery stored before the deploy and delivered again after it gets a second row, once. The fix-round report records this, and the worker's per-message idempotency absorbs it.

**Checks run** (the slot's Postgres, 54331, recreated empty for the re-check, each through `heavy.sh`, one at a time):
- `pnpm test:security --continue`: db `Test Files 99 passed (99)`, `Tests 3089 passed (3089)`; domain `Test Files 162 passed (162)`, `Tests 2445 passed (2445)`; web `Test Files 61 passed (61)`, `Tests 646 passed | 2 skipped (648)`; `Tasks: 4 successful, 4 total`. The `pin_codes` order test passed this time.
- Web unit tests (`pnpm --filter web exec vitest run`): `Test Files 213 passed (213)`, `Tests 1568 passed | 1 skipped (1569)`.
- **Finding 1's oracle against the new rows.** After the suites, a read-only `node` script (in the session's scratchpad, not in the slice) took the one masked WhatsApp row the web suite stored (`webhook-identity.test.ts`'s text and caption).
  - It rebuilt the row's text in the key order the route serialised it, and the stored `payload_sha256` equalled that masked text's SHA-256. So the checksum is of the masked payload, and `provider_event_id` equals it.
  - It then wrote every Aadhaar-valid candidate (first digit 2 to 9, the kept last four, 8,000,000 candidates) back into both masked spans in their own forms (spaced and compact) and hashed each. None matched the checksum or the event id (`found: 0`).
  - The same search found the number against a raw-bytes hash in the first review, and `receive.test.ts`'s control does the same, so the search itself works.

**Verdict.** Findings 1 to 4 are fixed, finding 4 as the lead decided. Nothing blocks the merge. Finding 5 (low) is a one-line fix in the phase 2 design, for the lead to make at integration or as a follow-up.
