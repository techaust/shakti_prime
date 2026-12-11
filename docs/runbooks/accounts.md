# Accounts and services

Every outside service the system uses: what exists, on which plan and in which region, what it is for, where its bill is seen, and what changes before production. This page is the one record of the hosted inventory; other documents link here rather than repeat it. Updated 15-10-2026 from the services' read-only pages and the owner's account work; the state of each hosted environment (migrations, schedules, files stacks) is in [STATUS](../10-status.md#hosted-environments), so this page holds only what each service is. A cell marked *confirm* is one only the account holder can see, and it names where the holder reads it. Monthly amounts are read from each billing page, never estimated here; the commercial estimate is BLUEPRINT §13.

Every account is held in the group's name, and the owner has full access to each (workshop ACC-2, [client actions](../13-client-packs/client-actions.md) item 13; [DECISIONS](../11-decisions.md), 15-10-2026). Secrets for these services never go in the repository or a chat; [DEPLOY](deploy.md) says where each one is set and how it is rotated.

## Production's stack and monthly budget
The owner's decisions of 11-12-2026 ([DECISIONS](../11-decisions.md)): production runs on these services only, for about ₹7,000 to ₹8,000 a month at ₹88 a dollar; there are no dev or staging environments, and every account is emptied and production set up afresh. Calls, WhatsApp messages and voice are paid by use and are outside it. The table under *In use* below describes the accounts before that cleanup. Prices are list prices read on 11-12-2026, to confirm on each vendor's page.

| # | Service | What it does | Plan and settings | A month |
|---|---|---|---|---|
| 1 | Vercel | The web app, functions in `bom1` | Pro, one seat, usage inside the $20 credit; one project, production, which builds only a release (`apps/web/scripts/vercel-ignore.ts`) | about ₹1,760 |
| 2 | Supabase | Postgres with row-level security; Realtime for the call screen | Pro with Small compute (2 GB); Supabase's daily backups kept 7 days; no point-in-time recovery | about ₹2,640 to ₹2,900 |
| 3 | Upstash Redis | Sign-in lockouts, rate limits, event claims | Pay as you go, Mumbai, with a monthly budget limit | about ₹180 to ₹530 |
| 4 | Upstash QStash | Outbox events to the workers; the schedules | Pay as you go | about ₹260 to ₹530 |
| 5 | AWS S3 (files) | Customer documents and photos | A replaced or deleted file's earlier version kept 7 days (`infra/aws/files.yaml`) | about ₹90 to ₹260 |
| 6 | AWS GuardDuty | The malware scan of every upload | Malware Protection for S3 | about ₹180 to ₹350 |
| 7 | AWS KMS | The keys of files, bank details and backups | Two keys | about ₹180 to ₹260 |
| 8 | AWS SES | Sign-in, invitation and alert mail | `shaktiprime.com`, production access | about ₹40 |
| 9 | AWS S3 and CodeBuild (backup) | A copy of the database outside Supabase | Once a day at 00:23 UTC, kept about 24 hours (`infra/aws/backups.yaml`) | about ₹130 to ₹180 |
| 10 | Cloudflare | DNS, HTTPS, Turnstile | Free | ₹0 |
| 11 | Sentry | Errors, the uptime and job checks | Free (Developer) | ₹0 |
| 12 | Anthropic and Voyage | The agents, Ask and knowledge search | The busy agents (Triage, Concierge, the Co-pilot's summaries) on Haiku 5.5, the rest on Sonnet 5.5; daily caps that add up to ₹55 to ₹65 | about ₹1,500 to ₹2,000 |
| | **Total** | | | **about ₹7,000 to ₹8,000** |

## In use

| Service | What exists | Plan | Used for | Bill and settings | Before production |
|---|---|---|---|---|---|
| GitHub | Repository `techaust/shakti_prime`, public while development continues; the environment `production` (the owner as required reviewer, branch `main` only), the branch ruleset `main`, and the lead's fine-grained token without write access to *Administration*, *Deployments* and *Environments* ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 4) | Free: free minutes, environments and branch rules while public ([ADR 0017](../adr/0017-github-free-plan-trimmed-ci.md)) | Code, CI, the merge-on-green, migrate and release workflows, the repository secrets of dev and staging, the environment's secrets of production (no backup credential) | github.com → Settings → Billing and plans | GitHub Pro from the moment the repository is made private, or the environments and the branch rule stop applying (the audit ([2026-09-audit](../14-reviews/2026-09-audit.md)) M45) |
| Vercel | Team *Shakti Prime* (`shakti-prime`); projects `shakti-prime-dev`, `shakti-prime-staging` and `shakti-prime-production` (domain `shaktiprime.com`), functions in `bom1` | Pro, with a $50 spend limit | Hosting the web app; deploys `main` to dev and staging; production only through a release the owner approves (`apps/web/scripts/vercel-ignore.ts`, the deploy hook in GitHub's `production` environment) | vercel.com → team → Settings → Billing | The production project's variables and its first release |
| Supabase | Organisation *Shakti Prime*; projects `shakti-prime-dev`, `shakti-prime-staging` and `shakti-prime-production` (ref `ifnoytyhnedgiyhxxhhu`) in Mumbai (`ap-south-1`), Postgres 17 | Pro; production on Micro compute, without point-in-time recovery | The database, row-level security, pg_cron | supabase.com → organisation → Billing | Production's first migration through a release, then its daily backup to S3 ([DATABASE §10](../05-database.md#10-backups-and-recovery)) |
| Upstash Redis | `shakti-prime-dev`, `shakti-prime-staging` and `shakti-prime-production`, primary region Mumbai, eviction off | Pay as You Go | Rate limits, sign-in lockouts, short-lived keys | console.upstash.com → Redis → the database → Usage | Production's values in Vercel |
| Upstash QStash | One QStash account, EU region, serving every environment; schedules on dev and staging ([STATUS](../10-status.md#hosted-environments)); URL groups `evt-<type>` made by the publisher | Pay as You Go | Delivering outbox events to the workers | console.upstash.com → QStash → Usage | Production's eight schedules after its first release ([DEPLOY §2](deploy.md#2-every-deploy) step 6) and its signing keys |
| Cloudflare Turnstile | Widgets for the dev and staging hostnames and for `shaktiprime.com` | Free | The robot check on sign-in and forgotten password | dash.cloudflare.com → Turnstile | Production's keys in Vercel |
| Sentry | Organisation `shakti-supreme` (US region, the group's existing organisation), project `shakti-prime-web` with its privacy settings on, the alert "Message queue failing (outbox)" | Free (Developer): 5,000 errors a month, one cron monitor, one uptime monitor | Error reports with personal data removed ([ADR 0015](../adr/0015-sentry-us-region-scrubbed.md)) | shakti-supreme.sentry.io → Settings → Subscription | The cron monitor `outbox-publish` and the uptime monitor on production after its first release (dev and staging send one error in five; [DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8) |
| AWS | Account 199476069348, region `ap-south-1`, serving every environment; the read-only IAM user `claude-shakti` for the development tools; the files stack of dev and staging (`infra/aws/files.yaml`: bucket, KMS key, malware scan, one app user); the SES domain identity `shaktiprime.com`, verified, with production access; a $25 monthly cost budget | *confirm*: console.aws.amazon.com → Billing and Cost Management → Bills | File storage, field encryption, mail through Amazon SES, and production's database copies (`infra/aws/backups.yaml`: the bucket, the CodeBuild project on its EventBridge schedule, and the Secrets Manager secret with the backup login's address; about $4 a month: four builds a day of a few minutes, the secret and the storage) | console.aws.amazon.com → Billing and Cost Management | The production files stack `shakti-prime-production-files` and the backup stack `shakti-prime-production-backups` ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 9) |
| Claude Code and Context7 | The owner's own accounts | Claude Code on the owner's claude.ai Team plan with a Premium seat, which also holds the shared pages for the client (the checklist); Context7 on its own plan | Building the system; not part of the running product | — | Nothing |
| Domain and DNS | `shaktiprime.com` on Cloudflare: the `A` records for Vercel and the SES records (DKIM, MAIL FROM, DMARC), all DNS only | The group's registration | The site address and mail sending | dash.cloudflare.com → `shaktiprime.com` | Nothing |
| Anthropic (Claude API) and Voyage | Keys for dev, staging and production, each environment its own; dev and staging agents limited to ₹100 a day each | Prepaid, with a spend limit on each Anthropic workspace | Agents, document reading, embeddings | console.anthropic.com and dash.voyageai.com → Billing | Production's daily limits on Admin › Agents after the first release |

## Planned, not yet opened

| Service | Phase | Used for | Who opens it |
|---|---|---|---|
| Browser push keys (VAPID) | 1 (N1) | Notifications | Made by a script; no account |
| Exotel, DLT registration | 2 | Calling with 140 and 160 series numbers | The group ([client actions](../13-client-packs/client-actions.md) items 13 and 17) |
| Meta (WhatsApp Business) | 2 | Customer messages and quote acceptance | The group (item 18) |
| LiveKit Cloud and a speech vendor | 2 | The voice assistant | The group, after the voice spike |
| Expo (EAS) and Google Play | 4 | The field app | The group |
| Tally connector machine | 5 | Reading Tally | The group's Accounts team |

The vendor quote requests for these are in [vendor-quotes](../13-client-packs/vendor-quotes.md).
