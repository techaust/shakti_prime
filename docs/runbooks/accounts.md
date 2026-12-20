# Accounts and services

**Nothing is deployed yet** ([DECISIONS](../11-decisions.md), 17-12-2026 and 19-12-2026): every project, database, queue, bucket and stack of the previous stack is deleted, the new deployment is stack A ([the design](../03-roadmap-appendix/new-deployment.md)), and no account of it is opened before the owner's go-ahead, the trial (ND5) first. This page is the one record of what is left in each account; other documents link here rather than repeat it. Checked on 17-12-2026 in each service's own console, except where a row says otherwise.

Every account is held in the group's name, and the owner has full access to each (workshop ACC-2, [client actions](../13-client-packs/client-actions.md) item 13; [DECISIONS](../11-decisions.md), 15-10-2026). Secrets for these services never go in the repository or a chat; [DEPLOY](deploy.md) says where each one is set and how it is rotated.

## Production's stack and monthly budget
**Chosen on 19-12-2026: stack A** ([DECISIONS](../11-decisions.md)). No account of it is opened yet: each is opened on the owner's go-ahead, the trial first ([design §5](../03-roadmap-appendix/new-deployment.md#5-the-trial-nd5)), and recorded here by the owner once open. Prices are list prices at ₹88 a dollar, read on 11-12-2026 except Amplify's (19-12-2026); calls, WhatsApp messages and voice are paid by use and are outside it.

| # | Service | What it does | Plan and settings | A month |
|---|---|---|---|---|
| 1 | AWS Amplify Hosting | The web app and the worker routes, in Mumbai | Basic ($0) until go-live; Pro ($20) before the group's staff use it, with overage on and a $10 cap; production deployed from the CLI by a release only, preview by the owner from the PC | ₹0 until go-live, then about ₹1,760 (at most ₹2,640) |
| 2 | AWS Secrets Manager | The secrets beyond Amplify's 4 KB limit on variables, loaded when the app starts | One secret | about ₹40 |
| 3 | Supabase | Postgres with row-level security; Realtime for the call screen | Pro, Mumbai, Micro compute until go-live and Small (2 GB) from it; daily backups kept 7 days; no point-in-time recovery | about ₹2,640 to ₹2,900 |
| 4 | Upstash Redis | Sign-in lockouts, rate limits, event claims | Pay as you go, Mumbai, with a monthly budget limit | about ₹180 to ₹530 |
| 5 | Upstash QStash | Outbox events to the workers; the schedules | Pay as you go | about ₹260 to ₹530 |
| 6 | AWS S3, GuardDuty, KMS | Customer files, the malware scan of every upload, the keys of files and bank details | As in `infra/aws/files.yaml` | about ₹450 to ₹870 |
| 7 | AWS SES | Sign-in, invitation and alert mail | `shaktiprime.com`, production access | about ₹40 |
| 8 | AWS S3 and CodeBuild (backup) | A copy of the database outside Supabase | Every 6 hours, kept about 24 hours | about ₹200 to ₹350 |
| 9 | Cloudflare | DNS, Turnstile | Free; the site's records point at Amplify, with an AWS certificate | ₹0 |
| 10 | Sentry | Errors, the uptime and job checks | Free (Developer) | ₹0 |
| 11 | Anthropic and Voyage | The agents, Ask and knowledge search | As in the plan of 11-12-2026 below | about ₹1,500 to ₹2,000 |
| | **Total** | | | **about ₹5,600 to ₹7,000 before AI; ₹7,100 to ₹9,000 with it** |

Weighed and not chosen: Vercel (its billing), one EC2 server in Mumbai (the fallback if the Amplify trial fails: about ₹1,000 more a month, and the owner patches it), Cloudflare Workers (password hashing, PDF printing and OCR would need porting), Amplify's own Postgres (not known to allow the login roles, `pg_cron` or `pgvector`) and one self-run server.

**The previous plan, for comparison:** the stack the owner settled on 11-12-2026 and replaced on 17-12-2026 ([DECISIONS](../11-decisions.md)). Prices are list prices read on 11-12-2026 at ₹88 a dollar; calls, WhatsApp messages and voice are paid by use and are outside it.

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
Kept, and needed by the next deployment:

| Service | What exists | Plan | Used for | Bill and settings |
|---|---|---|---|---|
| GitHub | Repository `techaust/shakti_prime`, public while development continues; the branch ruleset `main`; the environment `production` (the owner as required reviewer, branch `main` only). The `_DEV` and `_STAGING` repository secrets and the environment's secrets still exist and open nothing, since what they named is deleted, and no workflow reads them; deleting them is the owner's ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 4 a) | Free ([ADR 0017](../adr/0017-github-free-plan-trimmed-ci.md)); GitHub Pro from the moment the repository is made private, or the environments and the branch rule stop applying | Code, CI and the merge-on-green workflow | github.com → Settings → Billing and plans |
| Domain and DNS | `shaktiprime.com` on Cloudflare, paid to 23-09-2027; its six mail records for SES (DKIM, MAIL FROM, DMARC). No record points at a website | Cloudflare Free, and the yearly registration | The next deployment's address, and mail sending | dash.cloudflare.com → `shaktiprime.com` |
| Amazon SES | In AWS account 199476069348, region `ap-south-1`: the verified identity `shaktiprime.com`, with production access. Nothing can send until an environment's execution role is made by `infra/aws/app.yaml` | Paid by use; nothing is sent | Sign-in, invitation and alert mail, once there is a deployment | console.aws.amazon.com → Billing and Cost Management |
| Claude Code and Context7 | The owner's own accounts | Claude Code on the owner's claude.ai Team plan, which also holds the shared pages for the client (the checklist); Context7 on its own plan | Building the system; not part of the running product | — |

Emptied, with the account still open:

| Service | What is left | Still to do |
|---|---|---|
| Vercel | The team *Shakti Prime* with no projects, on Pro | Pro cannot be cancelled while an invoice is unpaid; Vercel's billing support has the case. Then the team goes to the free plan. The team is not deleted before that |
| Supabase | The organisation *Shakti Prime* on the Free plan, with no projects, kept for its credit | Nothing |
| Upstash | No Redis database, and no QStash schedule, URL group or message | Nothing but the last bill for past use |
| AWS, besides SES | Every stack, bucket, secret, log group, malware scan plan and IAM user is deleted; six KMS keys delete themselves about 24-12-2026 | Nothing |
| Cloudflare Turnstile | No widget | Nothing |
| Sentry | The organisation `shakti-supreme` on the free Developer plan, with the project `shakti-prime-web` (read from its mail, not opened on 17-12-2026) | Nothing is billed; the project can serve the next deployment or be deleted |
| Anthropic (Claude API) and Voyage | The owner's keys, left out of the clean-up and not checked | The owner revokes the keys made for dev, staging and production |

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
