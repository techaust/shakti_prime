# Spike: Tally, the BOS side

**Status (04-10-2026):** ready to run; waits for the Tally discovery visit and a Tally instance (client-actions 20). Owner: the developer. The BOS-side rules and request signing are built and tested with fixtures; nothing has read a real Tally company yet.
**Roadmap:** §2 week 6 · **Blueprint:** §8.8, §10 · **API:** §2 (connector signing), §3.5 · **Rule:** the BOS never writes to Tally

## 1. What is built
| Piece | Where |
|---|---|
| Batch rule: a company's AlterID cursor only moves forward; the newest version of each GUID in a batch wins; GUIDs at or below the cursor are resends and skipped; a batch whose maximum is below the cursor is refused (a restored company or copied data folder) | `packages/domain/src/tally/sync-rules.ts` (`checkBatch`) |
| Snapshot rule: stored, live vouchers older than the snapshot and absent from it become tombstones; GUIDs the BOS never received are listed for Accounts (the connector cannot send a row at or below the cursor again); a tombstoned voucher that reappears goes to review; a snapshot that would remove more than 10 % of a company (and more than 20 vouchers) is refused for a person to confirm | `diffSnapshot` in the same file |
| Heartbeat rule: every 5 minutes; `late` after two missed beats; `silent` at 30 minutes, which raises one alert per silence | `connectorHealth`, `shouldAlertSilence` |
| Request signing built with the published connector contract (`connectorSigningString()`, `isConnectorTimestampFresh()`, `ConnectorHeaders`): `X-Connector-Id` (a UUID), `X-Timestamp` (Unix seconds, ten digits), `X-Signature` (lowercase hex HMAC-SHA256) over `METHOD\nPATH?QUERY\nTIMESTAMP\nhex(SHA-256(body))`; 5-minute skew either way; two keys per connector during a rotation; constant-time compare | `apps/web/src/integrations/tally/signature.ts` |
| Heartbeat, batch and snapshot read as untrusted input through the published connector contract (`packages/contracts/src/api/connector.ts`): at most 500 vouchers, a batch from the server's cursor (`fromAlterId`) to `maxAlterId` with every row inside that range and each GUID once, amounts as two-decimal strings (`SignedMoneySchema` for ledger sides); purchase and debit-note vouchers are the restricted ones for `tally_purchase_vouchers` | `apps/web/src/integrations/tally/payloads.ts` |
| The reader of Tally's XML server (exports by AlterID window, party ledgers, the company's state, the GUID snapshot), the one in the repository | `apps/tally-connector/src/tally/xml.ts` |
| Fixture tests (signing and skew, tampering, rotation, payload problems, XML export, the fixture through the cursor and snapshot rules) | `apps/web/src/integrations/tally/tally.test.ts`, `packages/domain/src/tally/sync-rules.test.ts` |
| Spike script (Phase 0) | Retired with TC1: the connector's reader, its fixture Tally built from the recorded export (`apps/tally-connector/test/fixture-tally.ts`, `test/fixtures/vouchers-export.xml`) and its tests supersede it, and the discovery visit runs the connector itself |

Not built, by design: the `/api/v1/connector/tally/*` routes and every table they would write (`tally_vouchers`, `tally_purchase_vouchers`, tombstones, heartbeats, connectors and their keys) belong to Phase 5; no migration is added. The Windows connector (`apps/tally-connector`) is Phase 5.

## 2. What the user supplies
1. The **Tally discovery visit** (ROADMAP §10): the Tally Prime version, the companies and which entity each belongs to, whether "Buyer Order No." is filled on sales vouchers, and how cancellations and deletions are done in practice.
2. A **copy of one company** (restored backup) on a Windows machine with Tally Prime running and its XML server enabled on port 9000 (F1 › Settings › Connectivity › "TallyPrime acts as Server"). Never the live books.
3. Access to run the connector on that machine: `TALLY_URL` (for example `http://localhost:9000`), and for its setup the exact company name with its entity code (`SS`, `SMP`, `ASH` or `RCREF`) and a connector id and key issued by the BOS's preview environment.

