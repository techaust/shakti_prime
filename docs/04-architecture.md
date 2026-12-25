# Architecture — Shakti Prime BOS

Blueprint reference: §3–§6, §9.3, §10, §12. This document describes how the system is built and how a request, an event and an integration move through it. `docs/01-blueprint.md` governs on any conflict. What is built so far, and when, is in [10-status.md](10-status.md).

**Nothing is deployed yet** ([DECISIONS](11-decisions.md), 19-12-2026: stack A): the hosting this document names is that of [the new deployment](03-roadmap-appendix/new-deployment.md), and no account of it is opened before the owner's go-ahead, the trial (ND5) first.

## Contents
1. [Quality attributes](#1-quality-attributes)
2. [System landscape](#2-system-landscape)
3. [Monorepo and dependency rules](#3-monorepo-and-dependency-rules)
4. [Request lifecycle (web)](#4-request-lifecycle-web)
5. [Domain command layer](#5-domain-command-layer)
6. [Events and workers](#6-events-and-workers)
7. [Integration patterns](#7-integration-patterns)
8. [Realtime](#8-realtime)
9. [Files, masking and print](#9-files-masking-and-print)
10. [Field app sync](#10-field-app-sync)
11. [AI runtime](#11-ai-runtime)
12. [Cross-cutting](#12-cross-cutting)
13. [Architecture decision records](#13-architecture-decision-records)

## 1. Quality attributes
| Attribute | Target | Mechanism |
|---|---|---|
| Correctness of money, stock and state | Zero drift | Deterministic domain layer, state machines, append-only ledgers, tax engine |
| Entity isolation | No cross-entity read or write; a shared customer is seen only through a relationship in an entity the caller holds | RLS with fail-closed policies, one request-context helper, `account_entities` as the customer scope root (ADR 0008) |
| Cost confidentiality | Cost fields never leave the DB for unauthorised roles | Restricted tables, cost-permission RLS, whitelisted DTOs |
| Latency | p95 interaction < 300 ms; ingestion → assignment < 10 s | Amplify Hosting in Mumbai + Supabase Mumbai, keyset pagination, materialised dashboards |
| Availability | 99.5% in business hours; RPO about 7 h (no point-in-time recovery, the owner's decisions of 15-10-2026 and 11-12-2026); RTO ≤ 4 h | Managed services, a `pg_dump` of production every 6 hours, made in AWS CodeBuild, to an S3 bucket in Mumbai kept about 24 hours, and Supabase Pro's daily backups kept 7 days (DATABASE §10), runbooks |
| Operability for one developer | Minimal vendor set, one language | TypeScript monorepo, managed services, strong CI |
| AI safety | No unsafe customer message; no cost leak to agents | Narrow tools, autonomy levels, agent principals; the Triage agent's output filter (`filterTriageAnswer()`, `packages/domain/src/ai/triage/filter.ts`); filters on outbound customer messages come with them in Phase 2 |

## 2. System landscape
```mermaid
flowchart LR
  subgraph Clients
    B[Browsers, all roles]
    F[Android field app, Expo]
    T[Tally connector on the client PC]
  end
  subgraph Amplify["Amplify Hosting, ap-south-1: apps/web"]
    P["(public) site"]
    A["(bos) app: server actions"]
    R["/api/v1: mobile, ingest, webhooks, workers"]
    D[Domain command layer: packages/domain]
  end
  DB[("Supabase Postgres, Mumbai: RLS, pg_trgm, pg_cron, partitions")]
  Q[Upstash QStash]
  K[(Upstash Redis)]
  S[("S3 ap-south-1, SSE-KMS")]
  X[SES, Claude, Voyage; later speech vendor, Meta, Exotel]
  B --> P & A
  F -.->|"HTTPS, offline sync (Phase 4)"| R
  T -.->|"signed, outbound only (Phase 5)"| R
  A --> D
  R --> D
  D -->|withRequestContext| DB
  DB -->|outbox_events| Q
  Q -->|signed calls| R
  A & R -->|"KeyValue port: lockouts, cached grants, event ids"| K
  B -->|pre-signed PUT and GET| S
  R --> X
```
Dotted edges are planned. The domain defines the `KeyValue` port (`packages/domain/src/ports/key-value.ts`) and `apps/web` passes the Upstash implementation (`apps/web/src/auth/upstash-key-value.ts`); no command reads Redis.
- **Voice (Phase 2):** browser or app ⇄ WebRTC ⇄ LiveKit Cloud (India) ⇄ the voice worker apps/voice-agent (LiveKit Cloud Agents) ⇄ `/api/v1` as the speaking user.
- **Realtime:** Supabase Realtime private channels with a BOS-signed token (§8); the token route is built, the channels are planned.
- **Files:** S3 through 15-minute pre-signed URLs, with the malware scan and OCR masking as workers (§9).

### Runtime components and hosting
| Component | Runtime | Host |
|---|---|---|
| `apps/web` | Next.js server actions, route handlers, QStash-triggered workers | AWS Amplify Hosting in `ap-south-1`, beside the database |
| `apps/field` (Phase 4) | Expo Android app | Google Play (EAS Build/Update) |
| `apps/voice-agent` (Phase 2) | LiveKit Agents worker (Node) | LiveKit Cloud Agents hosting, India region |
| `apps/tally-connector` (Phase 5) | Node Windows service, a single executable run by WinSW | Client PC beside Tally |
| Database | Postgres 17 with RLS, pg_trgm, pg_cron, partitions (pgvector with the Knowledge Vault) | Supabase (ADR 0002) |
| Queue | QStash; Upstash Workflow joins when a flow needs it ([ADR 0005](adr/0005-transactional-outbox-qstash-workflow.md)) | Upstash |
| Cache, locks, counters | Redis | Upstash |
| Object storage | S3 with KMS, lifecycle rules, backup bucket | AWS (ADR 0019) |

Each environment has its own project or database at each provider; the projects, plans and regions are in [accounts](runbooks/accounts.md), the only place they are listed.

## 3. Monorepo and dependency rules
```mermaid
flowchart LR
  web[apps/web] --> domain[packages/domain]
  web --> ui[packages/ui]
  web --> tokens[packages/tokens]
  web --> contracts[packages/contracts]
  web -->|"no withRequestContext or schema; fenced entry points"| db[packages/db]
  domain --> contracts
  domain -->|"schema, types, withRequestContext(); never the raw client"| db
  db --> contracts
  ui -.->|token names in its classes| tokens
  field["apps/field (Phase 4)"] -.-> contracts
  voice["apps/voice-agent (Phase 2)"] -.-> contracts
  tally["apps/tally-connector (Phase 5)"] -.-> contracts
```
- `packages/domain` takes the schema, its types and `withRequestContext()` from `packages/db` (`packages/domain/src/command/execute.ts`), never the raw client, which only `packages/db` may import (lint).
- `apps/web` names neither `withRequestContext` nor `schema`, and opens the restricted entry points of `packages/db` (`@shakti/db/auth`, `/grants`, `/outbox`, `/bootstrap`) only from the folders [AGENTS §3](../AGENTS.md#3-repository-layout-and-import-fences) names (lint); it changes data only through `executeCommand()` and reads through `executeQuery()`.
- `packages/domain` has no framework imports. It is testable with Vitest against a real Postgres.
- `packages/contracts` is the only shared surface between apps; it holds Zod schemas, DTO types, error codes and event names.
- `packages/db` owns schema, migrations, RLS SQL, seeds and the `withRequestContext()` helper.
- Turborepo tasks in `turbo.json`: `build`, `typecheck`, `test`, `test:security`, `test:e2e` (the Playwright journeys in `apps/web/e2e`, after the web build) and `db:generate`, the last three uncached. The db, tokens and contracts workspaces add the documents and icon their tests read to the inputs of `test`, and `web` adds `eslint.config.mjs`, which its fence test reads.
- `lint`, `format:check` and `copy-lint` run at the root; the root `db:*` scripts call the db workspace directly. The test layers, suite layout and CI jobs are in [09-testing.md](09-testing.md).

## 4. Request lifecycle (web)
```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant P as proxy.ts
  participant SA as Server action
  participant EC as executeCommand()
  participant DB as Postgres (RLS)
  participant O as Outbox publisher
  B->>P: request
  P->>P: nonce and CSP, and sign-in for a (bos) page with no session cookie
  P->>SA: request
  SA->>SA: currentPrincipal(), parseInput() with the contract
  SA->>EC: command, input, commandOptions(meta, key)
  EC->>DB: begin, set_config of app.user_id, app.entity_ids and the rest, transaction-local
  EC->>DB: guard, state machine, writes under RLS
  EC->>DB: audit_logs rows, outbox_events rows, idempotency key
  EC->>DB: commit
  EC-->>O: nudge (onCommitted)
  EC-->>SA: DTO
  SA-->>B: ActionResult, the DTO or a catalogue error
```
1. **Edge:** Amplify's CloudFront routes the request, and its `x-amz-cf-id` is the request id. The proxy (`apps/web/src/proxy.ts`) gives every page request a fresh nonce and the Content-Security-Policy that trusts it; JSON routes get a fixed policy from `next.config.ts`, which also sets the other security headers.
2. **Session gate:** a request for a `(bos)` screen with no session cookie goes straight to sign-in from the proxy (`apps/web/src/session-gate.ts`, which reads only the cookie's presence). The `(bos)` layout and `currentPrincipal()` make the full check (a live, unrevoked session with its second factor) and redirect a request without a usable session.
3. **Server action or route handler** validates the input with the Zod contract from `packages/contracts`.
4. **`withRequestContext(principal, entityScope, fn, { readOnly })`** opens a transaction and sets `app.user_id`, `app.entity_ids`, `app.role`, `app.permissions`, `app.team_id` and `app.request_id` in its first statement, all transaction-local ([DATABASE §4.1](05-database.md#41-settings-per-transaction)).
5. **Command** runs inside the transaction: permission guard → state machine → business logic → writes → `ctx.emit()` appends `outbox_events` rows in the same transaction.
6. **Commit.** After commit the action's `onCommitted` nudges the outbox publisher, and a QStash schedule every minute is the safety net (QStash schedules are minute-granular); see §6.
7. **Response:** a server action answers the `ActionResult` envelope (`apps/web/src/actions/result.ts`): `{ ok: true, data }` with the command's DTO, or `{ ok: false, error, field?, reference? }` naming a catalogue sentence, since Next.js masks errors thrown from a server action in production. Server components re-render; other people's screens show the change on their next load (Realtime broadcasts are planned, §8).

**Reads** run inside `withRequestContext()` too, so RLS applies to reads and writes alike. `executeQuery()` always passes `readOnly`, and where `DATABASE_URL_READER` is set it runs on the `app_reader` pool (ADR 0018).

**Connections without a request context** are named and fenced by ESLint, which keeps every other module off them ([DATABASE §3](05-database.md#3-roles-and-connections)):
- the auth module's `auth_service` connection (identity tables only, `apps/web/src/auth`);
- the publisher's `outbox_publisher` connection (`@shakti/db/outbox`, the delivery columns of `outbox_events` only, from `apps/web/src/workers`);
- the migrator, seed and bootstrap scripts (table owner, never in a request);
- the readiness probe (`select 1`);
- the grants loader (`@shakti/db/grants`, from `apps/web/src/auth` and the import worker `apps/web/src/workers/imports.ts`), which calls `app.user_grants()`, a definer that resolves a user's own grants and returns no secret column.

## 5. Domain command layer
- **Definition:** `defineCommand({ name, permission, minScope?, alsoRequires?, peopleOnly?, input, output, constraintReasons?, auditInput?, auditFields, handler })`.
  - `permission` is a key, or a mapping from the input (a file's purpose names its permission).
  - `alsoRequires` lists further permissions the guard checks, each at its own narrowest scope.
  - `peopleOnly` makes the guard refuse an agent principal whatever it holds (SECURITY §3.3).
  - `auditInput` names what the audit row records of an input too large to record whole (an import file's rows); `auditFields` lists the keys the command's audit rows may carry, each with an Activity log label (outside production the runner refuses an undeclared key).
  - The registry is the single list of things the system can do; UI, `/api/v1`, agents, voice and imports call commands by name.
- **Context:** `{ principal, entityIds, activeEntityId, tx, emit, audit, activity, now, requestId, hosted, fieldCipher?, inImportBatch?, run, savepoint }` (`packages/domain/src/command/context.ts`). `principal` is a user, an agent service principal, a voice session acting as a user, or the system principal of the workers.
  - `audit` records one changed aggregate.
  - `activity` writes one row of the customer timeline (`activities`: its type, customer, lead when it has one, company, and a payload of ids, codes, counts and short labels, or a note's text) as the caller in the command's transaction, under the insert policy, so a command that hands a lead to someone else records it first. The set-based import batch writes the same `lead_created` rows as `crm.lead.create`.
  - `run` calls another command as the same caller inside this transaction, with its own guard, DTO and idempotency key.
  - `savepoint` runs work in a savepoint whose rollback drops the audit changes and events recorded inside it.
  - `hosted` says whether the runtime is hosted (a file no scanner saw is refused there).
  - `fieldCipher` is the runtime's `FieldCipher` (§9), for a command that seals a field.
  - `inImportBatch` is set only when an import batch runs the command for one of its rows through `run`; the command then leaves out what only a person's own save needs, such as holding a new number.
- **The runner** (`runCommand` in `packages/domain/src/command/run-command.ts`, inside the transaction `executeCommand()` opens):

```mermaid
flowchart TD
  I["parse the input with the contract"] -->|invalid| V["validation_failed; nothing recorded"]
  I --> G["guard: permission and scope, alsoRequires, peopleOnly"]
  G -->|refused| F["forbidden"]
  G --> K{"idempotency key?"}
  K -->|"seen, same command and input"| RP["the stored DTO; no audit row, no event"]
  K -->|"seen, other input"| M["conflict: idempotency_mismatch"]
  K -->|"none, or claimed here"| H["handler: transition(), writes under RLS, ctx.audit, ctx.emit, ctx.run"]
  H --> D["output parsed through the strict DTO"]
  D --> W["audit_logs rows, outbox_events rows and the key's answer, in the same transaction"]
  W --> C["commit"]
  C --> N["onCommitted: nudge the outbox publisher"]
  F & M & H -.->|"refused or failed"| RB["rollback; executeCommand() records the refusal in a short transaction of its own"]
```

- **Permission guard:** checks `permission` against `app.permissions` with the scope rule (own / team / entity / all). Denied calls return `DomainError('forbidden')` and are audited as `outcome = denied`.
- **State machines:** `packages/domain/src/state-machines/*` define states, transitions, guards, side effects and permitted actors; commands call `transition(machine, record, event, ctx)`. Every machine, and which ones commands drive, is in the generated [state-machine index](state-machines/readme.md).
- **Calculators:** TDH, kW sizing, kit availability, credit check, job-cost roll-up, incentive rules and the tax engine are pure functions with fixture-based tests. The sizing engine (`packages/domain/src/sizing`) works in SI units: `totalDynamicHead` (static head, drawdown, friction by Hazen-Williams, fittings, and the pipe velocity as advice), `pumpPower` (hydraulic, shaft and motor kW, the motor margin and the next standard HP), `suctionLift` (a surface pump's lift against its limit), `solarArrayForPump`, `rooftopSize` (the need, the roof and the sanctioned load at its ratio, and which one binds), `pumpDutyPoint` (the flow at the head on a pump's curve, or why it is off the curve), `pumpMatch` (the chosen pump's duty flow against the needed flow and its rating against the sized one), `dcrRule` and `sanctionedLoadRule`; every result carries `inBounds` and reason codes, with advice kept apart in `advisories`, `sizePump` and `sizeRooftop` combine them with the engineering constants of `WORKSHOP_DEFAULTS.sizing`, `crm.sizing.record` stores the inputs, the result and `SIZING_ENGINE_VERSION`, puts the sizing on the customer timeline and opens a `review` task for the lead's team lead when it is out of bounds, and `quoteSizingFacts` turns the newest sizing and a quote's lines into the quote guards' facts, so the quote guard reads a result the server computed.
- **DTOs:** each command declares an output schema. Cost fields exist only in DTOs of commands whose permission is `finance.cost.read` or `procurement.rate.read`.
- **Audit:** the command runner writes `audit_logs` in the command's own transaction (command, actor, entity, aggregate, redacted input, before/after, IP, device, request ID), one row per changed aggregate; `executeCommand` records denied and failed calls in a short transaction after the rollback; the auth module records sign-in and account events (docs/03-roadmap-appendix/backend-weeks-3-5.md §3).

## 6. Events and workers
This section owns how an event is delivered: the lease, the backoff, dead letters and the failure callback. The event types and their payloads are generated into [events.md](data/events.md); the columns of `outbox_events` are in [DATABASE §6.10](05-database.md#610-platform) and who may change them in [§4.4](05-database.md#outbox_events).

```mermaid
sequenceDiagram
  autonumber
  participant C as Command (in its transaction)
  participant OB as outbox_events
  participant PU as Publisher (outbox_publisher)
  participant Q as QStash
  participant W as /api/v1/workers/outbox/{type}
  participant FC as /api/v1/workers/outbox/failed
  C->>OB: insert (ctx.emit), commit
  PU->>OB: lease ≤ 100 due rows (SKIP LOCKED, claimed_until +2 min, attempts +1)
  PU->>Q: publish to URL group evt-{type}, with the failure callback
  PU->>OB: record outcomes under the lease, published, due again later, or dead letter
  Q->>W: signed delivery
  W->>W: claim the event id in Redis, run the worker as system:workers
  W-->>Q: 200, retryable 5xx, or no-retry 4xx
  Q->>FC: refused for good, or failed after the last retry
  FC->>OB: dead letter again (worker_refused or worker_failed)
```
- **Outbox:** `outbox_events` is written in the command's transaction. Its delivery columns are updated only by the `outbox_publisher` role, and rows are deleted only by the daily retention purge (`app.purge_outbox_events()`, events published more than 30 days ago; a failed run is recorded in `retention_runs` and reported failed to pg_cron).
- **Publisher lease:** one short statement leases up to 100 due events in delivery order (`FOR UPDATE SKIP LOCKED`, `claimed_until` two minutes ahead) and counts one attempt on each. The run then calls QStash with no transaction open and records the outcomes under its lease in a second short transaction. While a lease comes back full and not every event of it failed, the run leases again, for up to 30 seconds of the route's 60, so a backlog drains in one call rather than 100 events a minute. Delivery is at least once.
- **URL groups:** each event type is published to its QStash URL group `evt-<type>`; before a type's first event in each process the publisher upserts that type's worker, `/api/v1/workers/outbox/<type>`, as the group's endpoint. A type with no worker is marked delivered without sending (EVENTS.md), and so is an event whose payload carries its type's `undeliveredWhen` flag: an imported lead's `crm.lead.created` (`imported: true`), which Triage leaves alone, is written with `published_at` already set, so a 50,000-row import neither waits ahead of every later event nor costs a queue message per row. `print.document.requested` and the events that notify are the exceptions: the publisher sends the first straight to `/api/v1/workers/pdf/render` as a `PdfRenderJob` and the others to `/api/v1/workers/notify` as themselves (`EVENT_JOB_ROUTES` in `apps/web/src/workers/qstash.ts`), with the event's failure callback.
- **Released and lost attempts:** a row the delivery gave no outcome, or every row when the delivery throws, is released at once with its attempt given back. Only a run that dies before recording leaves its attempt used; the next lease dead-letters a due row whose ten attempts are spent (`last_error = 'no_outcome'`) and answers its id, so that run counts it among its dead letters and logs it by id.
- **Backoff:** a failed event is due again at its `next_attempt_at`: 1, 2, 4, 8, 16 and 32 minutes after each failure, then an hour. Each wait moves by up to a fifth either way and never past an hour, so the hourly waits only shorten (48 to 60 minutes), and the tenth attempt comes about four hours after the first.
- **Dead letters:** after ten attempts an event is dead-lettered, and Integration Health (`/admin/integrations`) shows it with its error code and Send again (`integrations.dlq.replay`).
- **Deduplication ids:** QStash keeps a message's deduplication id for 90 days, so each delivery generation has its own: the event's id until Send again, then `<id>:<n>` after the nth replay (`outbox_events.replays`, raised only by the replay). A retry within one generation is deduplicated, and its answer counts as delivered; the first try of a replayed generation answered `deduplicated` delivered nothing and is held back as `queue_deduplicated`.
- **Worker routes:** route handlers under `/api/v1/workers/*` refuse a body over 4 KiB (`WORKER_BODY_MAX_BYTES` in `apps/web/src/request-body.ts`), the render worker one over 24 KiB, room for a sheet of 500 labels (`PDF_JOB_MAX_BYTES`), and the failure callback `/workers/outbox/failed` one over 64 KiB (`FAILURE_BODY_MAX_BYTES` in `apps/web/src/workers/outbox-failures.ts`), since QStash sends the event again in base64 with the worker's last answer and the headers of both; then they verify the QStash signature (API §3.6). The event worker parses the publisher's `DeliveredEvent` and hands it to `deliverEvent()` (`apps/web/src/workers/events/deliver.ts`).
- **Duplicates:** `deliverEvent()` first claims the event's id in Redis (`evt:{id}`, `SET NX` with a five-minute lease). An id already handled answers `duplicate`; an id another delivery holds answers a retryable `409 conflict`. On success the id is kept as handled for seven days; on failure the claim is removed, so the retry runs it again.
- **Ordering:** the worker registered for the type in `apps/web/src/workers/events/registry.ts` declares it. `every`, the default, handles every event exactly once by id, whatever order QStash delivers them in; `latest-only` skips an event no newer than the last it handled for the aggregate (`seq:{type}:{aggregateType}:{aggregateId}`, raised to the maximum in one step by a server-side script).
- **Principal:** a worker runs as the system principal `system:workers`, scoped to the event's company, and changes data only through `executeCommand` (ADR 0020).
- **Worker answers:** a worker's `validation_failed`, `forbidden` or `not_found` answers its status with QStash's no-retry header; every other failure is retried.
- **Failure callback:** each event is published with `POST /api/v1/workers/outbox/failed`. When a worker refuses an event for good, or still fails after QStash's retries, that route, as `outbox_publisher`, turns the event back into a dead letter (`last_error` `worker_refused` or `worker_failed`, the one change of a delivered event the outbox trigger allows). A callback for an event not yet recorded delivered (the run that sent it still holds its lease, or died and its lease lapsed before another run took the event) answers a retryable 503, so QStash calls again and the dead letter is not lost.
- **Alerts:** a run that dead-letters any event, or a failure callback that holds one back, reports `outbox.dead_lettered` to Sentry. The third run in a row that delivers nothing it tried reports `outbox.publisher_failing` (counted in Redis and reset by a run that delivers). Both carry counts and ids only; an alert rule sends them to the owner. Each alert is flushed to Sentry before the run answers, so a function frozen after its answer does not lose it.
- **Scheduled routes and handled failures:** every other worker route QStash calls on a timer counts its failed calls in Redis (`job:failing:<schedule id>`) and the third in a row reports `job.failing` with the job; the hourly `jobs-check` reports a pg_cron job that failed, is stuck past its time limit, is late, is switched off or is missing (`job.problem`); only a call a QStash schedule made (it carries `Upstash-Schedule-Id`) checks in to the route's Sentry cron monitor. With a DSN, every `error` line the logger writes is also sent to Sentry with `captureException`, already redacted, except the alerts and `request.failed`, which reach Sentry their own way; in a request the send is kept alive with `after()`.
- **Phase 2 alerts:** after the jobs' own, the hourly `jobs-check` reads the webhooks' failures and backlog, the agents' caps and unanswered runs, and each person's voice use today through `app.alert_counts()` (`platform.jobs.check`, the workers principal only), and each number's quality, the messaging budget and the day's AI spend from Redis, as Integration Health and the spend caps read them, and reports `webhooks.failing`, `webhooks.backlog`, `whatsapp.quality_low`, `whatsapp.budget_high`, `ai.spend_high`, `ai.provider_failing` and `voice.spend_high` at their thresholds (`PHASE2_ALERT_THRESHOLDS`, DEPLOY §1 step 8), each once a day per subject (a quality report once per report; a provider's failures or backlog and an agent's unanswered runs again once they fell below their threshold and came back) and carrying counts, ids and codes only; a fault in them, or a run past 15 seconds, never fails the check: it is reported as `job.problem` with the job `phase2-alerts`.
- **Readiness:** `outbox` is down only when a due event has waited more than five minutes since it became due, which means the publisher is not running; events waiting out their backoff and dead letters are logged as `outbox.backlog`.
- **Without QStash** (locally and in CI) the publisher hands subscribed events to the same `deliverEvent()` in process, and a nudge goes on until a claim finds nothing, for up to 10 seconds, since no schedule follows it: an event a worker writes while the nudge runs goes out with it. Once a run's time is spent (the nudge's 10 seconds, the local publisher route's 30), the in-process publisher answers the events left in its claim `notTried`: they get no outcome, so the claim releases them with their attempt given back, and the run claims no more; the first event of each call is always delivered. The journeys' seed delivers every event it left waiting before the first journey (`apps/web/e2e/setup/deliver-waiting.ts`).
- **The import commit worker** answers `403 forbidden` with QStash's no-retry header when the person who asked is suspended or has lost the import permission in that company.
- **Long flows:** nurture cadences are follow-up tasks created when a lead moves to nurture (Phase 1); document chasing and subsidy-gate follow-ups come with Phase 4. No workflow engine runs in Phase 1; Upstash Workflow joins when a flow needs it (ADR 0005, [DECISIONS](11-decisions.md), 29-09-2026).
- **Scheduled jobs:** pg_cron for materialised-view refresh, retention and reminders that are pure SQL (DATABASE §7). QStash schedules call this application's own worker routes, signed like a delivery (API §3.6), and are made per environment by `pnpm --filter web qstash-schedule` (`apps/web/scripts/qstash-schedule.ts`):

  | Schedule (`-<environment>`) | When | Route |
  |---|---|---|
  | `outbox-publish` | every minute | `/workers/outbox/publish` |
  | `files-sweep` | hourly, at 17 minutes past | `/workers/files/sweep` |
  | `lead-rescore` | 21:30 UTC | `/workers/crm/rescore` |
  | `duplicate-scan` | 22:00 UTC | `/workers/crm/duplicates` |
  | `quote-expire` | 18:35 UTC (00:05 IST) | `/workers/quotes/expire` |
  | `reservation-scan` | 18:50 UTC (00:20 IST) | `/workers/reservations/scan` |
  | `incentive-close` | 19:00 UTC (00:30 IST) | `/workers/hr/incentives/close` |
  | `payment-reminders` | 04:00 UTC (09:30 IST) | `/workers/finance/reminders` |
  | `agent-demotion` | 22:15 UTC (03:45 IST) | `/workers/agents/demotion` |
  | `orchestrator-scan` | 02:00 UTC (07:30 IST) | `/workers/agents/orchestrator` |
  | `chief-briefing` | 02:30 UTC (08:00 IST) | `/workers/agents/briefing` |
  | `lead-anonymise` | 22:30 UTC (04:00 IST) | `/workers/crm/anonymise` |
  | `webhook-sweep` | every minute | `/workers/webhooks/sweep` |

  The nightly workers take one company at a time; what each does when its time runs out is in API §3.6.

## 7. Integration patterns
Built: the AI provider wrapper (Claude and Voyage, §11) and Amazon SES mail (`apps/web/src/mail`; a message goes out from the one verified address under the name of who writes, Shakti Prime or an order's company, as plain text and, when it has one, as a letter that loads nothing, `letter.ts`). The others are not: the vendor harnesses in `apps/web/src/integrations` (with the pure rules in `packages/domain/src/telecom` and `packages/domain/src/tally`) wait for the vendor sandboxes ([STATUS](10-status.md)).

| Integration | Phase | Pattern |
|---|---|---|
| Inbound webhooks (Meta WhatsApp, Lead Ads, Exotel) | 2 | Verify signature → insert raw payload in `webhook_inbox` → return 200 → QStash worker processes idempotently by provider event ID → commands. |
| Website forms | 2 | Signed ingest API per entity with Turnstile; same normalisation and dedupe as other sources (PRD CRM-01). |
| Tally connector | 5 | Reads by AlterID, pushes signed batches to `/api/v1/connector/tally/*` with `Idempotency-Key`; daily GUID snapshot for tombstones; heartbeat every 5 minutes; self-updates from signed releases. |
| Outbound WhatsApp | 2 | Commands emit `message.requested`; the messaging worker checks window, opt-out, template approval, tier budget and the deterministic output filter (all planned, Phase 2), then sends and records status webhooks. |
| Exotel | 2 | Click-to-dial from the caller workspace calls the Exotel API with the entity's 140/160-series caller ID; status and recording webhooks update `calls`; recordings copied to S3 and transcribed by a worker. |
| Claude, Voyage, speech vendor | Wrapper built; 1 (Triage in shadow mode, Knowledge Vault embeddings), 2 (speech) | Provider wrappers with timeouts, retries, prompt caching, budgets, PII masking and structured outputs. |
| LiveKit | 2 | The voice worker joins the room, streams STT → Claude → TTS, and calls `/api/v1` with a short-lived token minted for the speaking user. |

## 8. Realtime
```mermaid
sequenceDiagram
  participant B as Browser
  participant T as POST /api/v1/realtime/token
  participant RT as Supabase Realtime
  B->>T: signed-in session, same-site Origin
  T->>T: currentPrincipal(), at most 20 tokens per person in 5 minutes
  T-->>B: ES256 token (≤ 15 min), its expiry and channels
  B->>RT: join private channel with the token
  RT->>RT: verify with the BOS public key (standby signing key)
  RT->>RT: realtime.messages policies read sub, entity_ids, bos_role
```
- **Built:** the token route, the key list and the discovery document (API §3.8). **Planned:** the channels and their `realtime.messages` policies, once the deferred Realtime spike runs on the production domain ([STATUS](10-status.md)).
- Supabase Realtime private broadcast channels per user (`user:{id}`) and per entity topic (`entity:{id}:queue`, `entity:{id}:board`).
- The BOS signs a short-lived ES256 JWT (`sub`, `entity_ids`, `bos_role`, `aud: shakti-realtime`, `role: authenticated`, `exp` ≤ 15 min, ADR 0003; `RealtimeClaims` in `packages/contracts/src/api/realtime.ts`) from its own key pair, and serves its key list and discovery document at `/.well-known/jwks.json` and `/.well-known/openid-configuration` (API §3.8).
- Supabase's third-party auth accepts named vendors only, so the project verifies the token with the BOS public key imported into its JWT signing keys as a standby key; the deferred Realtime spike proves it end to end (`docs/04-architecture-appendix/realtime.md`).
- The token grants Realtime only; it carries no Data API role. All data still flows through commands.
- **Built (N1):** the notify worker (`/api/v1/workers/notify`, `apps/web/src/workers/notify`) takes the events that notify from the outbox after their commit, writes each person's notice and sends browser pushes (API §3.6), and a scan every five minutes finds the calls, quotes and late first calls no event announces. Until the Realtime spike passes, the notification bell in the top bar polls its unread count every 15 seconds while the page is in view ([DECISIONS](11-decisions.md), 29-09-2026); switching to Realtime changes no table. **Planned:** the same commits broadcast on the person's channel once Realtime is switched on.

## 9. Files, masking and print
This section owns the upload pipeline and the checks a file passes before it is `ready`; SECURITY §8 links here. The decision is ADR 0019.

```mermaid
flowchart LR
  A[files.upload.begin: purpose, limits, pending] --> B[pre-signed PUT, 15 min, type, length, SHA-256, SSE-KMS bound]
  B --> C[browser sends the bytes to S3]
  C --> D[files.upload.complete: head matches, scanning, emits files.file.uploaded]
  D --> E{GuardDuty tag}
  E -- no tag yet --> E
  E -- NO_THREATS_FOUND, or not_scanned when not hosted --> F[re-encode image / check PDF / mask vault photo or PDF pages]
  E -- threat or scan failed --> R[rejected]
  F -- passes --> G[ready]
  F -- refused --> R
```
- **Store:** the `FileStore` port (`packages/domain/src/ports/file-store.ts`) with `put`, `get`, `presignPut`, `presignGet`, `head`, `tags`, `delete` and `list`.
  - **The row first, for every file:** an erasure, a retention period and the clean start find a file by its row, so bytes are stored only under a key whose row stands. `packages/domain/src/files/row-first.ts` is the one place that calls `put`, held by a source rule (`apps/web/src/files/store-writes.test.ts`): `storeRowFirst()` writes the row `pending`, stores the bytes, and has them recorded by a command that asks the store, while it holds the row, whether exactly these bytes are there, before it holds the customer, the chat or the call; bytes another try left under the key are deleted under the row and never recorded, since what a paper says may have changed between the two; `storeBeside()` stores a checked copy or a masked page under a key the upload's row answers for (`stored-keys.ts`, the one list erasures, sweeps and refusals delete by). A process that dies on the way leaves a `pending` row, which the next delivery goes on from and the hourly files sweep refuses a day later with its bytes.
  - **A deletion holds the row** (`files.file.drop_bytes`, with the store at hand as `ctx.fileStore`): two runs of one job may be anywhere in this at once, and the one whose bytes were dropped finds that out under the row's lock and stores them again. An erasure that commits between two steps wins: the recording, the WhatsApp file, the paper's copy or the quote's PDF is refused after it, and dropped.
  - Hosted: `s3FileStore` (`apps/web/src/files/s3-store.ts`), one bucket per environment in `ap-south-1` (`FILES_BUCKET`), versioned, SSE-KMS under the environment's key (`FILES_KMS_KEY_ID`), GuardDuty Malware Protection tagging each new object, created by the stack `infra/aws/files.yaml` (`docs/runbooks/files-setup.md`) and reached through the environment's execution role (ADR 0023). Every call has a time limit (`STORE_LIMITS`): 8 seconds for a question, a listing or a deletion, which ends before Postgres gives up waiting for a row held meanwhile, and 10 seconds with a second for each 800,000 bytes for an upload or a download (about 43 seconds for 25 MB). An answer that has not come by then is a refusal; a broken upload leaves nothing under its key.
  - On a developer's machine: `localDiskFileStore` in the git-ignored folder `.data/files` of `apps/web`, with the development route `PUT`/`GET /api/v1/files/local/<token>` (a signed grant; 404 on a hosted runtime).
  - `fileStore()` in `apps/web/src/files/store.ts` picks S3 when both variables are set, local disk when not hosted, and none on a hosted runtime without S3, where uploads answer `integration_unavailable` (`files_unavailable`).
- **Upload:**
  - `files.upload.begin` checks the purpose's permission (`packages/domain/src/files/purposes.ts`, the same map as `app.file_purpose_grant()`) and its type and size limits (`files/limits.ts`), and records the file as `pending` under the key `<company>/<purpose>/<file id>.<ext>`.
  - The web layer signs a PUT for 15 minutes with the type, length, SHA-256 and encryption bound into the signature, so the store refuses any other bytes. The browser sends the bytes straight to the store with progress (`Uploader` in `packages/ui`, `sendFile` in `apps/web/src/components/files`).
  - `files.upload.complete` compares what the store holds (`head`) with what the upload declared, moves the file to `scanning` and emits `files.file.uploaded` (ids and the purpose only).
  - The screens call the server actions in `apps/web/src/actions/files.ts`; the same commands are reached at `POST /api/v1/files/presign` and `POST /api/v1/files/:id/complete` (API §3.2a), which the field app uses from Phase 4.
- **Checks before `ready`:** `handleFileUploaded` (`apps/web/src/workers/files`), the event worker of `files.file.uploaded` (ordering `every`), runs as `system:workers` (`files.process:all`, held by no person's role) through `files.file.mark_scanned`, `files.file.mark_ready` and `files.file.reject` (the `file_upload` state machine).
  - **Malware scan:** GuardDuty's `GuardDutyMalwareScanStatus` tag. `NO_THREATS_FOUND` passes; no tag yet answers `integration_unavailable`, so the queue delivers again; a threat or a scan that could not run rejects the file. With no scanner the file is `not_scanned`, which `files.file.mark_scanned` accepts only when the caller says the runtime is not hosted (`RunOptions.hosted`, taken as hosted unless said otherwise).
  - **Images** are re-encoded with `sharp`: metadata dropped, orientation applied, at most 50 megapixels, the longest side at most 4,096 px.
  - **A customer's WhatsApp recordings** (voice notes and sounds, and videos where `WORKSHOP_DEFAULTS.whatsapp.keepVideos` is on; it is off, so none is downloaded) are read as the container their type names, from the first byte to the last, and their tags and place of filming taken out; a voice note is then played by whoever reads its chat, each listen audited, and removed when a call recording would be ([SECURITY §8](07-security.md)); a sticker is made a plain picture on white, then masked as a photo is.
  - **PDFs** are refused unless they have their header and end marker and name none of `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/EmbeddedFiles`, `/XFA`, `/RichMedia` and `/AA`, escaped or inside a stream. The check fails closed: a stream other than an image that is not plain or bare Flate without decode parameters, or one that does not unpack or passes the 32 MB budget, refuses the file.
  - **Vault photos** pass the OCR masking of `apps/web/src/workers/ocr`; a **vault PDF** is drawn page by page (PDFium, WebAssembly, loaded on first use), each page masked the same way, and only a PDF of the masked pictures is kept. A delivery masks one page (about half a minute for a dense one; a delivery lives for a minute): it keeps the page in the store beside the upload and sends the next delivery on (`files.file.continue_check`, which emits `files.file.uploaded` again with the pages kept), and the last page ends in the masked PDF. The masking step reads its language data from the folder `OCR_LANG_PATH` names; without it a vault photo or PDF is refused at once (`file_masking_unavailable`), and a page that takes more than 45 seconds refuses the file (`file_pdf_page_too_dense`). A delivery's masking is held to 50 seconds from the route's start (`PAGE_DELIVERY_LIMIT_MS`): a page or photo whose turn begins with under 5 seconds left, or whose time, cut down to what is left, runs out, is handed back to be delivered again (`integration_unavailable`), never refused.
  - **Bytes kept:** a changed copy is stored under its own key. The key of the upload's own bytes is recorded (`scan_result.originalKey`) before the file is marked `ready` or `rejected`, and those bytes are deleted with every stored version on that delivery and again on every later one while any remain.
  - Only then does `status` become `ready`, and the uploader shows the outcome in words. A file still waiting after ten minutes is listed on Integration Health, where an Executive sends it back to its checks (`files.file.recheck`, which emits `files.file.uploaded` again).
- **Read:** a pre-signed GET for 15 minutes (`presignGet`, the `openFile` action; `openKnowledgeFile` for a vault file, `playKnowledgeRecording` for a recording's player) of a `ready` file the caller may read under RLS; views of sensitive documents and openings of vault files are audited.
- **Field encryption:** the `FieldCipher` port (`packages/domain/src/privacy/field-cipher.ts`) seals a value with AES-256-GCM under its own data key. The table, column, company and row are bound as additional data, and the data key comes from KMS `GenerateDataKey` with the same four as its encryption context (`apps/web/src/crypto/kms-cipher.ts`, the environment's key); on a developer's machine and in CI it comes from `FIELD_ENCRYPTION_KEY`, which a hosted runtime refuses.
- **Print and PDF:** HTML templates in `apps/web/src/print/*` with Inter embedded (ADR 0009); the render worker `/api/v1/workers/pdf/render` loads a document through the loader its type registers (`apps/web/src/print/documents.ts`), prints it with Chromium (`@sparticuz/chromium` on Amplify, where `BOS_HOSTING=amplify`, the installed Playwright Chromium elsewhere, no network fetch while rendering), stores the PDF through the file store and records it with `files.document.record`, as `system:workers` of the selling company; the first document is a company's proof page (Settings › Companies, Print a proof page). The same templates serve the on-screen print view.

## 10. Field app sync
Built (F2): the routes, the engine in `packages/domain/src/sync` and its collections registry (`reference`, `projects`, `project_milestones`, `customer_sites`), with the API's rows in [06-api §3.2](06-api.md#32-field-app-sync), and the app's WatermelonDB store, sync loop, outbox and Changes to check tab in `apps/field/src/sync` ([phase 4 design §7.4](03-roadmap-appendix/phase4.md#74-f2-sync-engine-and-conflict-review)). The design is ADR 0012:
- Records created offline get client-generated UUIDv7 IDs, so uploads are idempotent.
- **Pull:** `/api/v1/sync/pull?since=<cursor>` returns the engineer's schedule, jobs, checklists and reference data with a server cursor.
- **Push:** `/api/v1/sync/push` sends a batch of commands with an `Idempotency-Key` per command. The server applies them in order through the command layer; status transitions are server-authoritative, survey fields merge per field by timestamp, stock and expense commands are idempotent.
- **Conflicts** are returned as a list and shown in the conflict review screen.
- Photos upload in the background with on-device compression; the record references the object key and is marked complete when the upload lands.
- A minimum-version gate blocks pushes from clients below the supported API version.

## 11. AI runtime
Built (AI0): the runtime, the provider wrapper and the Agent Inbox. Built (A1): the Triage agent in Shadow, the rollout level below Suggest, on each new lead (`crm.lead.created`), with its output filter, the shadow report and the AI spend on Integration health (SECURITY §3.3). Built (A2): the Caller Co-pilot in Shadow, its briefs on assignment and on demand, the summary of a recorded Lead Converter call from its masked transcript, its output filter, panel in the calling workspaces and shadow report (SECURITY §3.3, "The Caller Co-pilot"). Built (A3): the WhatsApp Concierge in Shadow on each customer message (`messaging.message.received`), its run bound to the one chat (`app.agent_thread_id`), its hand-off rules, output filter, draft line in the chat under Needs approval and shadow report (SECURITY §3.3, "The WhatsApp Concierge"). Built (G2 shadow pack): on both reports the figures per action type, the Concierge's hand-offs and the AI spend per lead, and each agent's printable suggestions to review ([phase 2 design §8.1](03-roadmap-appendix/phase2.md#81-g2-phase-2-exit-pack)). The others come in Phase 6 (ROADMAP §1).
- **Provider wrapper** (`packages/domain/src/ai/provider.ts`, ADR 0011): masking, labelled outside data, timeouts, bounded retries, a circuit breaker and the daily spend caps in Redis (the `KeyValue` port), Claude through `@anthropic-ai/sdk` (Haiku 4.5 by default) and Voyage embeddings over `fetch` (`vendor-transports.ts`), a fake transport for every test, and `integration_unavailable` without a key (SECURITY §6). The web runtime builds it on first use (`apps/web/src/integrations/ai.ts`).
- **Runtime path** (`runAgentStep()` in `packages/domain/src/ai/runtime.ts`): the agent's worker reads the agent's settings as the agent (`resolveAgentConfig()`), lets the agent's code ask the model through the wrapper bound to the run, and records the run with what it proposes through `agents.run.record`, which in its own transaction files the suggestion with an inbox item (Automatic, which would run the command as the agent, is not available in Phase 1). A step is keyed by its event, agent and action type, so a redelivered event is answered from the run it recorded. A refused action is recorded as a failed run; a switch that is off or a reached cap stops the run before any call.
- **Agent Inbox** (`/inbox`, with its count in the top bar) and **Settings › Assistants** (`/admin/agents`, one page for each agent with its settings, its record and its runs): `agents.inbox.approve`, `.edit` and `.reject` decide on a Needs approval suggestion, approving runs the command as the person who decides, and `agents.inbox.dismiss` closes a Suggest one, which the person acts on themselves; `agents.config.set`, `agents.settings.save` (one agent's page at once) and `agents.killswitch.set` set autonomy, caps and switches (SECURITY §3.3).
- **Trigger:** outbox events (lead created, message received, call ended, gate due) start an agent run; the Triage agent runs as one QStash step, and longer runs join Upstash Workflow when one needs it (ADR 0005, [DECISIONS](11-decisions.md), 29-09-2026).
- **Run:** the run builds the context (masked), calls Claude through the wrapper with typed tools that wrap commands, and records each run in `agent_runs` and each action in `agent_actions`.
- **Principal:** each agent runs as its own service principal (`agent:<name>`) inside `withRequestContext()`, so RLS and permissions apply. No agent principal holds a cost permission.
- **Autonomy:** the action's autonomy level (Suggest / Needs approval / Automatic) is read from `agent_configs` per agent × action type. Suggest and Needs approval create Agent Inbox items; Automatic executes and notifies, from Phase 6 (refused in Phase 1, design §7.1).
- **Guardrails in code:** tier prices only; out-of-bounds engineering results go to review; only people record a sizing (ADR 0021); per-agent daily spend caps; kill switches (global, per agent, per entity). Planned with the messaging worker and the dialler (Phase 2, A1): the WhatsApp window and opt-out, TRAI hours and number series, consent, and output filters on every outbound message.
- **Ask service:** Ask the Business and voice Ask run as the user through the same retrieval and tool set, so the answer respects the user's permissions.
- **Evals:** the Triage agent's eval and injection sets live in `packages/domain/tests/fixtures/triage-sets.ts` and the Caller Co-pilot's in `copilot-sets.ts` and the WhatsApp Concierge's in `concierge-sets.ts`, and run in their unit tests; `agent_evals` is reserved for the gate that stops a prompt or model change without a passing eval run (Phase 2), and nothing writes it yet.

## 12. Cross-cutting
- **Configuration:** plain Amplify variables, and one Secrets Manager secret per environment that `register()` loads before the configuration check (`apps/web/src/config/hosted-secrets.ts`, ADR 0023; EAS from Phase 4, the connector's encrypted local config from Phase 5). A hosted runtime refuses to start while `productionConfigProblems()` in `apps/web/src/auth/deps.ts` (run from `instrumentation.ts`) reports a missing variable, a published or short secret, a Turnstile test key, a non-https address or a mail setting the environment does not allow.
- **Feature flags:** a `feature_flags` table with per-entity and per-role overrides, read through one helper (DATABASE §6.10; ROADMAP §11 uses them for rollout), set by `admin.flags.write` through `packages/domain/src/commands/admin/set-feature-flag.ts`; the field app's `/me` returns them (API §3.1).
- **Error reporting:** Sentry (`@sentry/nextjs`) in the web app, in the group's US-region organisation, with personal data removed before an event is sent (ADR 0015).
  - On the server and the edge it starts in `instrumentation.ts`, which also reports every unhandled request error with its request id; in the browser a small loader fetches the SDK when the page is first idle, so no page's first load carries it.
  - `sendDefaultPii` is off; every event, transaction and breadcrumb passes `apps/web/src/observability/sentry-scrub.ts`, which applies the logger's redaction (`@shakti/domain/redaction`), keeps no cookie, header, query string or body, names the person by principal id only and keeps the principal and request ids as the only tags.
  - `release` is the commit (`BOS_COMMIT_SHA`, written into the build) and `environment` is `BOS_ENVIRONMENT`; without a DSN nothing is started or loaded, and source maps are uploaded at build time only with `SENTRY_AUTH_TOKEN`. The field app, the connector and the voice worker join with their phases.
- **Logs:** structured JSON with request ID and no PII. Every command and query writes one line, `command.completed` or `query.completed`, with `name`, `outcome`, `errorCode` when it failed, `durationMs` and `requestId`, at `warn` when it took more than 300 ms; every `executeQuery()` in `apps/web` passes `{ name }`, the action's name, which `apps/web/src/query-names.test.ts` checks.
- **Metrics and uptime:** built: Integration Health (`/admin/integrations`) shows the events waiting to go out, the last publisher run, delivery speed, dead letters and files waiting for their checks; readiness reports a stalled publisher and a reader pool that does not answer, and Sentry alerts on dead letters, failing scheduled routes and database jobs (§6); every timed route checks in to a Sentry cron monitor, and an uptime monitor on `/api/v1/health/ready` per environment is an owner step (DEPLOY §1 step 8). Planned: the connector heartbeat (Phase 5), WhatsApp quality (Phase 2), AI spend (with the agents, from Phase 1), and uptime checks on the public site and the ingest API before go-live.
- **Environments:** none exists yet; stack A has two, `production` and `preview` (which runs `BOS_ENVIRONMENT=staging`), each a Supabase project and an environment of the Amplify app `shakti-prime`, with no database branching, and one that is not production holds synthetic data only. `BOS_ENVIRONMENT` names the environment (`docs/runbooks/deploy.md`); what each account holds is in [accounts](runbooks/accounts.md).
- **CI:** the jobs, their steps and the merge-on-green and migrate workflows are in [09-testing §6](09-testing.md#6-what-ci-runs); the free plan's trimmed CI is ADR 0017.
- **Deployments:** only the release deploys production, through the deploy role GitHub's environment `production` alone can take, and nothing deploys on a push; the owner deploys preview by hand. A release migrates the hosted database and checks the deployment by [DEPLOY §2](runbooks/deploy.md#2-every-deploy), the one procedure for it; migrations follow expand/contract (DATABASE §8). The field app ships through EAS with staged rollouts (Phase 4).

## 13. Architecture decision records
ADRs live in `docs/adr/` as `NNNN-title.md`: a header line with the status, date (DD-MM-YYYY), deciders and the sections it touches, then context, decision and consequences. An ADR records a decision when it was taken; its text is not rewritten afterwards except to correct a fact or record its status.

| ADR | Decision | Status |
|---|---|---|
| [0001](adr/0001-monorepo-pnpm-turborepo.md) | Monorepo with pnpm and Turborepo | Accepted |
| [0002](adr/0002-supabase-postgres-mumbai-rls.md) | Supabase Postgres in Mumbai with RLS as the isolation boundary | Accepted |
| [0003](adr/0003-better-auth-and-bos-signed-realtime-jwt.md) | Better Auth over Supabase Auth, with BOS-signed JWTs for Realtime | Accepted |
| [0004](adr/0004-domain-command-layer.md) | Domain command layer as the single mutation path | Accepted |
| [0005](adr/0005-transactional-outbox-qstash-workflow.md) | Transactional outbox with Upstash QStash and Workflow | Accepted; the Workflow part waits (no workflow engine in Phase 1) |
| [0006](adr/0006-uuidv7-primary-keys.md) | UUIDv7 primary keys generated by clients and server | Accepted |
| [0007](adr/0007-deterministic-tax-engine.md) | Deterministic tax engine with effective-dated rates and composite-supply valuation | Accepted (the CA's golden set is still open) |
| [0008](adr/0008-shared-customer-master.md) | One customer record for the group with a relationship per selling entity | Accepted |
| [0009](adr/0009-chromium-html-pdf-and-print.md) | Chromium-rendered HTML for PDFs and print, in a Vercel function | Accepted; replaced in part by 0022 |
| [0010](adr/0010-livekit-cloud-typescript-voice-agent.md) | LiveKit Cloud with a TypeScript agent worker for live voice | Proposed (the voice spike) |
| [0011](adr/0011-claude-provider-wrapper-voyage-pgvector.md) | Claude Haiku 4.5 and Sonnet 5 behind a provider wrapper; Voyage embeddings in pgvector | Accepted for the wrapper (the Sonnet routing is open) |
| [0012](adr/0012-expo-watermelondb-offline-field-app.md) | Expo with WatermelonDB for the offline field app | Proposed (the Phase 4 build) |
| [0013](adr/0013-read-only-tally-connector.md) | Read-only Tally connector with AlterID reads and deletion tombstones | Accepted (27-11-2026, Phase 5 design) |
| [0014](adr/0014-english-interface-hinglish-speech.md) | English interface, with Roman-script Hinglish only for caller scripts, voice speech and training | Accepted |
| [0015](adr/0015-sentry-us-region-scrubbed.md) | Sentry in the group's US-region organisation, personal data removed before sending | Accepted |
| [0016](adr/0016-catalogue-and-tax-writes-for-all-companies.md) | Catalogue, tax and group-wide price writes only in a request for every company | Accepted |
| [0017](adr/0017-github-free-plan-trimmed-ci.md) | GitHub's free plan with a trimmed CI and merge-on-green, no branch rules | Accepted |
| [0018](adr/0018-app-reader-read-pool.md) | The read-only login role `app_reader` with its own pool for queries | Accepted within the Phase 1 design |
| [0019](adr/0019-s3-guardduty-kms-files.md) | Files in S3 under SSE-KMS, scanned by GuardDuty; fields sealed with KMS data keys | Accepted within the Phase 1 design; replaced in part by 0023 |
| [0020](adr/0020-system-workers-treated-as-agent.md) | `system:workers` follows an agent's customer rules | Proposed (the owner, at T2) |
| [0021](adr/0021-people-record-sizing.md) | Only people record the sizing a quote relies on; agents only suggest | Accepted |
| [0022](adr/0022-amplify-hosting-mumbai.md) | The web app on AWS Amplify Hosting in Mumbai, in place of Vercel | Accepted |
| [0023](adr/0023-secrets-manager-and-the-execution-role.md) | Secrets from AWS Secrets Manager at start, and AWS access through the environment's execution role | Accepted |

The review of the Proposed ADRs 0010 and 0012, and of what stays open in 0007 and 0011, is a deferred Phase 0 gate item ([ROADMAP §2](03-roadmap.md)); the owner's decisions are listed in [11-decisions.md](11-decisions.md).
