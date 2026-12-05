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

## Review
