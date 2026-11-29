# The Tally connector

A Windows service beside Tally Prime that reads each mapped Tally company by AlterID and pushes signed batches to the BOS ([ADR 0013](../../docs/adr/0013-read-only-tally-connector.md), [the Phase 5 design §6.2](../../docs/03-roadmap-appendix/phase5.md#62-tc1-the-tally-connector)). It never changes Tally: every request is an export.

## How it works

| Part           | File                  | What it does                                                                                                                                                                                                                                                                      |
| -------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reader         | `src/tally/reader.ts` | Tally's XML server on `TALLY_URL` (default `http://localhost:9000`): one request at a time, windows of 200 to 10,000 AlterIDs sized to how dense the last page was, every voucher from the books' first day, a pause between requests, timeouts and retries with a doubling wait. |
| Tally's XML    | `src/tally/xml.ts`    | The export requests and the readings of their answers: the one reader of Tally's XML in the repository.                                                                                                                                                                           |
| Outbox         | `src/outbox.ts`       | SQLite through Node's `node:sqlite`: each page is written before it is sent, marked sent on the BOS's answer, kept 7 days; a row the BOS keeps refusing is set aside after 10 tries and counted in the heartbeat.                                                                 |
| Client         | `src/client.ts`       | `cursor`, `batches`, `snapshot` and `heartbeat`, signed with the connector's key; each batch carries the `Idempotency-Key` stored with it, so a resend after a lost answer is applied once; answers are read through `ConnectorAnswers`, so a field a later BOS adds is ignored.  |
| Sync           | `src/sync.ts`         | A cycle: the outbox first, then each company from the BOS's cursor to Tally's last AlterID, then the daily GUID snapshot with the dealers' closing balances.                                                                                                                      |
| Scheduler      | `src/scheduler.ts`    | A heartbeat every 5 minutes on its own timer; a cycle every 2 minutes while the BOS answers; the snapshot after 02:00 India time.                                                                                                                                                 |
| Settings       | `src/config.ts`       | The BOS address, the connector's id and key, and the company mapping, in a file sealed with Windows DPAPI to the service's account (`src/dpapi.ts`). A plain file is read only off Windows with `TALLY_CONNECTOR_DEV=1`.                                                          |
| Log            | `src/log.ts`          | One JSON line per event, a file per India day, kept 30 days; ids and counts only, never a party name, an amount or the key.                                                                                                                                                       |
| Named settings | `src/settings.ts`     | Window sizes, the pause, timeouts, retries, the outbox's attempts, intervals and the snapshot hour.                                                                                                                                                                               |
| Service | `src/service.ts` | The sync on its scheduler and, when run as the packaged executable, the daily self-update; a trial run of a new version ends once the BOS answered its heartbeat. |
| Self-update | `src/updater.ts`, `src/download.ts` | Once a day, the latest release from the BOS, installed only when it is newer, its address is the repository's GitHub release, its signature verifies with a release key the connector holds and the download (at most 200 MB in 15 minutes) has the SHA-256 signed. The new version runs a trial while this one waits; only if it reaches the BOS within 10 minutes are the files swapped, with the last good version kept, and the service restarted by WinSW. A new version that starts three times without reaching the BOS puts the last good one back. A failure is reported with each heartbeat until a later release installs. |
| Release key | `src/release-key.ts`, `src/release-signing.ts` | The Ed25519 public keys a release must be signed with, and what the signature covers: the version and the file's SHA-256. |

The folder holding the settings, the outbox and the logs is `TALLY_CONNECTOR_HOME`, by default `%ProgramData%\ShaktiTallyConnector`.

## Tests

`pnpm --filter @shakti/tally-connector test` runs them against a Tally fixture server (`test/fixture-tally.ts`) and a stub BOS (`test/stub-bos.ts`): paging by AlterID and adaptive windows, the period, refused rows, throttling, a connector process killed mid-batch and restarted, a resend after a lost answer, refusals and unreadable answers, signing against the BOS's vectors, and a 3-day outage caught up in order. The Windows CI job (`.github/workflows/tally-connector.yml`) runs them on Windows too, with the real DPAPI.

## Building the executable

`node apps/tally-connector/packaging/build-sea.ts` bundles the connector, makes a Node single executable (`packaging/sea-config.json`, `postject` 1.0.0-alpha.6) and checks it answers its version. The Windows CI job builds it with WinSW 2.12.0 (its SHA-256 checked) and `packaging/winsw/shakti-tally-connector-service.xml` into one folder.

## Releases

A release is built and signed by `.github/workflows/tally-connector-release.yml` on a tag `tally-connector-v<version>`, and offered to the office PC by an Executive in the BOS. The connector trusts only the signature, never the BOS.

Once, before the first release, the owner makes the signing key on their own computer and keeps its private half only as a GitHub secret:

1. `openssl genpkey -algorithm ed25519 -out tally-release.pem` makes the key, and `openssl pkey -in tally-release.pem -pubout` prints its public half.
2. In GitHub, Settings, Secrets and variables, Actions, a new repository secret `TALLY_CONNECTOR_SIGNING_KEY` holds the whole of `tally-release.pem`. The file is then deleted, or kept offline.
3. The public half goes into `RELEASE_PUBLIC_KEYS` in `src/release-key.ts` in a pull request. Until it is merged, the workflow refuses to sign and the connector installs nothing.

Each release:

1. A pull request raises `CONNECTOR_VERSION` in `src/settings.ts`.
2. Once it is merged, the tag `tally-connector-v<that version>` is pushed on `main`'s commit. The workflow tests and builds the executable, checks it answers the tag's version, signs it, and attaches it with its SHA-256 and its signature to the tag's GitHub release; the release's notes list the four values to publish.
3. In the BOS, Admin, Integrations, Tally, an Executive publishes the new version with those four values. Each connector installs it within a day.

To go back to an earlier version by hand, stop the service, rename `shakti-tally-connector.previous.exe` to `shakti-tally-connector.exe` in `%ProgramData%\ShaktiTallyConnector\bin`, and start it.

## Installing on the office PC (final phase)

1. Make a local Windows account for the service that is not an administrator, for example `ShaktiTally`.
2. Copy the package folder to `C:\Program Files\ShaktiTallyConnector`, then move `shakti-tally-connector.exe` from it to `%ProgramData%\ShaktiTallyConnector\bin`, where the service runs it and replaces it with each signed release.
3. In Tally Prime, turn on the XML server on port 9000 (F1, Settings, Connectivity, "TallyPrime acts as Server") and open each company.
4. In the BOS, register the connector in Admin, Integrations, Tally, and keep its id and one-time key at hand.
5. Run the setup under the service's account, so the sealed settings open for the service: `runas /user:.\ShaktiTally "%ProgramData%\ShaktiTallyConnector\bin\shakti-tally-connector.exe setup"`. It asks for the BOS address, the id, the key (nothing shows as it is typed) and each Tally company with its BOS company, then checks that the BOS answers.
6. From an administrator's window: `shakti-tally-connector-service.exe install /p` (give the service's account), then `shakti-tally-connector-service.exe start`.
7. Give only the service's account and Administrators access to `%ProgramData%\ShaktiTallyConnector`: it holds the outbox, whose pages carry voucher details until they are removed, and the executable, which the service replaces only with a release signed by the release key.