## 3. Steps
1. Run the connector (`apps/tally-connector/README.md`; `TALLY_CONNECTOR_DEV=1` with a plain settings file on the copy's machine) against the BOS's preview environment once TC2's routes are there: it reads every voucher from AlterID 0 in pages, sends signed batches and the day's snapshot. Expect zero tombstones and zero missing on a full read.
2. In the Tally copy: alter one voucher, delete one, cancel one. Let the connector read again: the altered voucher comes back with a higher AlterID; the deleted one appears only as a tombstone at the next snapshot; record how Tally reports the cancelled one (`ISCANCELLED` with its ledger lines, without them, which reaches the BOS in the batch's `refused` list, or removal).
3. Record read time and size for the full company and for an incremental read, and how long a page of 200 AlterIDs and one of 10,000 keep Tally busy (to set `pageSizeMax` and `tallyPauseMs` in `apps/tally-connector/src/settings.ts`), and confirm the field names (`BASICBUYERORDERNO`, `PARTYGSTIN`, `ALLLEDGERENTRIES.LIST` and `ALLINVENTORYENTRIES.LIST` in particular) against the real export (and `ALTVCHID`, `ALTMSTID`, `BOOKSFROM` and `$$SysInfo:Version` on the company); adjust `apps/tally-connector/src/tally/xml.ts` if they differ.
4. Save the reports under `docs/04-architecture-appendix/tally/` with the date and record the results below.

## 4. Pass criteria
- Incremental read by AlterID returns exactly the vouchers changed since the cursor.
- The daily snapshot detects a deleted voucher as a tombstone and never tombstones a voucher created after the snapshot.
- A signed batch verifies; a changed body, path or a timestamp more than 5 minutes off does not.
- The full-company read and snapshot finish within the connector's nightly window (record the times; the connector throttles reads sequentially).
- A heartbeat silence of 30 minutes raises exactly one alert (covered by tests; the live check comes with the connector).

## 5. Results
Not run yet.

## 6. The 3-day outage (TC4)
**Status (29-11-2026):** rehearsed on a developer's machine against the Tally fixture server and the local BOS; passed. The run on the office PC with real Tally is a final-phase gate item ([phase 5 §11](../03-roadmap-appendix/phase5.md#11-final-phase-verification)).

**How it runs** (locally, never in CI; `apps/tally-connector/scripts/outage.ts`):
1. Build the web app and start it as a local production run (`BOS_ENVIRONMENT=local`, the root `.env` loaded, `next start -p <port>`).
2. `pnpm --filter @shakti/domain exec tsx tests/spike/tally-outage-bos.ts setup <setup.json> http://localhost:<port>`: a connector registered as a made-up Executive, its key sealed with the local field key, a Tally company of this run mapped to company 1.
3. `TALLY_OUTAGE_SETUP=<setup.json> TALLY_OUTAGE_OUT=<result.json> pnpm exec tsx apps/tally-connector/scripts/outage.ts`: the connector's own sync, reader, client and outbox against the fixture Tally and the BOS behind a proxy that can be cut off. A first sync of 500 vouchers and 20 dealer ledgers; then three simulated days with the BOS unreachable, Tally taking 13 vouchers an hour (300 a day) and one edit an hour, a cycle and a heartbeat each hour; then the BOS back and the connector left to catch up with its own settings (one request to Tally at a time, a second between them), the BOS's retries shortened to 50 ms so the 72 cycles of the outage run quickly.
4. `pnpm --filter @shakti/domain exec tsx tests/spike/tally-outage-bos.ts check <result.json> <setup.json>`: the BOS's stored vouchers and cursor against Tally's, then the connector is turned off.
Without `TALLY_OUTAGE_SETUP`, step 3 runs against the connector tests' stub BOS, two companies at once.

**What it checks:** in order (each accepted batch starts at the cursor the last one left, from zero to Tally's last AlterID); nothing twice (no batch applied twice, a resend answered from its key, no voucher version sent twice, none counted unchanged by the BOS); nothing lost (the cursor `GET /connector/tally/cursor` answers is Tally's last AlterID, every voucher Tally holds reached the BOS at its latest version, and the BOS stores each once at that version and no other).

**Results (29-11-2026, seat VM, Linux):**

| Run | Vouchers | Last AlterID | Batches (after the outage) | New, changed, unchanged | Catch-up | Snapshots | Result |
|---|---|---|---|---|---|---|---|
| Local BOS, one company | 1,436 | 1,528 | 9 (6) | 1,436, 39, 0 | 1 cycle, 16.2 s | 2 | stored 1,436, each once at its latest version; cursor 1,528 |
| Stub BOS, two companies | 1,436 each | 1,528 each | 9 (6) each | 1,436, 40 and 36, 0 | 1 cycle, 33.2 s | 4 | passed |

Nothing waited in the outbox after the outage: with the BOS unreachable the connector reads nothing, since every read starts from the cursor the BOS answers, so the catch-up is a fresh read from the cursor, which carries each voucher once at its latest version. The catch-up time is mostly the one-second pause between requests to Tally (`tallyPauseMs`); the BOS took each batch of up to 500 vouchers well inside it.

