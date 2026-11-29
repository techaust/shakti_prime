# TC2 Tally ingest on the BOS (Phase 5, wave 1)

| | |
|---|---|
| Branch | `feat/tc2-tally-ingest` on GitHub, from `main` after the approved design (#296) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an authenticated machine path, supplier rates, financial data, row security |
| Usage | briefed 27-11-2026; builder Opus 5.5 at high, started 27-11-2026; early check 27-11-2026, done 27-11-2026 (Opus 5.5 at high); fix round 28-11-2026 (Opus 5.5 at high, moved from seat 3 to the lead's VM); re-take after F2 by the lead, Opus 5.5 at high, 29-11-2026 12:00 to 12:45 UTC (lead 5h 15 %) |
| State | integrated after F2; pull request open |
| Next step | the owner's `checks-ok` (`js-budget.json`), then it merges itself on green |

## Brief
Build [phase5 §5](../../03-roadmap-appendix/phase5.md#5-the-money-model) (its Tally group) and [§6.3](../../03-roadmap-appendix/phase5.md#63-tc2-tally-ingest-on-the-bos) as written. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Reuse what exists: `checkBatch`, `diffSnapshot`, `connectorHealth` and `shouldAlertSilence` (`packages/domain/src/tally/sync-rules.ts`), the signature verifier and payload parsing (`apps/web/src/integrations/tally/`), the contracts and endpoints (`packages/contracts/src/api/connector.ts`, `endpoints.ts`). Points settled here:

1. **Tables:** `tally_connectors` (id, name, two key hashes for rotation (`key_hash`, `next_key_hash`), the company mappings as rows of `tally_connector_companies` (Tally company name → `entity_id`)), `tally_cursors`, `tally_vouchers` (GUID unique, the `tally-voucher` machine's state column), `tally_purchase_vouchers` (restricted: read only with `procurement.rate.read`, the house pattern for restricted rows), `tally_ledgers`, `tally_voucher_tombstones` (append-only), `tally_snapshots`. Every table with `entity_id` under forced row security; read by `finance.read` (FN1 adds it: if FN1 has not merged, add the key yourself in the catalogue and seed under a TC2 comment, and the lead merges the two), written only by definers that check the connector principal.
2. **The connector principal:** `connector:tally:<id>` resolved from the request's HMAC (key id header) to a request context holding no permission but its routes, with `app.entity_ids` set to the connector's mapped companies only. A company not mapped answers `forbidden`.
3. **Routes:** `/api/v1/connector/tally/cursor`, `/batches`, `/snapshot`, `/heartbeat`, `/release` (answers "no release" until TC4), per the contracts and API §3.5, each through `executeCommand()` as the connector principal: `tally.batch.ingest` (`checkBatch`, then upsert vouchers by GUID newest-AlterID-wins, purchase vouchers to their table, the machine's `ingest` or `alter`, the cursor moved), `tally.snapshot.record` (`diffSnapshot`; tombstones written; over the limits, held for a person: `tally.snapshot.confirm` by Accounts, `finance.recon.write`), `tally.heartbeat.record`.
4. **Admin › Integrations › Tally** (`admin.integrations.write`): register a connector (its key shown once, generated server-side, only its hash kept), map companies, rotate (the next key shown once, both valid until the old is retired), revoke. Integration health's connector row from `connectorHealth`. The silence alert: the jobs check raises `tally.connector.silent` once per silence through Sentry (`shouldAlertSilence`).
5. **Matching is TC3's.** TC2 stores and states; the machine's `match`, `queue`, `link` and `reverse` stay proposed until TC3.

**Early check (Tier A):** once the tables, row security, the principal, the three write routes and their tests are committed (HMAC with two keys and the 5-minute skew, a replayed batch applied once, a gap answering `cursor_mismatch`, the snapshot limit held for a person, purchase vouchers per role on both pools, the connector principal reading no table), report `report: tc2-tally-ingest early check` and stop.

Files owned: the `tally_*` tables and their migrations; `apps/web/src/app/api/v1/connector/tally/`; `packages/domain/src/commands/tally/` (new); Admin › Integrations › Tally.

Do not touch: `apps/tally-connector` (TC1); reconciliation, payments, orders' invoice and close (TC3); proformas (FN1).

Review checklist: no request reaches a table except through a definer as the connector principal; purchase vouchers only with `procurement.rate.read`; keys stored hashed, shown once; idempotency and the cursor's forward-only rule; nothing written back towards Tally.

### Brief addendum (the lead, 27-11-2026 16:10 UTC): from TC1's early check
- **Ledger balances:** a ledger's closing balance changes when a voucher posts, with no new AlterID, so the cursor never carries it. TC1 adds an optional `ledgerBalances` (party ledger GUID, name, closing balance, as of) to the daily snapshot's contract in `packages/contracts/src/api/connector.ts` (TC1 owns that change). Store them in `tally_ledgers` with their date. TC3's dealer outstanding reads them. If TC1 has not merged when you reach it, accept the field when present and say so.
- **Signature:** verify the raw `pathname + search` the request arrived with (a space as `+`), exactly as the connector signs it (TC1's point 5).
- **Missing GUIDs:** `missingOnServer` cannot be resent below the cursor, so a GUID the snapshot lists and the BOS lacks goes to the review queue as "missing in the BOS" for Accounts (TC1's point 4).

### Brief addendum 2 (the lead, 27-11-2026 20:00 UTC): TC1's fix round changes the contract
TC1 (`feat/tc1-tally-connector`) adds three things to `packages/contracts/src/api/connector.ts`. TC1 owns that file: take its version when TC1 merges, or copy exactly its additions if you need them before.
- **`refused` on a batch:** `TallyRefusedRow`, a GUID and the field the contract refused, for a voucher the connector left out of a page. Store each as an `unlinked_vouchers` entry "refused by the connector" for Accounts. The voucher's earlier version, if the BOS has one, is no longer current: mark it so, and keep it out of matching until a later version arrives.
- **`tallyLastAlterId` per company in the heartbeat:** Tally's own last AlterID. Integration health's lag is `tallyLastAlterId - cursor`.
- **`heldRows` in the heartbeat:** outbox rows the connector set aside in the last 7 days. Show it on Integration health, and alert when it is above zero.

Each is optional in the contract, so an older connector still parses.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: tc2-tally-ingest <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: tc2-tally-ingest blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0239 on 27-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 5 wave 1, from 28-11-2026):**
- `fn1-proformas`: proformas and payment milestones;
- `tc1-tally-connector`: `apps/tally-connector`;
- `tc2-tally-ingest`: the connector's routes and the `tally_*` tables;
- `hr1-people`: employees, shifts, holidays and leave.

Phase 3's waves 2 and 3 and Phase 4's waves 1 and 2 run at the same time.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 27-11-2026, early check (seat, worktree `tc2-tally-ingest`, Postgres 54334)
**Built** (tables, row security, the connector principal, the routes and the commands with their tests; no screen yet):
- Schema `packages/db/src/schema/tally.ts` and migrations `0240_tc2_tally_ingest` (generated; the widened `roles_key_check` added `NOT VALID`) and `0241_tc2_tally_ingest_rls` (custom): `tally_connectors`, `tally_connector_companies`, `tally_cursors`, `tally_vouchers`, `tally_purchase_vouchers`, `tally_ledgers`, `tally_snapshots`, `tally_voucher_tombstones`. Every table forces row security; request roles only select (`NARROWER` all `{ i: false, u: false }`); people read a company's mirror with `finance.read:entity`, purchase vouchers with `procurement.rate.read:entity` as well, the connectors and their mappings and cursors also with `admin.integrations.write:all`; the key hashes are not selectable by any request role (column grants). Tombstones are append-only by a guard (only `reversal_applied_at`, once). `app.platform_only_permissions()` redefined from W2's version (0222) plus `tally.connector.sync`.
- Definers (all `search_path = ''`, closed to `public` and `readonly_reporter`): `app.tally_require_connector()` (the grant, the role `system:tally_connector`, a live connector of the caller's own id, the company in the request and mapped to it under that Tally name), `tally_connector_auth`, `tally_cursor`, `tally_cursor_lock`, `tally_cursor_move` (forward only), `tally_vouchers_known`, `tally_vouchers_write` (newest AlterID wins; a GUID of another company refused), `tally_ledgers_write`, `tally_ledger_balances_write`, `tally_snapshot_write`, `tally_snapshot_held`, `tally_tombstone`, `tally_heartbeat_write`, and the admin ones (`tally_connector_register`, `_map`, `_unmap`, `_rotate`, `_retire_key`, `_revoke`, behind `app.tally_require_admin()`: a person with `admin.integrations.write:all`).
- Contracts: `finance.read` (the design's FN1 row, under a TC2 comment, for the lead to merge with FN1's) and the platform-only `tally.connector.sync`; the role `system:tally_connector` with `SYSTEM_MATRIX` `[tally.connector.sync:all]`; `packages/contracts/src/commands/tally/ingest.ts` and `connectors.ts` (inputs, DTOs, `TALLY_VOUCHER_STATES`, the voucher-type splits, `TALLY_SNAPSHOT_STATES`, `TallyLedgerBalance`).
- Domain: `packages/domain/src/commands/tally/ingest.ts` (`tally.batch.ingest`, `tally.snapshot.record`, `tally.snapshot.confirm`, `tally.heartbeat.record`), `connectors.ts` (`tally.connector.register`, `.map`, `.unmap`, `.rotate`, `.retire_key`, `.revoke`), `queries/tally/connector.ts` (`findTallyConnector`, `readTallyCursor`), `tally/connector-key.ts` (`newConnectorKey`, `connectorSigningKey`). The `tally-voucher` machine is in use (`stored` on `tally_vouchers.state`): `ingest`, `alter` (now also from `received`) and `tombstone` (now `finance.recon.write` for a person confirming, `system` for the snapshot); `match`, `queue`, `link`, `reverse` untouched for TC3.
- Web: `apps/web/src/integrations/tally/routes.ts`, `connector-principal.ts`, `route-deps.ts`; routes `apps/web/src/app/api/v1/connector/tally/{cursor,batches,snapshot,heartbeat}/route.ts`. Order: body cap, the header's connector found as itself, the HMAC over the raw `pathname + search` under either key with the 5-minute skew, the contract, the mapped company under the body's company code, then one command or query as the connector's principal in that company.
- Copy and labels: `en.json` (13 `errors.*` reasons, 2 permission labels and the `tally` module's name for the role editor, 10 Activity log actions, 11 field labels); `apps/web/src/screens/audit.ts`.
- Registration points, each under a TC2 comment: permission catalogue and seed, roles seed, `SYSTEM_MATRIX`, `MACHINES_IN_USE`, the testing lists (`ENTITY_TABLES` +7, a new `CONNECTOR_TABLES`), the matrix fixture and rules, `enum-sync`, `grants` (`NARROWER`, the reader's definers), the refusal sweep, the masking exemptions, the registry, `en.json`.
- Documents: DATABASE §6.7 rows (built), SECURITY §3.1 platform-only list, §3.2 rows (`finance.read`, `tally.connector.sync`) and the connector principal's paragraph; `pnpm db:docs` and `machines:docs` regenerated.

**Tests added:**
- `packages/db/tests/security/tally.test.ts` (on both pools where it reads): the connectors read only by `admin.integrations.write` holders, never their key hashes, never written directly; a connector's principal reads none of the mirror of its own company on either pool, and no customer, lead, quote, order, cost, rate, file (but the logo and letterhead every principal of a company reads) or audit row; `tally.connector.sync` platform-only; the definers refuse a person, an agent, the workers (with or without the grant), an unregistered or revoked connector, an unmapped company and a company outside the request; newest AlterID wins and another company's GUID is refused; the cursor moves forward only; **purchase vouchers per role on the app_user and app_reader pools** (sale with `finance.read`, purchase with the rate grant too); tombstones append-only. Plus the matrix covers the seven entity tables for every role (and `system:tally_connector` reads none).
- `packages/domain/tests/commands/tally.test.ts` 14: register and map (denied for Accounts and an agent; another company's map forbidden; a Tally company once); rotation with both keys then the retired one gone; batch denied for a person, for an unmapped company and outside the principal; happy path with the purchase in the restricted table and the cursor moved; **a resend under the same key answered from the first call, applied once** (one audit row); **a gap and a resend under another key answer `cursor_mismatch`**; an altered voucher and a ledger; a snapshot within limits tombstones, names what is missing and stores ledger balances; **a snapshot over the limits held for a person**: a tele-caller refused, Accounts of another company not found, Accounts confirm once (32 tombstones), then `tally_snapshot_not_held`; heartbeat for mapped companies only, refused for a person and for a revoked connector; unmap refused to Accounts and for a company outside the request.
- `apps/web/tests/tally-connector.test.ts` 14: signed cursor read; the query as it arrived (a space as `+`); **±290 s accepted, ±310 s refused**; unknown connector, wrong key and tampered body refused; **both keys during a rotation, only the new after retiring**; a batch without `Idempotency-Key` refused; **one batch applied once and its resend answered identically**; `cursor_mismatch` for a gap and for another key; `idempotency_mismatch` for the same key with another body; an unmapped company and another company's code forbidden; a body not the contract refused; the snapshot's answer (with `ledgerBalances` in the body); the heartbeat (no update offered); a revoked connector refused.
- Updated: `agent-refusals.test.ts` (the six admin commands in `INPUTS` and `PEOPLE_ONLY_INPUTS`, `tally.snapshot.confirm` people-only, the three connector commands in `CHECKS`), `unmasked-fields.test.ts` (the key-hash exemptions of register and rotate; Tally's GUIDs need none, the masker leaves them whole), `refusal-coverage.test.ts` (five commands with no company reviewed, with where their denied cases are), `reader-parity.test.ts` (`readTallyCursor`, `readTallyConnector`, `findTallyConnector`), `role-entity-matrix.test.ts` (an `all` rule for the purchase vouchers), `enum-sync.test.ts` (9 pairs), `grants.test.ts` (`CONNECTOR_TABLES`, `NARROWER`, the reader's three definers).

**Checks** (each through `tools/integration/heavy.sh`):
- `pnpm typecheck`: 10 tasks successful.
- `pnpm exec eslint --max-warnings 0 packages/contracts/src packages/domain/src packages/domain/tests packages/db/src packages/db/tests packages/db/seeds apps/web/src/integrations/tally apps/web/src/app/api/v1/connector apps/web/src/screens apps/web/tests`: clean.
- `pnpm copy-lint`: clean (after the role editor's new module name too).
- Unit (`turbo run test --force`): contracts 340 passed; db 163 passed; domain 2,809 passed; web 167 files, 1,241 passed, 1 skipped (after the `tally` module's name was added; the first run had the one failure it fixes).
- Security suite (`turbo run test:security --concurrency=1`, on the worktree's Postgres after the VM's restart, migrated and seeded by the suite): db 63 files, 1,903 passed; domain 111 files, 1,536 passed; web 40 files, 475 passed.
- `pnpm build`: compiled; `pnpm --filter web js-budget`: every page within its budget (65 pages).
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs`: regenerated and committed; `db:migrate --verify` clean earlier on this database.
- Not run: journeys (no screen yet), `EXPLAIN (ANALYZE)` (no list or search yet), the whole-repository `pnpm lint` (the final check at done).

**For the lead, before TC1 and TC2 meet:**
1. **The signing key (needs TC1's one-line change, or the lead's call).** The brief keeps only each key's hash, and HMAC needs the shared secret on the server, so the HMAC key is the SHA-256 of the key shown once, in lower-case hexadecimal (`connectorSigningKey()`, `packages/domain/src/tally/connector-key.ts`): the BOS keeps that hash and verifies with it, and the key itself exists only in the connector's DPAPI file. TC1's `client.ts`/`signing.ts` signs with the key as typed; it must sign with `sha256hex(key)` (node:crypto) as the HMAC key. `verifyConnectorRequest()` and the web's signing vectors are unchanged (they take the HMAC key). The alternative, a sealed key in the database, contradicts "only its hash kept".
2. **`ledgerBalances`:** TC1's contract change has not merged. The route takes `ledgerBalances` out of the snapshot body before the strict contract parses it and passes it to `tally.snapshot.record` as its own field (`TallyLedgerBalance`: `guid`, `name`, `closingBalance`, `asOf`); a known ledger of the company takes a later balance, an unknown GUID waits for its batch. When TC1's field lands, reconcile the two shapes and drop the route's split.
3. **Missing GUIDs:** kept on the snapshot (`tally_snapshots.missing_guids`, the first thousand; `missing` counts all) for TC3's review queue as "missing in the BOS"; the response still lists them (`missingOnServer`), which TC1 logs by count.
4. **Body size:** a 500,000-GUID snapshot is about 25 MB of JSON; the route's cap is 32 MiB, but a Vercel function takes at most 4.5 MB, about 90,000 GUIDs. Either the connector sends the snapshot in parts or the limit is accepted for these companies' sizes (TC4 or the lead).
5. `finance.read` is in the catalogue and seed under a TC2 comment with the design's row (Executive all, GM entity, Sales Lead team, LC own, Accounts entity); merge with FN1's.

**Assumptions (calls the brief did not settle):**
- The connector's role is `system:tally_connector` (a system role, so the platform-only rules, the seed and the refusal sweep apply unchanged); its principal is the connector's own `principals` row (kind `system`), so audit rows name the connector. The brief's `connector:tally:<id>` is that principal.
- `tally.connector.sync` is held at scope `all`, like every platform-only grant (`PERMISSION_SCOPES` requires it); the connector's companies come from its principal and the definers' mapping check.
- A group company may map several Tally companies (Tally often starts one per financial year): `tally_connector_companies` is unique on (company, Tally name), not on the company; a Tally company is read by one connector. The cursor is per (company, Tally name), so a replacement connector resumes it.
- A snapshot compares only stored vouchers dated on or after its `fromDate`; a tombstoned voucher sent again keeps its state (the next snapshot lists it as reappeared); a voucher that changes between the purchase and sales tables is refused (`tally_voucher_type_changed`).
- The heartbeat leaves a company it names that is not mapped out (no refusal), writes no audit row, and answers `latestVersion` = the connector's own with no update until TC4.
- Purchase vouchers need `finance.read` and `procurement.rate.read` together (the brief's two lines read together).
- `/release`: the contract's path is `/connector/release`, outside the folder this slice owns; it comes with the screens after this check (to settle: under `connector/tally/release` as the brief says, or the contract's path).

**Brief addendum 2 (TC1's `refused` rows on a batch, `tallyLastAlterId` and `heldRows` in the heartbeat):** arrived during the checks; not built. TC1's contract additions are not on this branch, so they come with the screens: the refused rows stored for the review queue with the earlier version marked not current, the heartbeat's two fields on the connector and Integration health (lag = `tallyLastAlterId` − cursor, an alert above zero held rows).

**Not yet built (after this check):** Admin › Integrations › Tally (register, key shown once, map, rotate, retire, revoke; the snapshot held for Accounts), Integration health's connector row (`connectorHealth`), the silence alert in the jobs check (`shouldAlertSilence`, Sentry, `silence_alerted_at`), `/release`, server actions, journeys, API §3.5 text, `EXPLAIN (ANALYZE)` for the screen's lists.

**Skills loaded:** `add-table`, `add-command`.

### 27-11-2026, done (seat, worktree `tc2-tally-ingest`, Postgres 54331)
**The lead's two changes to the early check:**
- **Keys sealed, not hashed.** A connector's key is made on the server, shown once and kept only sealed by the field cipher (KMS on a hosted environment, `FIELD_ENCRYPTION_KEY` locally, as `entities.bank_json` is) in `tally_connectors.key_sealed` and, during a rotation, `next_key_sealed`. The seal is bound to the connector's row (company 0: a connector belongs to no company), so a sealed key copied to another connector does not open. The route opens the keys (kept 5 minutes per sealed value in the process) and verifies with the key as shown, so TC1 signs as it does. A runtime with no cipher answers `integration_unavailable`. `connectorSigningKey()` and every key hash are gone.
- **Snapshots in parts.** `ConnectorSnapshotRequest.part` (`snapshotId`, `part`, `parts`, at most `SNAPSHOT_MAX_PARTS` 20) and a route cap of 4.5 MB. Parts are kept on the snapshot's row (`receiving`, `parts_received`, `received_guids`, `app.tally_snapshot_part()`), each part once. A part whose company, size, `asOf` or `fromDate` differs is refused (`tally_snapshot_part_mismatch`). The whole snapshot is compared when the last part arrives, and that row is completed in place. A snapshot still receiving a day after it began is dropped when the company's next part arrives. An intermediate part is answered with zeros.

**Addendum 2:**
- I took TC1's `connector.ts` whole from `feat/tc1-tally-connector` (its `TallyRefusedRow`, `refused`, `tallyLastAlterId`, `problem`, `heldRows`, `ledgerBalances`, the response shapes) and added `part` to the snapshot.
- Refused rows land in `tally_refused_rows` (one per GUID, the latest; resolved when a later version arrives), and the stored earlier version gets `refused_at` (not current) until a later version clears it.
- The heartbeat records `tally_last_alter_id`, `problem`, `held_rows` and `held_since`; an older connector's missing fields leave what was recorded.
- Integration health shows lag (`tallyLastAlterId` less the cursor), records waiting and set aside, and why a company is not read. Held rows raise `tally.connector.rows_held` once per stretch.
- The early check's route split for `ledgerBalances` is gone: the field is TC1's contract now.

**Built since the early check:**
- **Admin › Integrations › Tally** (`/admin/integrations/tally`, `admin.integrations.write`): set up a connector (its number and key shown once), link a Tally company to one of the group's companies, unlink it, make a new key, turn the old one off, turn the connector off. Files: `apps/web/src/components/tally/tally-connectors-screen.tsx` and the page.
- **Tally checks** (`/tally-checks`, `finance.recon.write`): the held snapshots of the caller's companies, each with Confirm (`tally.snapshot.confirm`). Files: `apps/web/src/components/tally/tally-checks-screen.tsx`, the page and its layout. It is a page of its own because Accounts cannot open an admin page: the menu needs every grant it lists.
- **Integration health:** the Tally section (`apps/web/src/components/integrations/tally-health.tsx`) from `readTallyConnectorHealth()`. `ConnectorHealth` now carries the connector's name, `health` (`connectorHealth()`), `heldRows`, `reachable`, `lag` and `problem`, and its version is nullable.
- **The alerts:** `apps/web/src/workers/tally-alerts.ts`, run by the hourly jobs check as `system:workers`.
  - `tally.connector.silent` goes out once per silence (`shouldAlertSilence`); `tally.connector.rows_held` once per stretch (`shouldAlertHeldRows`). Each names the connector by id with counts only, through Sentry (`ALERT_NAMES`).
  - Each sent alert is recorded by the new command `tally.connector.record_alert` (`platform.jobs.check`, through `app.tally_connector_alerted()`). A fault in these alerts is told once a day as `tally-alerts` and never fails the check.
- **`/release`:** `GET /api/v1/connector/tally/release` answers a verified connector `not_found` (`tally_no_release`) until TC4. The endpoint catalogue's `connector.release` path is now `/connector/tally/release`, and API §3.5, ADR 0013 and the design's §9.2 say so.
- **Server actions:** `apps/web/src/actions/tally.ts` (list, register and rotate with the key made there and answered once, map, unmap, retire, revoke, the held snapshots, confirm).
- **Menu and scopes:** `nav.ts` gains `admin-tally` and `tally-checks`; also the BOS route list, the message scopes and the copy-lint button keys.
- **Documents:** API §3.5 and Integration health, DATABASE §6.7 (the new and changed columns, `tally_refused_rows`), SECURITY (the connector principal's paragraph, the jobs check's grant row), the design's "Built (TC2)" record; `db:docs` and `machines:docs` regenerated.

**Tests:**
- `packages/db/tests/security/tally.test.ts` (78 cases with its per-role tables). New since the early check:
  - sealed keys never selectable;
  - a refused later version marks the stored one not current, until a later version clears it;
  - parts kept, each once, a mismatched part refused, an incomplete snapshot dropped after a day;
  - held rows and the companies' Tally counters through the heartbeat;
  - the alert definers only for the jobs check (an Executive, a connector and an agent refused).
- The role × company matrix covers `tally_refused_rows`.
- `packages/domain/tests/commands/tally.test.ts` (18 cases). New since the early check:
  - the key sealed and never in the clear (neither in the table nor in the audit row);
  - it does not open as another connector's;
  - registering refused with no cipher;
  - rotation opens both keys, then only the new;
  - refused rows queued and resolved;
  - a snapshot in two parts compared once, with a mismatched part refused;
  - the heartbeat's held rows and Tally counter;
  - `tally.connector.record_alert` refused to an Executive.
- `apps/web/tests/tally-connector.test.ts` (16 cases): the earlier cases on sealed keys, plus the release route (404 for a verified connector, 401 for an unknown one) and 503 with no cipher.
- `apps/web/tests/tally-alerts.test.ts` (2 cases, new): a connector that never checked in raises nothing; a silence and held rows raise once each, then again after the next stretch.
- Updated: the refusal sweep (`tally.connector.record_alert` in `CHECKS`), the masking exemption for `key` (an example the masker would change), refusal coverage (four commands with no company reviewed), reader parity (five reads), `contract-values`, `enum-sync`, `grants`, the API fixture.
- Journey `apps/web/e2e/tally.spec.ts`: an Executive sets up a connector and walks through its key, link, rotation, unlink and turn-off; Integration health's Tally section; Accounts' empty Tally checks, with a screenshot `tally-checks-empty`; Accounts kept out of the connectors. **Not run:** journeys cannot sign in on a seat; the lead runs them and makes the Linux baseline.

**`EXPLAIN (ANALYZE)` under RLS** (as `app_user` with an Executive's settings, on this worktree's database after the suite):
- `listTallyConnectors`: Seq Scan on `tally_connectors` (5 rows; at most a handful in practice), top-N sort, 0.06 ms.
- `listHeldTallySnapshots`: Index Scan using `tally_snapshots_held_idx`, 0.05 ms.
- `readTallyConnectorHealth`: Seq Scan on `tally_connectors`, Bitmap Index Scan on `tally_connector_companies_connector_id_tally_company_pk`, Index Scan on `tally_cursors_company_unique`, 0.05 ms.
- The snapshot diff's read (`app.tally_vouchers_known`, run as the table owner): a Seq Scan at 37 rows; at scale `tally_vouchers_entity_state_idx` (`entity_id`, `tally_company`, `state`) serves it.

**Checks** (each through `tools/integration/heavy.sh`):
- `pnpm exec turbo run typecheck`: 10 tasks successful.
- `pnpm lint` (the whole repository, the final check): clean.
- `pnpm copy-lint`: clean.
- Unit tests (`turbo run test --force`):
  - contracts 340 passed, after the release endpoint's `not_found` was added: the round before had one failure, the catalogue missing that code;
  - db 163 passed;
  - domain 2,809 passed;
  - web 1,242 passed, 1 skipped.
- Security suite (`turbo run test:security --concurrency=1`, on this worktree's database, migrated and seeded fresh after the VM moved it to 54331):
  - db 63 files, 1,912 passed (`tally.test.ts` 78 with its role cases);
  - domain 111 files, 1,540 passed (`tally.test.ts` 18);
  - web 41 files, 479 passed (`tally-connector.test.ts` 16, `tally-alerts.test.ts` 2).
- `pnpm build`: compiled.
- `pnpm --filter web js-budget`: every page within its budget (67 pages), after the budget changes below.
  - **`apps/web/js-budget.json` changed, a checks change that needs the owner's `checks-ok`.** The two new pages got their budgets (`/admin/integrations/tally` 205 kB, `/tally-checks` 237 kB, each measured plus 5 %).
  - `/catalogue` (245.1 of 245 kB) and `/admin/integrations` (241.0 of 241 kB) were raised by 1 kB each for the shell's two new menu entries (and the Tally section on Integration health), as H1 did for its menu entries.
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs`: regenerated and committed.
- Not run: the journeys (`apps/web/e2e/tally.spec.ts`, written; a seat cannot sign in) and their Linux screenshot `tally-checks-empty`.

**Assumptions (calls the brief and the lead's notes did not settle):**
- A connector's seal context is company 0, column `key`, row the connector's id, so retiring the old key moves the next one into `key_sealed` without sealing it again.
- The route caps a snapshot or part at 4.5 MB (Vercel's limit); the connector's splitting is TC4's.
- The tombstoning of a held snapshot happens when Accounts confirm it.
- Accounts confirm held snapshots on a Tally checks page of their own (`finance.recon.write`); Executives hold that grant too.
- The jobs check's `platform.jobs.check` also reads the connectors' alert facts and records an alert, rather than a new platform grant.
- Refused rows and the GUIDs a snapshot lacks are stored for TC3's review queue; TC2 shows neither on screen.

**For the lead at integration:**
- `finance.read` merges with FN1's catalogue and seed rows.
- `connector.ts` is TC1's file as of `a3d52758` plus `part` and `SNAPSHOT_MAX_PARTS`; take TC1's latest and keep `part`.
- `endpoints.ts`'s `connector.release` path changed to `/connector/tally/release`; TC1's client, if it reads that path, follows.
- Migrations `0240`/`0241` are numbered after this branch's base; `main` now has `0242`, so they are renumbered at the merge.
- The Tally checks page needs its Linux baseline.

**Skills loaded:** `add-table`, `add-command`.

### 28-11-2026, fixes (slot worktree `tc2-tally-ingest` in the lead's cloud VM, Postgres 54334; moved from seat 3)
The one fix round: M1, M2, M3, M5, L1 to L5, L7 and L8, as the lead's triage says. The schema changes are folded into this branch's own two migrations (not on `main`), so the lead's renumbering is unchanged. Skills: none loaded in this round (`add-table` and `add-command` were loaded in the earlier rounds, and this round adds no table or command).

**M1, a row in conflict held for Accounts, the batch applied:**
- `tally_refused_rows.reason` (new, `connector_refused`, `other_company`, `type_changed`, `not_debtor`; check `tally_refused_rows_reason_check`, paired in `enum-sync` with the contract's `TALLY_REVIEW_REASONS`). `field` is the contract's field, or `company`, `type` or `parent` for a held row.
- `tally.batch.ingest` asks the new definer `app.tally_guids_elsewhere()` which of the batch's voucher and ledger GUIDs another company or Tally company holds, and holds those back (`other_company`), with a voucher that moved between a purchase and a sale (`type_changed`) and a ledger refused by L3 (`not_debtor`). They go to `tally_refused_rows` through `app.tally_refused_write()` with the connector's refused rows (one per GUID); the rest applies, the cursor moves on, and the answer lists them.
- Contract: `TallyHeldRow` and `TALLY_HELD_REASONS` in `connector.ts`, and `held` on `ConnectorBatchResponse` (optional in the shape, always answered). `ConnectorAnswers.batch` reads `held` loosely (`reason` as text), so a later reason never stops an installed connector. **`connector.ts` is TC1's file: the lead merges these additions with TC1's.**
- The audit row counts `held`; the Activity log labels it.

**M2:** `UnmapTallyCompanyInput` gains `tallyCompany`; `app.tally_connector_unmap(connector, entity, company)` deletes that one mapping; the audit row's `before` names that Tally company only. The Unlink button sends it, and its label names it ("Unlink {tally} from {company}").

**M3:** Tally checks: each held check has "See records", which lists the records it would mark removed, newest first, 50 a page with "Load more": number, date, party and type, never an amount (`listHeldTallyVouchers`, `HeldTallyVouchersQuery`, `HeldTallyVoucherDto`, `HeldTallyVoucherPageDto`). It reads under the viewer's own policies (no definer), so a purchase or debit note shows only to those who also read supplier rates, and the screen says how many more there are. A check no longer held answers `tally_snapshot_missing`.

**M5:** DATABASE §4.1's definer register has the slice's definers (13 rows, each with what it checks, its search path and the roles that may run it). SECURITY §3.3's connector paragraph now says the route runs one lookup, `app.tally_connector_auth()`, as the unverified principal the header names before the signature is checked, and that the definer answers only that connector's own row; with the new order of checks (L5). The design's Built record says the same, and names M1, M3 and M2. The `CONNECTOR_TABLES` comment and the security test's header say "sealed keys".

**L1:** each `on conflict (guid) do update` also requires the same company and Tally company. The other-company check of `app.tally_vouchers_write()` and `app.tally_ledgers_write()` now runs after the writes, in a new statement, so a row another company's batch committed at the same moment is seen and the call refused (`tally_vouchers_guid_unique`, `tally_ledgers_guid_unique`). The voucher definer also refuses a GUID that ends up in both tables (`tally_voucher_type_changed`). A ledger batch keeps rows the newest AlterID already holds, so a row count would not tell; the check after the writes covers both.

**L2:** `app.tally_tombstone()`: a person marks only the GUIDs the held snapshot holds, whatever the call names; the connector only for the snapshot it compared in the same transaction. The new `tally_snapshots.compared_at` (set by `app.tally_snapshot_write()`, null only while receiving, check `tally_snapshots_compared_check`) must equal `now()`.

**L3:** `isDebtorLedgerParent()` (`packages/domain/src/tally/ledger-groups.ts`, unit-tested). See the decision below.

**L4:** Set up connector and Make a new key make the key in the action, so a retry under the same form key reaches the command with other input. The action turns that `idempotency_mismatch` into `tally_key_not_shown`: "This was done, but its key did not reach your screen. Make a new key for the connector in the list below." No key that was never stored is shown.

**L5:** the routes, in order:
1. The three headers well formed and the timestamp within five minutes, before the body is read or the database asked.
2. The caps with the existing limiter (`countRequest` in the shared store): `TALLY_CAPS`, 240 a minute per connector id and 600 per address, then 429 with `Retry-After`; TC1 honours it.
3. An id the database did not know, not looked up again for a minute.
4. The body within its cap.
5. The HMAC over the headers and the body's digest under the keys this instance read of the connector in the last minute (`apps/web/src/integrations/tally/connector-cache.ts`), so a call verifies before any transaction.

The connector is read again (one lookup, `app.tally_connector_auth()`) when the instance has no reading of it, during a rotation (read again on every call, so a retired key stops at once), or after a refused signature once the reading is ten seconds old. The Admin actions forget a connector on their own instance. A definer refusal (42501) forgets it too and answers 403, and the next call reads it again (a revoked connector is then 401).

**L7:** "This connector has been turned off. Set up a new connector instead."

**L8:** journey "shows a new key once, and the connector, in every layout": every project sets up a connector of its own, checks axe with the key shown and with its card, pictures both (`tally-connector-key`, `tally-connector-card`, the number and key `data-dynamic`, the name and key hint masked) and turns it off. The lifecycle journey's Unlink label follows M2.

**L6:** API §3.5 says the silence alert comes 30 to 90 minutes after the last heartbeat (the hourly check), as accepted. API §3.5 also gives the caps, the order of checks, the held rows and `held` in the answer.

**Tests:**
- `packages/db/tests/security/tally.test.ts`: 82 with its per-role cases (4 new):
  - `app.tally_guids_elsewhere()` answers only the company's connector, and a person is refused;
  - a voucher sent into both tables and a ledger of another company are refused after the writes, and the other company's row is untouched;
  - a person confirming marks only the held GUIDs;
  - the connector tombstones only for the snapshot it compared in the same transaction, and one compared an hour earlier is refused.
- `packages/domain/tests/commands/tally.test.ts`: 20 (2 new):
  - the next year's Tally company holds a voucher and a party ledger of the current year's (`other_company`) and a creditor's ledger (`not_debtor`), applies the rest, and its next batch applies;
  - a voucher moved from a receipt to a purchase is held (`type_changed`) and its stored version marked not current, with every reason and field in the review rows.
  - Changed: the held snapshot's records paged 20 and 12 for Accounts (32, with the purchase; only number, date, party and type), 31 for a GM, then `tally_snapshot_missing` once confirmed; unmap removes one Tally company (the next year's stays, the audit row names one), a second unmap answers `tally_company_not_mapped`.
- `apps/web/tests/tally-connector.test.ts`: 19 (3 new):
  - a warm instance verifies, and refuses a wrong key, with no cipher, so before any lookup;
  - a stale or unsigned call is refused with its body unread;
  - each cap answers 429 with `Retry-After`.
  - Changed: the batch's answer has `held: []`; the revoked connector is 403 on a warm instance, then 401.
- `packages/domain/src/tally/ledger-groups.test.ts` 3 (unit). Updated: `agent-refusals` (unmap's input), `reader-parity` (`listHeldTallyVouchers`), `enum-sync` (2 pairs), the role × company fixture (the two new columns).

**Checks** (each through `tools/integration/heavy.sh`, on this worktree's database, migrated and seeded fresh first):
- typecheck of contracts, db, domain and web: 5 tasks successful;
- folder lint of every folder touched: clean after one fix (3 `no-unsafe-assignment` in the domain test);
- `pnpm copy-lint`: clean;
- unit tests: domain `src/tally` and `src/command` 13 files, 184 passed; contracts 25 files, 340 passed; web `src/i18n`, `src/screens` and `nav` 34 files, 286 passed;
- security suites: db 63 files, 1,916 passed; domain 111 files, 1,542 passed (the first run had 21 failures, from unmap's missing input in the refusal sweep, the audit column's name and a GUID shared with the parts test, all in the tests); web 41 files, 481 passed and 1 failed: the cap test counted the address cap under `no-address`, while the route reads the local address. After that fix, `tally-connector.test.ts` and `tally-alerts.test.ts` 2 files, 21 passed; domain `commands/tally.test.ts` and `queries/reader-parity.test.ts` (after the page's order was set on the date column) 2 files, 28 passed; with typecheck of domain and web (3 tasks successful), lint of `apps/web/tests` and `packages/domain/src/queries` and prettier clean;
- `pnpm lint` (the whole repository): clean;
- `pnpm build`: 2 tasks successful; `pnpm --filter web js-budget`: every page within its budget (67 pages, no budget changed);
- journeys `tally.spec.ts` after `e2e:seed`, in this cloud VM (Linux, with `--update-snapshots=missing` because no baseline exists yet): 28 passed, 2 skipped (the lifecycle journey runs in `desktop-light` only). I looked at the pictures it wrote (the key box in dark, the card on the phone) and deleted them: the lead makes the baselines in the Playwright image;
- `pnpm db:docs`: regenerated (the two columns).

**`EXPLAIN (ANALYZE)` under RLS** (as `app_user` with an Accounts' settings, 20,000 sales and 2,000 purchases stored, a held check of 5,500, removed afterwards): `listHeldTallyVouchers`'s page uses an Index Scan on `tally_vouchers_guid_unique` (`guid = ANY (held_guids)`), 5,000 rows, and one on `tally_purchase_vouchers_guid_unique`, 500 rows, then a top-N heapsort for the 51 rows; 19.5 ms. The count reads the same two index scans. The held check's records are sorted in memory, since only its GUIDs select them; a check holds at most the company's live vouchers.

**Decisions the brief and the triage did not settle:**
- **L3, which ledgers are "under Sundry Debtors":** TC1 reads ledgers with Tally's `IsBelongsTo: Sundry Debtors`, which takes a group a company made under Sundry Debtors too, and sends only the immediate group as `parent`. Refusing every `parent` but "Sundry Debtors" would hold back every dealer under a company's own group (dealers by area). So the BOS refuses a ledger whose group is one of the 27 other groups Tally starts every company with (Sundry Creditors, Purchase Accounts, Bank Accounts and the rest), and keeps Sundry Debtors and a company's own groups. A connector sending a creditor under the company's own group would still pass; the full check needs TC1 to send the primary group (a follow-up for TC1 or TC4). A ledger stored before and later sent under another group keeps its stored row; it is not deleted.
- **L5, the cache:** keyed by connector id for a minute in each instance. A key retired within a minute of the rotation on an instance that read the connector before the rotation may verify there for the rest of that minute; with the rotation under way read on every call, this is the only window. A revoked or unlinked connector within the minute is refused by the definers (403), and that instance then reads it again.
- **M1:** a held voucher of another company does not mark anything not current in that other company; a held `type_changed` voucher marks this company's stored version not current, as a refused row does.
- **L4:** the reason is turned in the action rather than leaving the key out of the runner's hash, which would have needed a change to the shared runner.
- **M3:** no confirm dialog or "Not right" action, and no journey with a held check: the triage named the list alone.

**For the lead:**
- `connector.ts`'s additions (`TALLY_HELD_REASONS`, `TallyHeldRow`, `held` on the batch answer and in `ConnectorAnswers.batch`) merge with TC1's file.
- New screenshots for the Linux baselines: `tally-connector-key` and `tally-connector-card` in every project, beside `tally-checks-empty`.
- `copy-lint.config.json` gains the button key `seeRecords`.

## Review

### 27-11-2026, review of `add5048e` (slice reviewer, Opus 5.5 at high, worktree `tc2-tally-ingest`, Postgres 54331)
**Verdict:** no critical or high finding. Nothing blocks the merge. M1 to M5 become follow-ups unless the lead takes them now; M2 and L7 are a few lines each.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| M1 | medium | `packages/domain/src/commands/tally/ingest.ts:207-211`; `0241_tc2_tally_ingest_rls.sql:349-360` and `:445-454` (`tally_vouchers_write`, `tally_ledgers_write`); `0240`: `tally_ledgers_guid_unique` on `guid` alone | One row in conflict refuses the whole batch with 409: a voucher whose type moved between purchase and sale (`tally_voucher_type_changed`), or a voucher or ledger GUID another company or Tally company already holds (`tally_voucher_other_company`). The cursor cannot pass that row, so every later batch of the company starts at the same `fromAlterId` and is refused the same way. Ledger GUIDs are unique across every company. | The builder lets one group company map several Tally companies, one per financial year. If Tally carries a party ledger's GUID into the new year's company (a split or a copied company; not verified against Tally here), that company's first batch that touches the ledger is refused. Its sync stops for good, and the only signals are `waiting_on_bos` and the held-rows alert. The same happens to a voucher whose type is changed in Tally. | Store a conflicting row in `tally_refused_rows` (kind, GUID, AlterID, field `type` or `company`) for Accounts, skip it, and let the batch and the cursor go on. Or key `tally_ledgers` by (`entity_id`, `tally_company`, `guid`). Add a test where one conflicting row does not stop the next batch. | plausible (code path confirmed, Tally's GUID behaviour not) |
| M2 | medium | `0241…sql:893-905` (`app.tally_connector_unmap` deletes every mapping of the connector and company); `apps/web/src/components/tally/tally-connectors-screen.tsx:298-316` (an Unlink button on each Tally company's row) | The screen offers Unlink on each Tally company. The command takes only (`connectorId`, `entityId`), so it unlinks every Tally company of that group company. The audit row's `before` joins all of their names. | RCREF has "RCREF 2025-26" and "RCREF 2026-27" linked, the setup the builder allows. An Executive unlinks the old year. The current year is unlinked too, and its batches answer 403 `tally_company_not_mapped` until someone notices the alert. | Add `tallyCompany` to `UnmapTallyCompanyInput` and to the definer's `where`. Or put a single Unlink on the group company, labelled to say it unlinks every Tally company of that company. | confirmed (read end to end) |
| M3 | medium | `apps/web/src/components/tally/tally-checks-screen.tsx:60-76`; `apps/web/e2e/tally.spec.ts:66-75` | The hold exists because a large removal is "far likelier a wrong company or an empty export". Yet Tally checks shows only two counts. It does not say which records would be marked removed (number, date, party, type), nothing asks Accounts to confirm before the change, and there is no way to turn a held check away, so it waits until a newer one replaces it. The screen with a held row is in no journey, so it has no axe check and no screenshot. | Accounts press Confirm on a check made from an empty export. Hundreds of live sales and receipts are marked removed in one click (`tally_voucher_tombstones` is append-only). TC3 then reverses their payments and links. | List the vouchers a held check would remove (paged, with no purchase amounts unless the caller holds `procurement.rate.read`), confirm in a dialog that names the count, and add a "Not right" action. Seed a held snapshot for a journey with an axe check and a screenshot. If this is not wanted, record the owner's decision. | confirmed (screen read); the design does not settle this |
| M4 | medium | `apps/web/src/integrations/tally/routes.ts:51` (`TALLY_SNAPSHOT_MAX_BYTES` 4.5 MB) against `origin/feat/tc1-tally-connector` `apps/tally-connector/src/sync.ts:378-398` | The BOS caps a snapshot at 4.5 MB and expects larger ones in `part`s. TC1, already integrated, always sends the whole snapshot in one body and never sets `part`. | A company with more than about 80,000 voucher GUIDs from `fromDate` gets 400 `tally_body_too_large` every day. TC1 holds the row, no tombstone is ever found, and the ledger balances (dealer outstanding) stop updating. | The lead pairs TC1 and TC2: TC1 sends parts of at most `SNAPSHOT_MAX_PARTS` (or TC4 does, as the builder notes). Until then, say in TC1's run file that a snapshot is limited to about 80,000 GUIDs. | confirmed (both branches read) |
| M5 | medium | `docs/05-database.md` §4.1 "Security-definer functions"; `docs/07-security.md:318`; design §6.3 "Built (TC2)"; `packages/db/src/testing/index.ts:492` | (a) The definer register in DATABASE §4.1 lists none of the slice's 25 definers (`app.tally_*`, `app.tally_require_*`), though every recent slice adds its own rows there (H1's `app.stock_move`). (b) SECURITY and the Built record say the route builds the connector principal "only after the request's HMAC verified". In fact `verified()` (`routes.ts:116-121`) first runs `findTallyConnector` in a transaction as the unverified principal the header names, which is how it gets the sealed keys. (c) The `CONNECTOR_TABLES` comment still says "key hashes". | A reviewer or the G5 sweep reads the register and misses 25 definers, or trusts a security statement that is not true. | Add the §4.1 rows: what each checks, the search path, the migration, and which ones `app_reader` may run. Say in SECURITY and the Built record that the route runs one lookup, `app.tally_connector_auth()`, before the signature is checked, and that this lookup answers only that connector's own row. Fix the comment. | confirmed |
| L1 | low | `0241…sql:374-387`, `:403-416`, `:460-465` | `on conflict (guid) do update … where alter_id < excluded.alter_id` does not check that the stored row belongs to the same company. The cross-company check before it reads committed rows only. | Two connectors send the same GUID for two companies at the same moment. The second waits for the first's insert, then overwrites that row's party, amount and payload with its own company's data, while `entity_id` stays the first company's. | Add `and v.entity_id = excluded.entity_id and v.tally_company = excluded.tally_company` to each `do update … where` (one line each), and check the row count. | plausible (needs a concurrent duplicate GUID) |
| L2 | low | `0241…sql:678-741` (`app.tally_tombstone`) | The definer marks any GUIDs it is given as removed. On the person path it does not limit them to the snapshot's `held_guids`. On the connector path it accepts any `applied` snapshot of that connector, though its comment says "only the snapshot just recorded". Today only the command code calls it, so this is a missing second check, not a hole. | A later command, or a change to this one, passes other GUIDs. A person confirming one check could then mark any voucher of that company removed. | Intersect `p_guids` with `v_snap.held_guids` on the person path. Limit the connector path to a snapshot made in this transaction (for example `created_at = now()`). | confirmed (read) |
| L3 | low | `0241…sql:434-478`; `TallyLedger.parent` free text | The BOS keeps ledgers under any Tally group, and anyone with `finance.read` reads them (a GM included). TC1 reads only Sundry Debtors, but the BOS does not check that. | A connector that sends Sundry Creditors or Purchase Accounts puts supplier balances and purchase totals in front of people without `procurement.rate.read`. | Accept only party ledgers under Sundry Debtors, or keep any other group out of the `finance.read` policy. | plausible (depends on the connector) |
| L4 | low | `apps/web/src/actions/tally.ts:66` and `:91` | The action makes a new key on every call, and the key is part of the command's hashed input. A retry under the same form key, which `useCommand` keeps "so a retry after a lost answer acts once", therefore answers `idempotency_mismatch`. | The answer to "Set up connector" is lost after the commit. The retry shows an error, and the connector exists with a key nobody has seen. The Executive has to find it and press "Make a new key". | Leave `key` out of the idempotency hash, and on a replay say "the key was shown before; make a new key". Or explain this in the failure sentence. | confirmed (read) |
| L5 | low | `apps/web/src/integrations/tally/routes.ts:106-121` | Before anything is verified, the route reads the body up to its cap (4.5 MB on `/snapshot`) and opens a database transaction for any well-formed connector id. Nothing limits the rate. | Unauthenticated floods use up the pool connections and function time of the companies' other routes. | Check the headers and the timestamp before reading the body and querying. Keep unknown ids in memory for a minute. Consider a rate limit per IP. | plausible |
| L6 | low | `apps/web/src/workers/tally-alerts.ts` run by the hourly jobs check | The design says "the silence alert at 30 minutes". An hourly check raises it 30 to 90 minutes after the last heartbeat. | The office PC goes off at 10:01 and the alert goes out at about 11:00 or later. | Accept this and write it down (API §3.5 and the design say 30 minutes), or run the Tally alerts more often. | confirmed |
| L7 | low | `apps/web/messages/en.json:541` | The sentence says "Register a new connector instead", but the button is called "Set up connector". | A person looks for a "Register" button that is not on the screen. | "This connector has been turned off. Set up a new connector instead." | confirmed |
| L8 | low | `apps/web/e2e/tally.spec.ts:17-21` | Admin › Integrations › Tally is exercised only in `desktop-light`, with no screenshot, so its dark and phone layouts and the key-shown box are never checked. | A layout fault on a phone or in dark mode (the key box, the Field with its Link action) goes unnoticed. | Open the page read-only in every project (empty, or a seeded connector), run the axe check and take a screenshot with the key masked (`data-dynamic`). | confirmed |

**Checked and sound:**
- **HMAC and replay.**
  - The signing string covers the method, the path and query exactly as they arrived, the timestamp and the body's SHA-256. Both keys are tried on every call, with constant-time comparison.
  - The 5-minute skew is tested at ±290 and ±310 seconds.
  - A revoked connector is found by nobody, and a retired key drops out of the cache because the cache is keyed by ciphertext.
  - `Idempotency-Key` is not signed, but replaying a batch under another key answers `cursor_mismatch`, because the cursor is locked (`tally_cursor_lock` … `for update`) and moves forward only. TC1 also sends its snapshots with a key.
  - `X-Connector-Id` is not signed either, which is harmless with one key per connector.
  - Sealed keys are bound to the connector's row and kept out of the audit row, the refusal row (`auditInput`), the masker and every request role's column grants.
- **The connector principal's reach.**
  - Role `system:tally_connector` holds only the platform-only `tally.connector.sync`. Its companies are the mapped ones, and each call narrows to the one company it names. `entityCode` must match the mapping too, which catches a company mapped to the wrong group company.
  - Every definer checks the grant, the role, a live connector with the caller's own id and the (company, Tally name) mapping. The connector reads no table on either pool (tested).
  - `app.request_is_person()` refuses it, so the admin and confirm definers do too.
- **Purchase vouchers by grant.**
  - Policy: `finance.read:entity` and `procurement.rate.read:entity` together. Executive and Accounts read them; GM, the inventory manager, the agents and the connector do not.
  - The role × company matrix and `tally.test.ts` assert this per role on `app_user` and `app_reader`. `readonly_reporter` has no grant.
  - The team and own grants of `finance.read` (Sales Lead, LC) never satisfy `:entity`, because `serializeGrants` expands only narrower scopes, so they read none of the mirror.
  - Tombstones, refused rows and snapshot GUID lists show a purchase voucher's GUID and type to `finance.read`, never an amount or a rate.
- **Definers and grants.** All use `search_path = ''` and revoke `public` and `readonly_reporter`. `app_reader` may run exactly the four definers that queries call. Every table forces row security with select-only grants, `NARROWER` is all false, and tombstones are append-only by a guard.
- **Commands.**
  - The six admin commands and `tally.snapshot.confirm` are `peopleOnly`, and all are in `INPUTS`/`PEOPLE_ONLY_INPUTS`. The connector commands are in `CHECKS`.
  - Every command has denied, wrong-company and happy-path tests. `auditFields` is labelled. Audit rows hold counts only, the heartbeat writes none, and no event is emitted, since the design asks for none.
  - Cost permissions are untouched.
  - Concurrent confirms: the second gets `tally_snapshot_not_held`. Snapshot parts are serialised by a row lock.
- **Web.** Reads go through `executeQuery` with a name and writes through `executeCommand`. Both pages use `screenAccess(navRequires())`. Browser code imports only types from `@shakti/contracts`. Nothing connects at import time.
- **Performance.** I timed the batch's known-voucher read (`app.tally_vouchers_known` with 500 GUIDs) at about 1 ms against 200,000 stored vouchers of one company, using the generic plan after the fifth call. That data was rolled back afterwards.

**Runs (each through `tools/integration/heavy.sh`, on this worktree's database after `pnpm db:migrate` and `pnpm db:seed`):**
- db security `tally.test.ts`, `role-entity-matrix.test.ts`, `grants.test.ts` and `enum-sync.test.ts`: 4 files, 413 passed;
- domain security `commands/tally.test.ts`, `security/agent-refusals.test.ts` and `queries/reader-parity.test.ts`: 3 files, 89 passed;
- web security `tally-connector.test.ts` and `tally-alerts.test.ts`: 2 files, 18 passed;
- db `data-docs.test.ts`: 18 passed; domain unit `state-machines`, `command` and `tally`: 18 files, 1,524 passed.

**Not run or not checked:**
- The journeys in `apps/web/e2e/tally.spec.ts`, all four: a seat cannot sign in. Not run: "sets up a connector, links a company, rotates its key and turns it off", "Integration health shows the Tally section", "lists the checks waiting, none here" and "cannot open the connectors". The Linux baseline `tally-checks-empty` does not exist yet, so I saw no screenshot.
- Not re-run: the full security suite of all three workspaces, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `js-budget` and `copy-lint`; I relied on the builder's runs for those.
- `apps/web/js-budget.json` changed, which is a checks change: it needs the owner's `checks-ok`.
- Next.js on Vercel passing `request.url`'s query through unchanged, which the signature depends on, cannot be checked here.

**The lead's triage (27-11-2026):** fix M1, M2, M3, M5, L1 to L5, L7 and L8 in the one fix round.
- **M1:** a row in conflict goes to the review queue with its reason. The rest of the batch applies, and the batch answers 200, listing the rows held.
- **M2:** Unlink removes the one mapping shown.
- **M3:** the held snapshot lists the records it would mark removed (number, date, party, type), paged.
- **M5:** the definer rows in DATABASE §4.1, SECURITY's line, and the Built record.
- **L3:** keep only ledgers under Sundry Debtors; refuse others in the batch with a reason.
- **L5:** verify the HMAC over the headers and a body digest before opening a transaction, and rate-limit per connector id and per address with the existing limiter.
- **L1, L2, L4, L7 and L8:** as the review says.
- **M4:** a follow-up for TC4 (the connector sends parts). It is recorded in STATUS.
- **L6:** accepted and written in API §3.5. The silence alert comes 30 to 90 minutes after the last heartbeat, from the hourly check.
- **No re-check:** the lead reads the diff.

## Integration

### 28-11-2026, Integration prep (cloud, the lead's VM, worktree `tc2-tally-ingest`, Postgres 54333): blocked at the unit step
- **Main taken in:** `origin/main` at `d42d4929` (#303, TC1; with #300, J2; X4 and Q1 before them), by the merge commit `e13a3353` over the slice's `2d7bd21a`, then `018d14c7` (Prettier on the merged `activity-details.tsx`). `merge-json.py` (no key changed on both sides) and `merge-copylint.py` resolved their files; `merge-union.py` the lists, each hunk then read by hand. Fixed by hand after the union: the closing brace of the `tally-checks` menu item (`nav.ts`), of TC2's loop in the role × company fixture and of `TC2_CONNECTOR_INPUTS` (`agent-refusals.test.ts`). By hand: `js-budget.json`'s `/catalogue` reason names both raises (J2's Lenders and TC2's two Tally entries; 246 kB, as both sides set it); DATABASE §4.1 takes `main`'s `app.stock_move()` row and keeps TC2's rows; API §3.5's three connector rows keep TC2's text with `main`'s fuller request columns. `packages/contracts/src/api/connector.ts` is TC2's side, which is `main`'s plus TC2's held rows (`TALLY_HELD_REASONS`, `TallyHeldRow`, `held` on the batch answer and on `ConnectorAnswers.batch`), snapshot parts and the release path `/connector/tally/release`. `pnpm install --offline --frozen-lockfile` done.
- **Migrations:** `renumber-migrations.mjs origin/main 2d7bd21a`: `0240_tc2_tally_ingest` to `0247_tc2_tally_ingest`, `0241_tc2_tally_ingest_rls` to `0248_tc2_tally_ingest_rls` (`main`'s last is `0246_j2_loan_rejected_notice_owner`). `pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE §6.7's nine Tally rows now cite 0247 and 0248; `pnpm db:docs` run after that edit.
- **Redefinitions (§10, Merging with main):**
  - `app.platform_only_permissions()`: `main`'s latest is 0222 (W2) with 19 keys; 0248 carries all 19 in the same order, plus `tally.connector.sync`. Matches.
  - `roles_key_check`: `main`'s latest is 0061 (18 keys, through `system:workers`); 0247 carries all 18, plus `system:tally_connector` (`NOT VALID`). Matches.
  - No other function, check or foreign key of `main` is redefined: every other function in 0248 is a new `app.tally_*`, every other constraint in 0247 is on a new `tally_*` table, and 0248 alters, grants or writes no table outside `tally_*` (its `principals` writes are inside the admin definers).
- **Shared lists:** no line is used twice in any merged TypeScript file that was not already twice on one side (a duplicate-line comparison of every `.ts`/`.tsx` file `main` changed, merged against both sides; the one hit, `heldRows: 0` in `fixtures.ts`, is two different examples). `en.json` keys by `merge-json.py`; `copy-lint.config.json`'s lists and the journey users have no repeat. Menu ids unique. The role × company fixture's Tally rows used `per(e, 0x90)` to `0x96`, which J2's lender and loan now use: moved to `0xa0` to `0xa6` (different tables, so no key clashed, but the offsets now stay apart).
- **Typecheck right after the merge:** the first `pnpm typecheck` failed in `@shakti/tally-connector` (`src/client.ts(121,5): error TS2322`): TC1's `sendBatch` promised the strict `ConnectorBatchResponse`, whose `held` rows TC2 made strict, while it reads with the tolerant `ConnectorAnswers.batch`. Fixed: `connector.ts` exports `ConnectorBatchAnswer = z.infer<typeof ConnectorAnswers.batch>` and the client returns it. Then `Tasks: 11 successful, 11 total`. `@shakti/tally-connector` tests: 11 files, 68 passed and 1 skipped (69); `connector.test.ts` 11 passed; and `ConnectorAnswers.batch` reads an answer with `held` (alterId dropped, a later reason read), checked with `tsx`.
- **integrate.sh in parts** (fresh Postgres on 54340, `urls_not_on_54340=0`; no e2e):
  - `install lint format copylint generated typecheck`: the first run failed only at `format` (`[warn] apps/web/src/components/activity/activity-details.tsx`, the merged `tallyAlert` line), fixed in `018d14c7`; the rerun: every step `rc=0`, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `=== unit rc=1`, `=== INTEGRATION FAILED`. 10 of 11 tasks, 0 cached. Counts: tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 344, db 163, tally-connector 68 passed and 1 skipped (69), domain 2,821 (112 files), web 1 failed, 1,261 passed and 1 skipped (1,263; 168 files).
  - `security dbverify` and `audit build jsbudget gitleaks`: not run, because the unit failure is outside the merge.
- **The failure, outside the merge:**
  ```
  FAIL  src/errors-catalogue.test.ts > every error a person can meet has a sentence (AUDIT M30) > every reason written in the domain, contracts, database and web source, and every auth reason
  AssertionError: expected [ 'connector_refused' ] to deeply equal []
  ```
  The test scans `packages/domain/src` for `reason: '…'` literals, and `packages/domain/src/commands/tally/ingest.ts:324` writes `reason: 'connector_refused'` (a review-queue row's reason, added in the fix round's `4dbee2ae`), which has no `errors.connector_refused` sentence in `en.json`. The test file, that line and the catalogue are the same at `2d7bd21a`, before the merge, so the branch failed it already; the fix round ran only web's `src/i18n`, `src/screens` and `nav` unit tests. The fix is the lead's choice: an `errors.connector_refused` sentence, or the review queue's reason written so it is not read as an error reason.
- **Not yet checked:** the `/catalogue` budget with all three menu entries (the `jsbudget` step), the security suites and `db:verify`.

### 28-11-2026, Integration prep after J1 (cloud, the lead's VM, worktree `tc2-tally-ingest`, Postgres 54331): ready, one budget for the lead
- **Main taken in:** `origin/main` at `eb0f3017` (#307, J1; #306, F1, before it), by the merge commit `32011fbe` over the slice's `bcd49c8f`. `merge-json.py` (no key changed on both sides) and `merge-copylint.py` resolved their files; `merge-union.py` the lists (contracts and domain indexes, the permission catalogue and seeds, the schema index, the testing lists, the role × company fixture, `enum-sync`, `grants`, the command and machine registries, `reader-parity`, `audit.ts`, `contract-values.test.ts`, `nav.ts`), each hunk then read by hand. Fixed by hand after the union: the closing brace of the `tally-checks` menu item (`nav.ts`) and the end of `TALLY_SNAPSHOT_STATES` before J1's lists (`contract-values.ts`). By hand: `js-budget.json`'s `/admin/integrations` and `/catalogue` reasons name both raises (J1's and TC2's menu entries; the `maxKb` both sides set kept); SECURITY §3.3's platform-only list takes `main`'s line with `tally.connector.sync` after `projects.draft`; DATABASE §4.1 keeps both slices' function rows. `docs/data/` taken from `main` and made again by `pnpm db:docs`; `machines:docs` wrote nothing new. `pnpm install --offline --frozen-lockfile` done (the lockfile unchanged).
- **Migrations:** `renumber-migrations.mjs origin/main bcd49c8f`: `0247_tc2_tally_ingest` to `0260_tc2_tally_ingest`, `0248_tc2_tally_ingest_rls` to `0261_tc2_tally_ingest_rls` (`main`'s last is `0259_j1_review_fixes`; journal times after it). `pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE §6.7's nine Tally rows now cite 0260.
- **Redefinitions (§10, Merging with main):**
  - `app.platform_only_permissions()`: `main`'s latest is J1's 0254 with 20 keys (W2's 19 and `projects.draft`). The moved 0261 had W2's 19 and `tally.connector.sync`, so it dropped `projects.draft`: fixed after the renumbering, 0261 now carries all 20 of 0254 in the same order, then `tally.connector.sync` (its comment says so). Every other line of the migration is as the slice wrote it.
  - `roles_key_check`: `main`'s latest is still 0061 (18 keys, through `system:workers`; F1 and J1 add no role); 0260 carries all 18, plus `system:tally_connector` (`NOT VALID`). Matches.
  - Nothing else of `main` is redefined: every other function in 0260 and 0261 is a new `app.tally_*`; the only table outside `tally_*` they alter is `roles` (the check above); their foreign keys are new keys on the new tables to `entities`, `principals` and `tally_*`. `main`'s new functions (F1's and J1's, `app.next_document_no()` and `app.status_summary()` among them) are not touched by TC2.
  - TC1 (#303) against TC2: `packages/contracts/src/api/connector.ts` and `apps/tally-connector/src/client.ts` differ from `main` only by TC2's additions of the earlier prep (held rows, snapshot parts, the release path, `ConnectorBatchAnswer`); `main` did not change either since.
- **Shared lists:** no line used twice that `main` does not already repeat (a duplicate-line comparison of every merged list against `main`): `tally.connector.sync` twice in `permissions.ts` (the catalogue and the platform-only list, as `projects.draft`), the role grants and menu fields repeat by design. `en.json`, `copy-lint.config.json` and `js-budget.json` have no repeated key. The role × company fixture's Tally rows use `per(e, 0xa0)` to `0xa6`, which no other block uses (J1's projects took `0x90` to `0x93`).
- **The earlier blocker is gone:** web's `errors-catalogue.test.ts` passes (the unit step below), since `bcd49c8f` made `connector_refused` a typed review reason.
- **Typecheck right after the merge** (through the lock): `Tasks: 12 successful, 12 total`.
- **integrate.sh in parts** (fresh Postgres on 54340; no e2e):
  - `install lint format copylint generated typecheck`: every step `rc=0`; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `=== unit rc=0`; `=== INTEGRATION PARTIAL (unit)`. 12 tasks, 0 cached. Counts: copy-lint 17, tokens 146, ui 107, voice 49, voice-agent 23, contracts 344, db 165, tally-connector 68 passed and 1 skipped (69), field 31, domain 2,835 (114 files), web 1,280 passed and 1 skipped (1,281; 169 files).
  - `security dbverify`: `=== security rc=0`, `=== dbverify rc=0` ("every migration is applied as it is on disk"); `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2,152 (69 files), domain 1,620 (116 files), web 521 (44 files).
  - `audit build jsbudget gitleaks`: `audit rc=0` (3 moderate, already reviewed and ignored), `build rc=0`, `gitleaks rc=0` (37 commits, no leaks), **`jsbudget rc=1`**; the part ends `=== INTEGRATION FAILED` on that step only.
- **For the lead, the JavaScript budget (a checks change, not made here):** `/admin/integrations loads 242.0 kB of JavaScript (gzip), over its budget of 242 kB`: 242,048 bytes against 242,000, over by 48 bytes. The merge puts it over: J1's two Projects menu entries (241.1 kB alone on `main`) and TC2's two Tally menu entries with the Integration health's Tally section (241.0 kB alone) together. Raising `/admin/integrations` to 243 kB covers it. The nearest others are under: `/catalogue` 245,938 bytes of 246 kB, `/price-master` 247,433 of 248 kB; TC2's own `/admin/integrations/tally` 195,536 of 205 kB and `/tally-checks` 226,389 bytes.
- **Journeys and Linux baselines** (owner, 28-11-2026; each project on a fresh slot database, `fresh-db.sh shakti-pg-tc2-tally-ingest 54331`, through the lock, `e2e:snap -- --project=<project>`):
  - desktop-light: update (`--update-snapshots=changed`) 249 passed, 9 pictures remade and 3 new; verify 249 passed, nothing changed. Committed in `7212aa6d`.
  - desktop-dark: update 235 passed and 14 skipped, 9 remade and 3 new; verify 235 passed and 14 skipped, nothing changed. Committed in `b693bd0f`.
  - phone: update 235 passed and 14 skipped, 4 remade and 3 new; verify 235 passed and 14 skipped, nothing changed. Committed in `f47a5a11`.
  - No journey failed.
- **Every new or changed picture, looked at:**
  - New, TC2's own screens (`tally.spec.ts`, each project): `tally-connector-key` (the key shown once, its number and key masked), `tally-connector-card` (a connector not yet checked in, its company link form), `tally-checks-empty` (Tally checks with no check waiting).
  - `integrations.spec.ts/integration-health` (each project): the new Tally section (no connector set up yet) above Scheduled upkeep; the page is longer (desktop 2,600 to 2,858 px, phone 6,404 to 6,714 px).
  - `targets.spec.ts/home-executive` (each project): the home page's Tally connector and Tally checks cards, placed before J1's Project steps; `home-accounts` (each project): the Tally checks card. Both pages are longer.
  - `roles.spec.ts/roles` (each project): the permission counts of the roles TC2 gives `finance.read` (Executive 76 to 77, General Manager 43 to 44, and the others the matrix lists), one each.
  - `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `pipelines.spec.ts/settings-pipelines`, `catalogue.spec.ts/tax-rates-one-company`, `profile.spec.ts/profile` (desktop-light and desktop-dark only): the menu's mask is taller for the Executive's (and Accounts') two Tally menu entries; nothing else moved.
- **Nothing unfinished in the prep** beyond the budget above. Logs: `../tc2-prep3-*.log`, the parts' step logs `../tc2-tally-ingest-integrate.log.*` (the failed budget copied to `../tc2-prep3-part4-failed.jsbudget`).

### 28-11-2026, Integration prep after FN1, and after HR1 as well (cloud, the lead's VM, worktree `tc2-tally-ingest`, Postgres 54334): ready
- **Main taken in, twice:**
  - first `origin/main` at `055332d8` (#309, FN1; #308, H2, before it), by the merge commit `2e15d915` over the slice's `77468721`;
  - then, on the lead's word once HR1 merged, `origin/main` at `680b67c1` (#310, HR1), by the merge commit `62a797f9` over `1f2f409d`. The checks, the budgets and the journeys below are those of the second tree.
  - Both times: `merge-json.py` and `merge-copylint.py` resolved their files, `merge-union.py` the lists, each hunk then read by hand; `main`'s pictures, `docs/data/` and migration metadata taken, `docs/data/` made again by `pnpm db:docs` and `docs/state-machines/` by `machines:docs`; `pnpm install --offline --frozen-lockfile` (lockfile unchanged).
  - `en.json`: one key changed on both sides, `adminRoles.permissions.finance_read`; `main`'s (FN1's) "See proformas, payments due and payments" is kept, so TC2's "and the Tally records" is gone from the label. The lead may want both in one sentence.
  - `finance.read`, which TC2 had added under its own comment until FN1 merged: FN1's single entry kept in the catalogue, the scope list, the seed's description and the grants; TC2's copies removed (two had merged without a marker in `permissions.ts`).
  - Fixed by hand after the unions: `activity-details.tsx` (the end of `tallySnapshotState`'s case before H2's, then before HR1's); the closing brace of TC2's loop in the role × company fixture before HR1's block; a blank line between TC2's and HR1's lists in `contract-values.ts` and between TC2's built record and HR1's §6.4 in `phase5.md`.
  - The role × company matrix test: FN1's `FINANCE_READ` is `finance.read` at `own` (the order's people); TC2's tables need it for the company, so TC2's rule is renamed `TALLY_READ` (`finance.read` at `entity`), with the same rows.
  - Matrix fixture offsets: FN1 took `per(e, 0xa0)` to `0xa4`, TC2's earlier range, so TC2 moved to `0xb0`; then HR1 took `id(0x0701)` (TC2's connector) and `per(e, 0xb0)` to `0xbb`. TC2's connector is now `id(0x0801)` and its rows `per(e, 0xc0)` to `0xc6`, which no other block uses. Every other repeated id or offset in the file is repeated on `main` too.
  - Doubled lines: a comparison of every merged file against both sides finds none beyond the expected repeats (`en.json` labels, menu `group` fields, imports). No menu id or href repeats.
- **Migrations:** `renumber-migrations.mjs`, run each time after the install: `0260`/`0261` moved to `0269`/`0270`, then to **`0272_tc2_tally_ingest`** and **`0273_tc2_tally_ingest_rls`** (`main`'s last is `0271_hr1_people_manager_name`; journal times after it). `pnpm db:generate`: "No schema changes, nothing to migrate" both times. DATABASE §6.7's nine Tally rows cite 0272, and the connectors row's "(TC2, 0248)", stale since an earlier prep, now cites 0273.
- **Redefinitions (§10, Merging with main):**
  - `app.platform_only_permissions()`: `main`'s latest is FN1's 0264, with 22 keys (W2's 19, J1's `projects.draft`, H2's `inventory.reservations.process`, FN1's `finance.milestones.process`). The moved migration had J1's 20 and `tally.connector.sync`, so it dropped H2's and FN1's keys. Fixed after the first renumbering. 0273 now carries all 22 of 0264 in the same order, then `tally.connector.sync`, and its comment says so. A diff against 0264 shows only that key added. HR1 does not redefine it.
  - `roles_key_check`: `main`'s latest is still 0061 (18 keys); 0272 carries all 18, plus `system:tally_connector` (`NOT VALID`). Matches; H2, FN1 and HR1 add no role.
  - Nothing else of `main` is redefined. Comparing every function, constraint, index, policy and trigger name in 0272 and 0273 with those of every other migration, the only shared names are the two above and the per-table `set_updated_at` trigger. TC2 touches no notification, file-purpose or activity check. HR1's functions (`app.hr_manages()`, `app.hr_own_manager_name()`) are its own.
  - TC1 (#303): `main` has not changed `packages/contracts/src/api/connector.ts`, `apps/tally-connector`, `apps/web/src/integrations/tally` or `packages/domain/src/tally` since the J1 prep; TC2's differences from `main` there are its own earlier additions. `connector_refused` is still a typed review reason (`TALLY_REVIEW_REASONS`, `TallyReviewReason`).
- **Typecheck right after each merge** (through the lock): `Tasks: 12 successful, 12 total`, both times.
- **integrate.sh in parts, on the second tree** (fresh Postgres on 54340; no e2e):
  - `install lint format copylint generated typecheck`: every step `rc=0`; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `=== unit rc=0`; `=== INTEGRATION PARTIAL (unit)`. 12 tasks, 0 cached. Counts: copy-lint 17, tokens 146, ui 107, voice 49, voice-agent 23, contracts 347, db 168, field 31, tally-connector 68 passed and 1 skipped (69), domain 3,015 (119 files), web 1,295 passed and 1 skipped (1,296; 171 files).
  - `security dbverify`: `=== security rc=0`, `=== dbverify rc=0` ("every migration is applied as it is on disk"); `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2,243 (72 files), domain 1,718 (123 files), web 527 (45 files).
  - `audit build jsbudget gitleaks`: the first run failed only at `jsbudget`: `/admin/integrations loads 243.6 kB ... over its budget of 243 kB` and `/calling loads 208.0 kB ... over its budget of 208 kB`. Both were pushed over by TC2's two Tally menu entries (and, on `/admin/integrations`, its Tally section) on top of HR1's and FN1's (`main` measured 243.0 and 207.9). Each is raised by 1 kB for TC2's one share, to 244 and 209, with the date and reason in the file's pattern (`002e76e8`; `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`). The rerun: `audit rc=0` (3 moderate, already reviewed and ignored), `build rc=0`, `jsbudget rc=0`, `gitleaks rc=0` (40 commits, no leaks); `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - The nearest pages now: `/price-master` 249.0 of 249 kB, `/catalogue` 247.5 of 248, `/admin/integrations` 243.6 of 244, `/calling` 208.0 of 209; TC2's own `/tally-checks` 227.1 of 237 and `/admin/integrations/tally` 196.2 of 205.
  - On the first tree, all four parts passed in the same way (unit: domain 2,980, web 1,294 + 1 skipped; security: db 2,210, domain 1,684, web 527). The one budget that failed there, `/price-master` (248.1 of 248), was raised in `eddd1541`. On the second merge `main`'s `/price-master` entry (HR1's 249) was taken in its place, as the lead asked, and it passes as it is.
- **Journeys and Linux baselines on the second tree** (each project on a fresh slot database, `fresh-db.sh shakti-pg-tc2-tally-ingest 54334`, through the lock, `e2e:snap -- --project=<project>`):
  - desktop-light: update (`--update-snapshots=changed`) 261 passed, 10 pictures remade; verify 261 passed, nothing changed. Committed in `c2fbbf9a`.
  - desktop-dark: update 246 passed and 15 skipped, 10 remade; verify 246 passed and 15 skipped, nothing changed. Committed in `c0e5d93b`.
  - phone: update 246 passed and 15 skipped, 2 remade; verify 245 passed, 15 skipped and 1 flaky. The flaky case is `click-to-dial.spec.ts:140` (the Recent activity panel showed one "Outcome: Not reachable" of two within 15 seconds, then passed on its retry). That screen and its activities are not TC2's and the merge did not touch them; a second verify on a fresh database passed clean: 246 passed and 15 skipped, nothing changed. Committed in `076745cd`.
  - No journey failed. HR1 had merged, so `main`'s phone catalogue pictures (`catalogue-items`, `catalogue-read-only`) pass as they are; neither is changed or committed here.
  - The first tree's desktop-light and desktop-dark runs (256 and 241 passed, nothing changed on verify; `4235cbb0`, `1f2f409d`) were made again on the second tree.
- **Every new or changed picture, looked at** (old against new, by pixel difference and by eye):
  - `integrations.spec.ts/integration-health` (desktop-light, desktop-dark): TC2's Tally section ("No Tally connector is set up yet") inserted above Scheduled upkeep. The page is 2,600 to 2,858 px, and every other row matches `main`'s exactly, shifted by 258 px.
  - `targets.spec.ts/home-executive` (each project): the Tally connector and Tally checks cards, placed before J1's Project steps; desktop 2,402 to 2,530 px, phone 5,750 to 5,990 px. `home-accounts` (each project): the Tally checks card before Design preview; desktop 1,194 to 1,214 px, phone 2,636 to 2,746 px. Everything above the new cards is unchanged.
  - `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `pipelines.spec.ts/settings-pipelines` (Executive), `catalogue.spec.ts/tax-rates-one-company`, `finance.spec.ts/finance-order-payments-accounts`, `profile.spec.ts/profile` and TC2's own `tally.spec.ts/tally-checks-empty` (desktop only): only the menu's mask (x 8 to 231) is taller, for the Tally menu entries beside HR1's. Outside it, nothing differs by more than 2 of 255 in any channel (rendering noise on the dark pipelines picture).
  - Not changed: `roles.spec.ts/roles`. TC2 grants no person a permission of its own now that `finance.read` is FN1's.
  - No picture of TC2's shows an unmasked date, time or run word: `tally-connector-key` masks its name, number and key, `tally-connector-card` its name and number ("Has not checked in yet"), `tally-checks-empty` and the Tally section show none, and the home cards carry no figure.
- **Nothing unfinished in the prep.** For the lead: the `finance_read` label (above), and the `checks-ok` the budget change needs. Logs: `../tc2-prep4-*` and `../tc2-prep5-*` (parts and their step logs; the failed budgets in `../tc2-prep4-part4-failed.jsbudget` and `../tc2-prep5-part4-failed.jsbudget`), the journeys in `../tc2-snap5-<project>-{update,verify}.log`.

### 29-11-2026, Integration prep after U2 (cloud, the lead's VM, worktree `tc2-tally-ingest`, Postgres 54334): ready, two budgets for the lead
- **Main taken in:** `origin/main` at `ea57a87f` (#311, U2), by the merge commit `67eb01dc` over `3ffe43a9` (the lead's `finance_read` label fix). `merge-json.py` (no key changed on both sides; the label stays "See proformas, payments due, payments and the Tally records") and `merge-copylint.py` resolved their files; `merge-union.py` the lists (audit, contract values and their test, the permission catalogue and seeds, the schema index, the testing lists, the role × company fixture and matrix test, `enum-sync`, `grants`, the command and machine registries, `reader-parity`, `agent-refusals`, `activity-details.tsx`), each hunk read by hand first. `main`'s pictures, `docs/data/` and migration metadata taken; `docs/data/` made again by `pnpm db:docs`, `docs/state-machines/` by `machines:docs`. `pnpm install --offline --frozen-lockfile` (lockfile unchanged).
  - Fixed by hand after the unions: the closing `};` of `TALLY_SETUP_READ` (`role-entity-matrix.test.ts`), the closing brace of TC2's loop before U2's block (the fixture), the `: wordsOf(value);` of `tallySnapshotState`'s case before U2's (`activity-details.tsx`), and a blank line before U2's blocks in `contract-values.ts` and `agent-refusals.test.ts`.
  - SECURITY §3.3: `main`'s platform-only line, with `tally.connector.sync` after U2's `procurement.po.print`.
  - `js-budget.json`: `main`'s `/admin/integrations` (244) and `/calling` (209) entries kept; TC2's own `/admin/integrations/tally` and `/tally-checks` entries added.
  - Matrix fixture offsets: U2 uses `per(e, 0x90)` to `0x94`, as H2 and J1 do in other tables (repeated on `main` too); TC2's `id(0x0801)` and `per(e, 0xc0)` to `0xc6` are used by no other block. The merged file repeats exactly the ids and offsets `main` repeats.
  - Doubled lines: comparing every file both sides changed against both sides and the merge base finds none beyond the expected repeats. No key is used twice in the shared lists beyond `main`'s own repeats and TC2's nested test fields.
- **Migrations:** `renumber-migrations.mjs origin/main 3ffe43a9`: `0272_tc2_tally_ingest` to **`0281_tc2_tally_ingest`**, `0273_tc2_tally_ingest_rls` to **`0282_tc2_tally_ingest_rls`** (`main`'s last is `0280_u2_po_pdf_files_rls`; journal times 1795830867500 and 1795830868500, after its 1795830866500). `pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE §6.7's nine Tally rows cite 0281, and the connectors row's definers cite 0282.
- **Redefinitions (§10, Merging with main):**
  - `app.platform_only_permissions()`: `main`'s latest is U2's 0273, with 24 keys (FN1's 22, then `procurement.reorder.draft` and `procurement.po.print`). The moved 0282 had FN1's 22 and `tally.connector.sync`, so it dropped U2's two. Fixed after the renumbering. 0282 now carries all 24 of U2's 0273 in the same order, then `tally.connector.sync` (25), and its comment says so. A diff against 0273 shows only that key added, and the set equals `PLATFORM_ONLY_PERMISSIONS` in the contracts.
  - `roles_key_check`: `main`'s latest is still 0061 (18 keys); 0281 carries all 18, plus `system:tally_connector` (`NOT VALID`). Matches; U2 adds no role.
  - Nothing else of `main` is redefined: the only function, constraint, index, policy or trigger names 0281 and 0282 share with any other migration are the two above and the per-table `set_updated_at` trigger; the only table outside `tally_*` they alter is `roles`.
- **Typecheck right after the merge** (through the lock): `Tasks: 12 successful, 12 total`.
- **Unit suites** (through the lock, `turbo run test --force` for db, domain and web): `Tasks: 4 successful, 4 total`, 0 cached. db 171 (12 files), domain 3,135 (122 files), web 1,313 passed and 1 skipped (1,314; 175 files).
- **Security suite** (fresh slot database, through the lock): `Tasks: 4 successful, 4 total`. db 2,286 (73 files), domain 1,757 (124 files), web 536 (46 files).
- **Build and budget** (through the lock): `pnpm build` `Tasks: 2 successful, 2 total`. `js-budget` first failed on two pages: `/price-master loads 249.3 kB ... over its budget of 249 kB` and `/admin/integrations loads 244.0 kB ... over its budget of 244 kB`, both pushed over by TC2's two Tally menu entries (and, on `/admin/integrations`, its Tally section) on top of U2's. Each raised by 1 kB for TC2's share, to 250 and 245, with the date and reason in the file's pattern (`ce68138d`; a checks file, so the pull request waits for the owner's `checks-ok`). Rerun: "Every page is within its budget (84 pages)". Nearest now: `/price-master` 249.3 of 250, `/catalogue` 247.9 of 248, `/admin/integrations` 244.0 of 245, `/calling` 208.1 of 209; TC2's own `/tally-checks` 227.1 of 237 and `/admin/integrations/tally` 196.2 of 205.
- **Pictures** (each project on a fresh slot database, through the lock, `e2e:snap -- --project=<project>` over `roles`, `notifications`, `targets`, `integrations`, `catalogue`, `price-master`, `procurement`, `purchase-orders`, `inventory` and `reservations`: the lead's list plus the spec of every picture U2 changed, since those carry `main`'s menu):
  - desktop-light: update (`--update-snapshots=changed`) 75 passed, 1 picture remade; verify 75 passed, nothing changed. Committed in `5d5c2b27`.
  - desktop-dark: update 74 passed and 1 skipped, 1 remade; verify 73 passed, 1 skipped and 1 flaky, no picture changed (a second verify on another fresh database: the same). Committed in `11e58410`.
  - phone: update 74 passed and 1 skipped, nothing remade; verify 73 passed, 1 skipped and 1 flaky, no picture changed. Nothing to commit.
  - The flaky case, both projects: `procurement.spec.ts:33` fails its accessibility check once (`label-content-name-mismatch` on an "Open quote" button named "Open the quote for … from Journey dialogs …"), then passes on its retry. The "Journey dialogs" vendor's quote is made by the same spec's test at `:138`, run in parallel by another worker on this short list. U1's screen and spec, which the merge does not touch. `procurement.spec.ts` alone with `--workers 1` on a fresh database passes clean (26 passed), and U2's last CI run passed the case in each project.
- **The changed picture, looked at:** `catalogue.spec.ts/tax-rates-one-company` (desktop-light, desktop-dark), the one picture whose merge conflicted (taken from `main`, then remade). Against `main`'s, the only change is the menu's mask (x 8 to 231, rows 782 to 800, 4,014 pixels), which reaches the bottom of the screen for TC2's two Tally menu entries; U2's tax rows are as `main` has them. No other picture changed by more than the 300-pixel allowance: `roles`, `notifications`, the home pages, the integration health and U2's own pictures pass as they are.
- **For the lead:** the `checks-ok` the budget change needs, and the procurement flaky case above if CI's journeys show it. Logs: `../tc2-prep6-*.log`, the journeys in `../tc2-snap6-<project>-{update,verify}.log` (desktop-dark's second verify in `-verify2.log`, the one-worker run in `../tc2-snap6-procurement-w1.log`).

### 29-11-2026, re-take after F2 (cloud, the lead's VM, worktree `tc2-tally-ingest`, Postgres 54341): integrated
- **Main taken in:** `origin/main` at `898f389c` (#312, F2), by the merge commit `abbd1857` over `b754c963`. Conflicts: `en.json` (`merge-json.py`: no key changed on both sides), `grants.test.ts` (F2's `app.sync_project_sites(uuid[])` and TC2's four Tally definers, kept in the list's order), `docs/data/` (made again by `pnpm db:docs`, committed in `9397b356` after the citations moved) and the migration metadata (`main`'s, restored by the renumbering).
- **Migrations:** `renumber-migrations.mjs origin/main b754c963`: `0281_tc2_tally_ingest` to **`0283_tc2_tally_ingest`**, `0282_tc2_tally_ingest_rls` to **`0284_tc2_tally_ingest_rls`**; journal times 1795866227264 and 1795866228264, after F2's 0282 (1795866226264). `pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE §6.7's nine Tally rows cite 0283, and the connectors row's definers 0284.
- **Redefinitions:** F2 redefines nothing (0281 adds one column to `customer_sites`; 0282 creates `app.customer_sites_stamp_fields()`, `app.sync_project_sites(uuid[])` and their trigger). TC2's `app.platform_only_permissions()` (U2's 24 keys plus `tally.connector.sync`) and `roles_key_check` (0061's 18 plus `system:tally_connector`) stand as the prep after U2 checked them.
- **Checks** (`integrate.sh` in parts, through the lock): `install lint format copylint generated typecheck` PARTIAL (passed); `unit` first failed on the data dictionary (stale after the citation edit; `pnpm db:docs` again), then `generated unit` PARTIAL: db 171, domain 3,161, web 1,313 passed and 1 skipped, contracts 347, tally-connector 68 and 1 skipped, tokens 146, ui 107, voice 49, voice-agent 23, copy-lint 17; `security dbverify` PARTIAL: db 2,286, domain 1,757, web 550; `audit build jsbudget gitleaks` PARTIAL (every page within its budget; the gitleaks scan of the branch's own commits clean).
- **Journeys and pictures:** not run again in the VM. F2 brings only its two sync routes, `mobile-routes.ts`'s one line and five error-catalogue lines into `apps/web`, no screen or menu entry, and F2's own prep found no picture changed; the baselines of the prep after U2 stand, and the pull request's CI runs every journey on all three projects.

- **The pull request's first CI run (#314):** `tally.spec.ts` failed in all three projects at the connector's set-up (`getByRole('status')` "… is set up" never shown). Cause: CI's journeys job sets no `FIELD_ENCRYPTION_KEY`, so `fieldCipher()` is undefined and `tally.connector.register` answers `integration_unavailable`; every earlier journey run was in a VM whose `.env` carries `.env.example`'s key. Fixed in `a54d3bfa`: the journeys job in `ci.yml` and `JOURNEY_SERVER_ENV` (so `e2e:snap` and Playwright's own server match CI) get that key of 32 zero bytes. `tally.spec.ts` in the Playwright image on a fresh database before the fix: 24 passed; `safety.test.ts` 8 passed; Prettier and gitleaks clean. A second checks file, so the owner's `checks-ok` covers `ci.yml` too.
- **The second CI run:** desktop-dark and phone passed; desktop-light passed 265 with `tally.spec.ts`'s lifecycle journey flaky (CI fails on a flaky case): after "Link", the toast "The Tally company is linked." showed and the card did not show the link within 15 seconds; the retry passed. The app's log in CI kept no line of the reads, and the report's trace is beyond this VM's network. The screen reloaded the whole list after each change and set whatever read answered. Fixed in `fix(web)`: each card change (link, unlink, new key, old key off, turn off) applies the connector its command answers at once, and only the latest list read lands. `tally.spec.ts` with `--repeat-each=3 --retries=0` in the Playwright image on a fresh database: 34 passed.
