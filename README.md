<p align="center">
  <a href="https://shaktiprime.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/shakti-prime-logo-dark.svg">
      <img src="apps/web/public/brand/shakti-prime-logo.svg" alt="Shakti Prime" width="360">
    </picture>
  </a>
</p>

<p align="center">
  The business operating system of the Shakti group: one system for its four selling companies, from the first call to the last payment.
</p>

<p align="center">
  <a href="https://github.com/techaust/shakti_prime/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/techaust/shakti_prime/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="Licence: all rights reserved" src="https://img.shields.io/badge/licence-all%20rights%20reserved-14231F"></a>
</p>

---

## Contents

- [What this is](#what-this-is)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Commands](#commands)
- [Testing](#testing)
- [Continuous integration and deployment](#continuous-integration-and-deployment)
- [Security](#security)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Licence](#licence)

## What this is

Shakti Prime BOS runs the Shakti group in Jaipur, India. Four selling companies share one team: Shakti Supreme, Shakti Motor Pumps, Agro Solar Hub and RCREF. It is built by [TecHaust Technologies](https://techaust.com) from the approved [blueprint](docs/01-blueprint.md), and its home is [shaktiprime.com](https://shaktiprime.com). It is not live yet: production is set up once every module is finished and polished ([status](docs/10-status.md)).

| Part                                     | Who uses it      | What it does                                                                                                                                                                     |
| ---------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web app (`apps/web`)                     | Staff, customers | The public website, and the BOS: CRM and tele-calling, quotes and sales orders, inventory, projects and subsidy files, finance with Tally sync, HR, AI agents, reports and admin |
| Field app (`apps/field`)                 | Field engineers  | An Android app for the day's jobs: check-in, surveys, checklists, materials, photos, customer signatures and expenses; it works offline and syncs                                |
| Voice agent (`apps/voice-agent`)         | Executives       | A live voice assistant (Teach, Ask and Command) in Hindi, Hinglish and English                                                                                                   |
| Tally connector (`apps/tally-connector`) | Accounts         | A Windows service beside Tally Prime that reads the books and pushes them to the BOS, and never writes to Tally                                                                  |

Rules the code enforces:

- **One command layer.** Screens, the API, AI agents, the voice agent, imports and webhooks change data only through typed domain commands, each with its audit row and its event in the same transaction.
- **Each company sees only its own records.** Every business table carries its company, and Postgres row-level security fails closed when the request names none. The app never connects as the database owner.
- **Cost data has its own permissions.** Supplier rates and costs are hidden by the database itself from anyone without the permission, AI agents included.
- **Prices come only from the price master**, and there are no discounts. A quote keeps its prices and tax rates as they were on the day it was made.
- **Tax and sizing are pure, tested code.** GST (place of supply, rounding, the solar 70:30 split), pump and rooftop sizing and credit checks never come from an AI model.
- **Aadhaar numbers are never stored.** Identity documents are masked before they are kept or read by an AI model; only the last four digits remain.
- **Ledgers are append-only:** stock movements, payments, prices and the audit log.
- **Calls follow India's telecom rules:** registered calling numbers, TRAI calling hours and DND checks, in code.
- **Every word on screen is plain English**, checked in CI, and every screen is checked with axe for accessibility.

## Architecture

```mermaid
flowchart LR
  staff([Staff]) --> web
  customer([Customers]) --> web
  engineer([Field engineers]) --> field
  tally[(Tally Prime)] --> connector

  subgraph aws [AWS Mumbai]
    web["web app<br/>Next.js on Amplify Hosting"]
    files[("S3 files<br/>KMS keys")]
    mail[SES email]
  end

  field["field app<br/>Android"] -- /api/v1 --> web
  connector["Tally connector<br/>Windows service"] -- signed batches --> web
  voice["voice agent<br/>LiveKit"] -- commands --> web

  db[("Supabase Postgres<br/>row-level security")]
  queue[Upstash QStash<br/>and Redis]
  web --> db
  web --> files & mail
  web -- outbox --> queue -- worker routes --> web
  services([Exotel · WhatsApp · Anthropic]) <--> web
```

- **Web app (`apps/web`):** Next.js App Router serving the public site, the BOS screens, the `/api/v1` API and the worker routes. Server actions and routes reach the database only through `executeCommand()` and `executeQuery()`.
- **Domain (`packages/domain`):** every command, query, state machine, the tax engine and the sizing calculators.
- **Database (`packages/db`):** the Drizzle schema, the migrations and their row-level security policies, the seeds and the security suite.
- **Events:** a state change writes its event to the outbox in the same transaction, and QStash delivers it to the workers and agents.

The full design is in [docs/04-architecture.md](docs/04-architecture.md), with the decision records in [docs/adr/](docs/adr/).

## Tech stack

| Area                  | Choice                                                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language and tools    | TypeScript 5.9, Node.js 24, pnpm 12 workspaces with Turborepo, ESLint 9 and Prettier                                                                                                          |
| Web app               | Next.js 16 (App Router), React 19, Tailwind CSS 4, next-intl                                                                                                                                  |
| Sign-in               | Better Auth, with authenticator codes; passwords hashed with Argon2id                                                                                                                         |
| Database              | Postgres 17 on Supabase, Drizzle ORM 0.45, row-level security on every business table                                                                                                         |
| Jobs and cache        | Upstash QStash (the outbox, schedules and workers) and Upstash Redis                                                                                                                          |
| Files, keys and email | Amazon S3, KMS and SES, in Mumbai                                                                                                                                                             |
| Hosting               | AWS Amplify Hosting in Mumbai, with secrets in AWS Secrets Manager ([ADR 0022](docs/adr/0022-amplify-hosting-mumbai.md), [ADR 0023](docs/adr/0023-secrets-manager-and-the-execution-role.md)) |
| Field app             | Expo and React Native, Android                                                                                                                                                                |
| Voice                 | LiveKit Agents, with Sarvam AI for speech                                                                                                                                                     |
| AI                    | Anthropic Claude, through one provider wrapper with spending limits per agent                                                                                                                 |
| Testing               | Vitest, a security suite on real Postgres, Playwright with axe, Lighthouse CI                                                                                                                 |
| Observability         | Sentry                                                                                                                                                                                        |

## Repository layout

```text
apps/
  web/              Next.js: public site, BOS screens, /api/v1 and worker routes
  field/            Expo Android app for field engineers
  voice-agent/      LiveKit Agents worker
  tally-connector/  Windows service that reads Tally and pushes to the BOS
packages/
  contracts/        Zod schemas, DTOs, error codes, permissions, events, /api/v1 contracts
  db/               Drizzle schema, migrations, row-level security, seeds, security suite
  domain/           commands, queries, state machines, tax engine, calculators, AI agents
  tokens/           design tokens for web and Android
  ui/               web components on the tokens
  voice/            speech and reply adapters shared by web and the voice agent
tools/              copy lint, lint runner, integration scripts, PC set-up, secrets scripts
infra/aws/          CloudFormation for files, the app's role and secret, and backups
docs/               blueprint, requirements, architecture, design, security, runbooks, ADRs
.claude/            Claude Code settings, hooks, skills and agents
```

Which package may import which: [AGENTS.md §3](AGENTS.md#3-repository-layout-and-import-fences).

## Getting started

### Prerequisites

- **Node.js 24** ([`.node-version`](.node-version))
- **pnpm 12**, pinned in `package.json`: on Windows, `npm.cmd install -g pnpm --allow-scripts=pnpm` in your own PowerShell (pnpm then switches itself to the pinned version); on Linux, install pnpm with npm, because Corepack cannot start this pnpm version ([hybrid §2](docs/runbooks/hybrid.md#2-what-a-cloud-session-has-and-lacks))
- **Docker Desktop**, for the local Postgres
- **Git**

Development happens on Windows; every script also runs on Linux in CI. Work runs on the owner's PC or in a cloud session, never a mix within one day ([CLAUDE.md](CLAUDE.md#session-routine)).

### First run

```bash
git clone https://github.com/techaust/shakti_prime.git
cd shakti_prime
docker compose up -d --wait     # Supabase's Postgres 17 on 127.0.0.1:54322
cp .env.example .env            # local values and Cloudflare's Turnstile test keys
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm --filter web invite-executive -- --email you@example.com --name "Your name"
pnpm --filter web dev           # http://localhost:3000
```

The invite prints a set-password link for the first Executive (add `--force` when the test suites have already made Executive users). Locally, emails are printed to the terminal instead of being sent, and with no Upstash values an in-memory store is used.

## Commands

| Command                                                 | What it does                                               |
| ------------------------------------------------------- | ---------------------------------------------------------- |
| `pnpm --filter web dev`                                 | The web app locally                                        |
| `pnpm lint` / `pnpm format:check`                       | ESLint (warnings fail) / Prettier check                    |
| `pnpm typecheck`                                        | Type-checks every workspace                                |
| `pnpm test`                                             | Unit tests of every workspace                              |
| `pnpm test:security`                                    | The security suite and command tests on the local Postgres |
| `pnpm build`                                            | Production build                                           |
| `pnpm copy-lint`                                        | Checks every word on screen against the writing rules      |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:seed` | Write a migration / apply them / seed (safe to re-run)     |

<details>
<summary>Every command</summary>

| Command                                            | What it does                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                        | ESLint over the whole repo, warnings fail, in seven parts (`tools/lint/run.mjs`)                                                                                                                                                                                                                   |
| `pnpm format:check`                                | Prettier check                                                                                                                                                                                                                                                                                     |
| `pnpm typecheck`                                   | `tsc --noEmit` per workspace                                                                                                                                                                                                                                                                       |
| `pnpm test`                                        | Unit tests (Vitest) per workspace                                                                                                                                                                                                                                                                  |
| `pnpm test:security`                               | Security suite and command tests against real Postgres                                                                                                                                                                                                                                             |
| `pnpm test:e2e`                                    | Builds, then the end-to-end journeys (`pnpm --filter web e2e`) through Turbo, never cached                                                                                                                                                                                                         |
| `pnpm --filter web e2e`                            | After `pnpm build`: seeds, then the Playwright journeys with axe against the production build (`docs/09-testing.md` §5)                                                                                                                                                                            |
| `pnpm --filter web e2e:snap`                       | The same journeys with the screenshot comparisons, in the Linux Playwright image (`-- --update-snapshots` makes the baselines)                                                                                                                                                                     |
| `pnpm --filter web e2e:seed`                       | Seeds the people and rows the journeys use (set-password links are single-use, so seed again before a rerun)                                                                                                                                                                                       |
| `pnpm copy-lint`                                   | Banned words, placeholder text, exclamation marks, Devanagari and the length limits of buttons and titles in the catalogue                                                                                                                                                                         |
| `pnpm db:generate`                                 | Drizzle migration from the schema                                                                                                                                                                                                                                                                  |
| `pnpm db:migrate`                                  | Apply migrations to the database of `.env` (add `--rotate-passwords` to set the role passwords again; a hosted database only through the migrate workflow, [DEPLOY §5](docs/runbooks/deploy.md#5-rotating-a-secret))                                                                               |
| `pnpm db:seed`                                     | Seed org and reference data; safe to re-run                                                                                                                                                                                                                                                        |
| `pnpm db:verify`                                   | Check applied migrations against the journal hashes                                                                                                                                                                                                                                                |
| `pnpm coverage`                                    | Unit test coverage summary per workspace (report only)                                                                                                                                                                                                                                             |
| `pnpm build`                                       | Production build of the workspaces with a build step (`web`, `@shakti/tokens`)                                                                                                                                                                                                                     |
| `pnpm --filter web js-budget`                      | After `pnpm build`: first-load JavaScript per page against `apps/web/js-budget.json`                                                                                                                                                                                                               |
| `pnpm format`                                      | Prettier write                                                                                                                                                                                                                                                                                     |
| `pnpm --filter web dev`                            | Run the web app locally                                                                                                                                                                                                                                                                            |
| `pnpm --filter web start`                          | After `pnpm build`: serve the production build; with `BOS_ENVIRONMENT=local` it runs as a local production run (the journeys and Lighthouse)                                                                                                                                                       |
| `pnpm db:docs`                                     | Regenerate the ERD, the data dictionary and the event catalogue in `docs/data`                                                                                                                                                                                                                     |
| `pnpm --filter @shakti/domain machines:docs`       | Regenerate the state-machine specifications in `docs/state-machines`                                                                                                                                                                                                                               |
| `pnpm --filter @shakti/tokens build`               | Regenerate the token CSS and the app icon from `packages/tokens/src`                                                                                                                                                                                                                               |
| `pnpm spike:print`                                 | Print spike: A4 PDFs and QR label sheets with headless Chromium (`docs/04-architecture-appendix/print.md`)                                                                                                                                                                                         |
| `pnpm spike:ocr`                                   | OCR masking spike on document photos (`docs/04-architecture-appendix/ocr.md`)                                                                                                                                                                                                                      |
| `pnpm spike:import`                                | Import scale spike: 50,000 lead rows uploaded, previewed and committed (`docs/04-architecture-appendix/import-scale.md`)                                                                                                                                                                           |
| `pnpm spike:lists`                                 | List, board, search and Activity log latency at 50,000 leads (`docs/04-architecture-appendix/lists.md`)                                                                                                                                                                                            |
| `pnpm spike:account360`                            | Account 360, timeline and customers list latency (PRD CRM-07, `docs/04-architecture-appendix/account360.md`)                                                                                                                                                                                       |
| `pnpm spike:calling`                               | Cold Caller queue and team view latency at 2,000 leads a caller (PRD TEL-01, `docs/04-architecture-appendix/calling.md`)                                                                                                                                                                           |
| `pnpm --filter @shakti/domain spike:catalogue`     | Query plans of the catalogue grid and the price change log at 5,000 items                                                                                                                                                                                                                          |
| `pnpm --filter @shakti/domain spike:quotes`        | Query plans of the quote list, its search, Account 360's quotes and the board cards at 20,000 quotes                                                                                                                                                                                               |
| `pnpm --filter @shakti/domain spike:notifications` | Query plans of the notification centre, the bell's count and the notification scan at 200,000 notices                                                                                                                                                                                              |
| `pnpm --filter web spike:exotel`                   | Exotel click-to-dial spike (`docs/04-architecture-appendix/exotel.md`)                                                                                                                                                                                                                             |
| `pnpm --filter web spike:whatsapp`                 | WhatsApp sandbox send and receive spike (`docs/04-architecture-appendix/whatsapp.md`)                                                                                                                                                                                                              |
| `pnpm --filter web spike:voice`                    | Speech latency and pronunciation spike (`docs/04-architecture-appendix/voice.md`)                                                                                                                                                                                                                  |
| `pnpm --filter web realtime-spike`                 | Realtime spike against a hosted Supabase project (`docs/04-architecture-appendix/realtime.md`)                                                                                                                                                                                                     |
| `pnpm --silent --filter web realtime-keys`         | Print a new ES256 signing key for Realtime tokens (`docs/runbooks/deploy.md`)                                                                                                                                                                                                                      |
| `pnpm --filter web qstash-schedule`                | Create or update the five schedules: the outbox publisher each minute, the file upload sweep each hour, the lead rescoring, the duplicate scan and the quote expiry each night                                                                                                                     |
| `pnpm --filter web invite-executive`               | Print a set-password link for the first Executive                                                                                                                                                                                                                                                  |
| `pnpm --filter @shakti/domain eval:<agent>`        | An agent's eval and injection sets against the live model (`triage`, `copilot`, `concierge`, `sizing`, `orchestrator`, `chief`; Voice Command's is `pnpm --filter @shakti/voice-agent eval:command`); needs `ANTHROPIC_API_KEY`, and `agent-evals.yml` runs them nightly (`docs/09-testing.md` §6) |

</details>

## Testing

- **The security suite** runs on real Postgres: every table's row-level security for each role and company, every command's denied, wrong-company and happy paths, and the AI agents' refusals.
- **Unit tests** (Vitest) cover the domain, the tax engine, the calculators, the contracts and each app.
- **Journeys** (Playwright with axe) run against the production build in three projects (desktop light, desktop dark and phone), with Linux screenshot baselines.
- **Budgets:** the first-load JavaScript of each page, and Lighthouse on the main pages.
- **Copy lint** fails any banned word, placeholder text or over-long label.

How to run everything, one file or one case: [docs/09-testing.md §7](docs/09-testing.md#7-running-tests-locally).

## Continuous integration and deployment

```mermaid
flowchart LR
  pr[Pull request] --> ci["CI: secret scan, advisories, lint, types,<br/>unit tests, security suite, build,<br/>journeys, Lighthouse, field app build"]
  ci -- green --> merge[Merges itself into main]
  merge --> release["Release to production<br/>(started and approved by the owner)"]
```

- **`main` is protected:** every change arrives through a pull request whose required checks passed, with no force-push or deletion.
- **CI** ([ci.yml](.github/workflows/ci.yml)) scans the full git history for secrets with gitleaks, audits the dependencies, and runs every check above ([docs/09-testing.md §6](docs/09-testing.md#6-what-ci-runs)).
- **Merging:** a green pull request merges itself ([automerge.yml](.github/workflows/automerge.yml)); the `hold` label stops it, and a change to the checks themselves waits for the owner's `checks-ok`.
- **Production** ([release.yml](.github/workflows/release.yml)) runs only when the owner starts it and approves the `production` environment. It builds, migrates the database, then deploys to Amplify and waits for the health checks ([DEPLOY](docs/runbooks/deploy.md)).
- **Supply chain:** GitHub Actions are pinned by commit SHA, and Dependabot proposes grouped updates.

## Security

Please report a vulnerability privately, as [SECURITY.md](.github/SECURITY.md) explains; don't open a public issue.

The threat model, sign-in, the permission catalogue, data protection, AI and telecom compliance are in [docs/07-security.md](docs/07-security.md).

## Documentation

| Document                                          | What it covers                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| [00 Start here](docs/00-start-here.md)            | What each document is for, and the order to read them in                    |
| [01 Blueprint](docs/01-blueprint.md)              | Scope, stack, data model and phase order: the source of truth               |
| [02 Requirements](docs/02-prd.md)                 | Every requirement, with its ID and acceptance criteria                      |
| [03 Roadmap](docs/03-roadmap.md)                  | The phases and their exit gates                                             |
| [04 Architecture](docs/04-architecture.md)        | Runtime parts, the command layer, events and integrations                   |
| [05 Database](docs/05-database.md)                | Schema, row-level security, migrations and backups                          |
| [06 API](docs/06-api.md)                          | The `/api/v1` conventions and endpoints                                     |
| [07 Security](docs/07-security.md)                | Threat model, sign-in, permissions, data protection                         |
| [08 Design system](docs/08-design-system.md)      | Tokens, components and the writing rules                                    |
| [09 Testing](docs/09-testing.md)                  | Test layers and what CI runs                                                |
| [10 Status](docs/10-status.md)                    | Where things stand today                                                    |
| [11 Decisions](docs/11-decisions.md)              | Every decision, who made it and where it is applied                         |
| [Runbooks](docs/runbooks/)                        | Deploy, incidents, slice integration and more                               |
| [ADRs](docs/adr/)                                 | Architecture decision records                                               |
| [CHANGELOG](CHANGELOG.md)                         | One entry per merged pull request                                           |
| [CLAUDE.md](CLAUDE.md) and [AGENTS.md](AGENTS.md) | Working rules for the maintainer and the AI assistants that build with them |

## Contributing

This is the Shakti group's own business system, built and maintained by TecHaust Technologies, so outside pull requests aren't accepted. [CONTRIBUTING.md](.github/CONTRIBUTING.md) explains how changes are made and what each one must pass, and everyone taking part follows the [code of conduct](.github/CODE_OF_CONDUCT.md). For anything else, see [SUPPORT.md](.github/SUPPORT.md).

## Licence

Copyright © 2026 TecHaust Technologies. All rights reserved.

The code is published to be read. Using, copying, changing or redistributing it needs TecHaust's written permission. Third-party components (fonts, icon outlines, packages) keep their own licences. See [LICENSE](LICENSE).
