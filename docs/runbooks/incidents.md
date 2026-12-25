# Incidents: what to do when something goes wrong

**Nothing is deployed yet** ([DECISIONS](../11-decisions.md), 19-12-2026: stack A; [STATUS](../10-status.md#hosted-environments)): a section about a site, its database, its jobs or its channels applies once [the new deployment](../03-roadmap-appendix/new-deployment.md) exists; what concerns GitHub alone (§33, the agents' live check) applies now. Where the Amplify console's exact labels are not known before the trial, a step says the trial records them (ND5).

Plain steps for the owner or the developer on duty, one section per kind of trouble. Each step names the screen or the page to open. How an environment is set up is in [DEPLOY](deploy.md). Nothing here changes a hosted environment without the owner's go-ahead.

**Who to tell.** When a step does not clear the trouble, or before anything is changed by hand, the owner tells the developer (Techaust) by phone or message with:
- the site's address and the time it started, in IST;
- the first red line: of the failed run, the deployment log, the Sentry alert or the page that failed, copied as it is, with its request id when it has one;
- what was being done at the time, and what has been tried.

Never send a password, key or secret value; a screenshot of a settings page is checked for them first.

**The Phase 2 channels** (sections 12 to 18): WhatsApp, Exotel, LiveKit, the speech service and the Phase 2 agents run on preview with sandbox accounts until the final phase; production has none of their settings, so its screens say the channel is not set up ([phase 2 design §2](../03-roadmap-appendix/phase2.md#2-decisions-for-the-owner), question 13). The Sentry alerts these sections name (`webhooks.failing`, `webhooks.backlog`, `whatsapp.quality_low`, `whatsapp.budget_high`, `ai.spend_high`, `ai.provider_failing`, `voice.spend_high`) email the owner like the alerts of §2 and §11, with counts and ids only.

**The field work** (sections 19 to 23): the field app (Shakti Field, on the engineers' Android phones), the visit schedule and the projects' documents and subsidy steps ([phase 4 design](../03-roadmap-appendix/phase4.md)). The app is built and installed on phones in the final phase ([exit-gate-actions §9](../13-client-packs/exit-gate-actions.md)); until then these sections serve the pilot. The Sentry alerts they name (`field.sync_failing`, `field.uploads_pending`, `projects.reminders_failing`) email the owner through the fifth alert rule (`Phase 4 alerts`) of [DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8, with counts, ids and company codes only; a phone is named by its record's id, never by its owner or number.

**Stock** (sections 24 to 30): the Sentry alerts these sections name (`stock.eway_lapsed`, `stock.reservations_lapsing`, `stock.backorder_old`, `stock.ledger_mismatch`) come from the hourly jobs check, at most once a day per company, with company codes, counts and ages only, and email the owner like those of §11 ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8).

**The agents acting on their own** (sections 31 to 33): from Phase 6 an Executive may sign off one kind of an agent's action in one company to run without waiting for approval (Automatic, [phase 6 design §5](../03-roadmap-appendix/phase6.md#5-slices-in-detail)). The Sentry alerts these sections name (`agents.demoted`, `agents.eval_failed`) email the owner through the rule *Agent alerts* ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8), with ids and codes only.

**The Tally connector** (sections 34 to 40): the connector reads Tally on the office computer and sends its records here; it never changes Tally. Until the final phase it runs only on the developer's machines against a stand-in Tally, so these sections are rehearsed, not yet used. The Sentry alerts they name (`tally.connector.silent`, `tally.connector.rows_held`, `tally.connector.backlog`, `tally.connector.went_back`, `finance.recon.queue_old`, `finance.reminders.failing`) email the owner through the seventh alert rule (`Phase 5 alerts`) of [DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8, with counts, ids and company codes only. Two of them have no section of their own: `finance.recon.queue_old` (once a day per company) says a record from Tally has waited 3 days or more under **Money › Tally work** › **To match**, so Accounts match or check what waits there (§37 for the screen); `finance.reminders.failing` names a company whose payment reminders failed in the day's run at 09:30, and the developer reads why in the app's log (`finance.reminder_failed`, with the payment's id); each failed reminder is tried again the next day, and a whole run that fails is `job.failing` (§11).

## Contents
1. [The site is down](#1-the-site-is-down)
2. [Updates are stuck or failing](#2-updates-are-stuck-or-failing)
3. [A migration failed](#3-a-migration-failed)
4. [Roll back a bad deploy](#4-roll-back-a-bad-deploy)
5. [A secret leaked](#5-a-secret-leaked)
6. [Restore from a backup](#6-restore-from-a-backup)
7. [A paused Supabase project](#7-a-paused-supabase-project)
8. [The AI service is down or an agent has stopped](#8-the-ai-service-is-down-or-an-agent-has-stopped)
9. [CI jobs do not start](#9-ci-jobs-do-not-start)
10. [Trouble on the owner's PC](#10-trouble-on-the-owners-pc)
11. [A scheduled job failed or stopped](#11-a-scheduled-job-failed-or-stopped)
12. [Calling from the screen is down](#12-calling-from-the-screen-is-down)
13. [A WhatsApp template was turned down](#13-a-whatsapp-template-was-turned-down)
14. [The WhatsApp messaging limit is reached](#14-the-whatsapp-messaging-limit-is-reached)
15. [Exotel is down](#15-exotel-is-down)
16. [LiveKit is down: type instead of talking](#16-livekit-is-down-type-instead-of-talking)
17. [The speech service is down](#17-the-speech-service-is-down)
18. [The AI provider is down: people take the chats](#18-the-ai-provider-is-down-people-take-the-chats)
19. [A field phone is lost or stolen](#19-a-field-phone-is-lost-or-stolen)
20. [A phone's work is not reaching the office](#20-a-phones-work-is-not-reaching-the-office)
21. [The electricity company returned a subsidy step](#21-the-electricity-company-returned-a-subsidy-step)
22. [A customer's document was filed wrongly](#22-a-customers-document-was-filed-wrongly)
23. [A visit was missed](#23-a-visit-was-missed)
24. [A stock difference found outside a count](#24-a-stock-difference-found-outside-a-count)
25. [An e-way bill lapsed on the road](#25-an-e-way-bill-lapsed-on-the-road)
26. [Goods received wrongly](#26-goods-received-wrongly)
27. [The label printer is down](#27-the-label-printer-is-down)
28. [The e-way bill portal is down](#28-the-e-way-bill-portal-is-down)
29. [The ledger check found a difference](#29-the-ledger-check-found-a-difference)
30. [Holds lapsing in bulk, and orders waiting too long](#30-holds-lapsing-in-bulk-and-orders-waiting-too-long)
31. [An agent is doing the wrong thing: stop it](#31-an-agent-is-doing-the-wrong-thing-stop-it)
32. [An action went back to approval, or a sign-off was wrong](#32-an-action-went-back-to-approval-or-a-sign-off-was-wrong)
33. [The agents' live check failed](#33-the-agents-live-check-failed)
34. [The Tally connector has stopped](#34-the-tally-connector-has-stopped)
35. [A voucher was deleted in Tally](#35-a-voucher-was-deleted-in-tally)
36. [A daily Tally check waits for Accounts](#36-a-daily-tally-check-waits-for-accounts)
37. [A record was linked to the wrong order](#37-a-record-was-linked-to-the-wrong-order)
38. [A Tally connector's key leaked](#38-a-tally-connectors-key-leaked)
39. [The month-end stock check differs from Tally](#39-the-month-end-stock-check-differs-from-tally)
40. [Tally was restored from a backup](#40-tally-was-restored-from-a-backup)
41. [No Executive can manage a company's people](#41-no-executive-can-manage-a-companys-people)

## 1. The site is down
1. Open `<site>/api/v1/health`. A 200 means the app is running; no answer means the deployment itself is down (go to step 3).
2. Open `<site>/api/v1/health/ready`. A 200 with `status: ok` means every dependency answers. A 503 means one is down: the database, the reader pool the screens read through (when `DATABASE_URL_READER` is set; most often its password no longer matches after a rotation), the auth database, the key-value store (Upstash Redis), the configuration, the outbox (an update has waited more than five minutes past its time, so the publisher is not running), or the Realtime channel policies (the spike-only send policy `bos_spike_self_send` exists on `realtime.messages`, left by a run of the [Realtime spike](../04-architecture-appendix/realtime.md#3-steps); drop it in the Supabase SQL editor with `drop policy bos_spike_self_send on realtime.messages;` and readiness answers 200 again). The page never names which. Sentry's uptime monitor on this address emails the owner when it fails ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8).
3. In the Amplify console, open the app `shakti-prime` › the environment (`preview` or `production`) › its deployments: the latest deployment must have succeeded. A failed deployment shows its log there; an instance that refuses to start names in its runtime log the secret it could not load (`loadHostedSecrets()`) or the missing or unsafe values (`productionConfigProblems()`, [DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 12).
4. In the environment's runtime log (CloudWatch Logs, opened from the Amplify console), search for `health.not_ready` with the request id the readiness page returned (header `x-request-id`): the line names the check that is down.
5. Check the provider of that check: the Supabase project's dashboard and status page for the database, the Upstash console for Redis and QStash, Cloudflare for Turnstile. A provider outage is waited out; a changed or expired value is fixed in the environment's plain variables or its secret ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 11), then the environment is deployed again ([DEPLOY §5](deploy.md#5-rotating-a-secret)). A database check down on a project of Supabase's Free plan (the trial's) is most often a paused project (§7).
6. When the deployment itself is at fault (it broke after a merge), roll it back (§4).

## 2. Updates are stuck or failing
Background updates (events) leave each change through the outbox and QStash. An Executive sees them on **Settings › Is everything working?** › **See the details** (`/admin/integrations`).
1. **Updates waiting to go out** lists what is waiting by kind. A count that keeps growing with an old *Waiting since* means the publisher is not running: check that the QStash schedule calls `<site>/api/v1/workers/outbox/publish` every minute (Upstash console › QStash › Schedules) and that `/api/v1/health/ready` answers 200.
2. **Delivery speed** › **Check delivery speed** sends one update through the system and times it. It should arrive within seconds; handing a lead over depends on it staying under 10 seconds.
3. **Held-back updates** lists updates held back after ten tries, or refused for good by the step that handles them, with *What went wrong*. Fix the cause first (a missing variable, a provider outage, a fault in a worker), then press **Send again** on each: the update goes back in the queue with its tries reset, and the replay is recorded in the Activity log. Only the Executive holds this permission (`integrations.dlq.replay`).
4. **Files waiting for their checks** lists uploads still unchecked after ten minutes; **Check files again** runs their checks from where each stopped ([files-setup §3](files-setup.md#3-put-the-values-in-the-environment)).
5. Sentry's alert rule *Message queue failing (outbox)* emails the owner when the publisher holds an update back (`outbox.dead_lettered`) or when a third sending round in a row fails to deliver anything it tried (`outbox.publisher_failing`). The alert carries counts and ids only; the page above shows the detail.

## 3. A migration failed
Migrations reach a hosted database only through GitHub › **Actions** › *Migrate a hosted database*, run from `main` ([DEPLOY §2](deploy.md#2-every-deploy)).
1. Open the failed run and read the first failing step:
   - *Only from main* or *Secrets present and for this project*: the run was started from another branch, a secret is missing, or the address names another Supabase project. Fix the secret in GitHub › Settings › Secrets and variables › Actions, then run again.
   - `pnpm db:migrate` (`pnpm db:migrate --rotate-passwords` on a rotation run, [DEPLOY §5](deploy.md#5-rotating-a-secret)): the database's own error is in the log. The migrator applies every pending migration in one transaction under an advisory lock, so a failure leaves the database as it was. A table lock held by live traffic for more than 10 seconds also stops it; run again at a quiet moment.
   - `pnpm db:verify`: a migration on disk is not applied exactly as written (a changed file, or one the journal skipped because its time is older than the last one applied).
   - *Seed*: the migrations are in; rerun the workflow with the same choice, since the seed is safe to repeat.
2. **Never edit a migration that a hosted database has applied.** A fix is a new migration after the last one, merged through a pull request, then the workflow is run again.
3. A migration that builds an index concurrently cannot run in the migrator's transaction: build the index by hand first ([DEPLOY §3](deploy.md#3-a-migration-that-builds-an-index-concurrently)).
4. After a successful run, check `/api/v1/health/ready` on the environment's site.

## 4. Roll back a bad deploy
1. **Roll back in Amplify:** the Amplify console › the app `shakti-prime` › the environment › its deployments, and the last deployment that worked deployed again (the console's labels, and how many earlier deployments it keeps, are written from the trial's record, ND5). Check that `/api/v1/health` names that deployment's commit and `/api/v1/health/ready` answers 200. The way back that always works is a pull request reverting the fault, merged into `main`, then deployed: a release for production, a deploy from the PC for preview ([DEPLOY §2](deploy.md#2-every-deploy) steps 3 and 10).
2. **Preview** changes only when the owner deploys it ([DEPLOY §2](deploy.md#2-every-deploy) step 3), so a rollback there stands until the next deploy, which carries the fix.
3. **Production** changes only by a release ([DEPLOY §2](deploy.md#2-every-deploy) step 10), so a rollback there stands until the next release, which carries the fix; the trial confirms that Amplify serves a release's deployment after a rollback. A release that stopped with *Production serves …, which no release approved* means a deployment no release asked for is live: the owner rolls it back as in step 1 at once, then tells the developer. When a release's deploy failed, production keeps serving the commit before it, on its migrated database: re-run the release's failed job within a day ([DEPLOY §2](deploy.md#2-every-deploy) step 10), and never deploy another commit to production by hand.
4. Migrations only go forward. Rolling the app back does not undo a migration, and the database stays where the release left it: the older code must run on it, which expand/contract allows ([DATABASE §8](../05-database.md#8-migrations) item 4). A schema fix is a new migration (§3), released like any other.

## 5. A secret leaked
Replace it at once, following [DEPLOY §5](deploy.md#5-rotating-a-secret) for the kind of secret. The app holds no AWS access key to replace: its AWS access is the environment's execution role ([ADR 0023](../adr/0023-secrets-manager-and-the-execution-role.md)). A secret committed to the repository stays in its history, which is never rewritten on GitHub: replace the secret, then add the scan's fingerprint of the old value to `.gitleaksignore` in a pull request. Never replace `BETTER_AUTH_SECRET` outright: follow SECURITY §10.

## 6. Restore from a backup
Production has two ways back ([DATABASE §10](../05-database.md#10-backups-and-recovery), with the recovery targets and the restore drill): the copy made every 6 hours and kept about 24 hours, the newest never older than about 7 hours, and Supabase Pro's daily backups of the project, kept 7 days (Supabase dashboard › Database › Backups), which Supabase restores over the same project. Restore a copy into a new scratch project first with `tools/ops/restore-drill.sh`, which checks its SHA-256 against its build's log line first and runs the drill's checks ([restore-drill](../04-architecture-appendix/restore-drill.md) *The owner's run on a scratch project*; with point-in-time recovery, if it is ever bought, Supabase restores production's chosen time into a new project and the script's `--pitr` checks it), and only then decide with the owner how to bring the data back: over production as DATABASE §10 *Putting a copy back over production* says, or, when the production project itself is lost, as *A restored project becomes production* says. The first local run (30-11-2026) restored and checked a copy of 167 tables' data in 22 s with only the four expected `pg_restore` errors; a production copy is larger and the scratch project is remote, so time each run against the 4-hour RTO, which counts to a working sign-in.
- **The copies stopped** (Sentry's `job.problem` with the job `database-backup`: `late`, `missing` or `failed`): open AWS › CodeBuild › `shakti-prime-production-backup` › **Build history** and the newest failed build's log. A line about the secret or its address means the backup login's password or address changed: run `tools/secrets/set-backup-login.ps1` again ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 9). No build for more than 6 hours means the schedule stopped: EventBridge › Rules › `shakti-prime-production-backup` must be *Enabled*. `failed` with builds succeeding means production's execution role `shakti-prime-app-production` cannot list the bucket (the backup stack's `AppListsCopiesPolicy`). Then **Start build**, and tell the developer if it fails twice.

## 7. A paused Supabase project
Supabase's Free plan pauses a project that has seen no activity for a while ([accounts](accounts.md#in-use)).
- **What fails while it is paused:** `/api/v1/health` still answers 200, but `/api/v1/health/ready` answers 503 (the database, the auth database and the outbox checks); nobody can sign in, every screen behind sign-in fails, the QStash schedule's calls to the publisher fail, and Sentry may report the errors. Nothing is lost: the data stays in the paused project.
1. Open supabase.com › organisation *Shakti Prime* › the project. A project on the organisation's Free plan (the trial's) pauses; a Pro project does not. A paused project says so on its page.
2. Press **Restore project** and wait until the dashboard shows the project as healthy (usually a few minutes).
3. Open `<site>/api/v1/health/ready`: it answers 200 with `status: ok`. Sign in once to confirm.
4. Nothing else is needed: the migrations, the roles and their passwords, and the scheduled jobs come back as they were, and the outbox delivers what waited on the next minute's run. Updates still listed as waiting after ten minutes are handled as in §2.
5. When the dashboard offers no restore, tell the developer (see *Who to tell*); never create a new project in its place without the owner's go-ahead.

## 8. The AI service is down or an agent has stopped
Agents file suggestions in the Agent Inbox, and act on their own only on the kinds of action an Executive has signed off in a company (§20); when they stop, nothing else stops, and people work their leads, projects and queues as before. An Executive or a General Manager sees each agent on **Settings › Assistants** (`/admin/agents`).
- **What it looks like:** no new suggestions arrive. On **Settings › Assistants** an agent shows **Stopped** (a kill switch), or its spending today has reached its daily limit (the company's or the group's, both apply), or the page says the AI service is not connected. In the environment's runtime log (CloudWatch Logs, opened from the Amplify console), `ai.breaker_opened` means the AI service failed five times in a minute and calls are paused for a minute.
1. A stopped agent: let it run again on **Settings › Assistants** if it was stopped by mistake; suggestions already in an inbox wait and can be approved once it runs.
2. A limit reached: the agent starts again at midnight India time; an Executive may raise the limit on **Settings › Assistants** if the day needs more.
3. The AI service failing: check the vendor's status page (Anthropic for Claude, Voyage for embeddings) and wait it out; the runs are recorded as unavailable and nothing is retried by hand.
4. When the service is up and the agent runs but still files nothing, tell the developer (see *Who to tell*).
5. The WhatsApp chats, the Co-pilot, Ask the Business and Talk to Shakti during a longer outage: §18.

## 9. CI jobs do not start
A run fails within seconds with no log, and a pull request does not merge. Open the failed job's check run: an annotation saying the job was not started because of payments or the spending limit means the month's Actions minutes are used up.
1. The owner sets an Actions budget in GitHub › Settings › Billing and plans, or the repository is public (its minutes are free), or the work waits for the monthly reset.
2. Then rerun the failed run: on GitHub open the repository › **Actions** › the failed run › **Re-run failed jobs** (or `gh run rerun <id>`); a merge-on-green run that failed this way is rerun the same way. A pull request whose CI ran on an older `main` is taken care of by the merge workflow, which takes `main` into its branch and tests it again; one that conflicts with `main` takes it by hand and is pushed again.

## 10. Trouble on the owner's PC
Slices are built and checked on the PC ([CLAUDE.md](../../CLAUDE.md)), which has 8 GB of memory and runs Docker Desktop for each slice's database. The lead session does the commands; the owner does the clicks below and tells the lead session what happened.
- **Docker Desktop is down.** The signs: the lead session says it cannot reach a database, or Docker Desktop's window shows *Engine stopped*.
  1. Click the Windows Start button, type `Docker Desktop` and open it.
  2. Wait until the bottom left of its window shows **Engine running** (a minute or two).
  3. Tell the lead session; it starts the slices' databases again and continues from the last commit.
- **The PC is out of memory.** The signs: the PC slows to a crawl, Docker Desktop stops by itself, a test run ends with *time out* or a browser container is killed.
  1. Tell the lead session at once; it stops the second builder and anything else heavy, and reruns the failed step alone.
  2. If the PC does not answer, close the extra windows (Docker Desktop, browsers) first, and wait for it to recover before clicking anything else.
  3. Work committed every 20 minutes survives; a builder that was stopped starts again from its last commit.
- **A builder has stalled.** The lead session reports it when a builder has made no commit and no file change for 20 minutes while no heavy command holds the lock. It stops that builder and starts a fresh one from the last commit with a precise list of what is left. Nothing is needed from the owner.
- **A stale heavy-command lock.** Heavy commands (whole-repository lint, typecheck, build, the security suite, journeys) wait their turn on a lock, the folder `.shakti-heavy.lock` in the Windows user folder. A lock left by a stopped agent clears itself after 90 minutes, when the next command asks for it. To clear it sooner, when the lead session says nothing is running:
  1. Open **File Explorer**, click the address bar, type `%USERPROFILE%` and press Enter.
  2. Turn on *View* › *Show* › *Hidden items* if no folder named `.shakti-heavy.lock` shows.
  3. Right-click `.shakti-heavy.lock` › **Delete**. Its file `owner` says which command held it, if the lead session asks.
  4. Leave the folder `.shakti-heavy.lock.queue` beside it alone: it holds the waiting commands' places in the queue.

## 11. A scheduled job failed or stopped
Two kinds of work run on a timer: the app's worker routes, which QStash calls (the file sweep, the nightly rescoring and duplicate search, the quote expiry, the notification scan and the jobs check), and the database's own jobs, which pg_cron runs (the partitions, the purges and the audit archive). Sentry's second alert rule ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 8) emails the owner about either.
1. **`job.failing`** names a worker route (`job`, the schedule's id without its environment) that failed three calls in a row. In Sentry, the issue named after the route's failure line (for example `sales.quote_expiry_failed`) holds the error with its request id; send it to the developer. Check in the Upstash console › QStash › Schedules that the schedule `<job>-<environment>` exists and calls the site's address.
2. **`job.problem`** names a database job (`job`) and what is wrong (`problem`): `failed` (its last run failed), `stuck` (its run has gone on past its time limit, and no new run starts until it ends), `late` (it has not run for its period and six hours), `paused` (it is switched off) or `missing` (the database no longer schedules it). **Settings › Is everything working?** › **See the details** shows each job's last run. Send the alert and the page to the developer, who reads the error in the app's log (`jobs.problem`, with the job and the database's message) and, after the owner's go-ahead, runs the job again in the project's SQL editor; a `missing` or `paused` job comes back with the migration that schedules it ([DEPLOY §2](deploy.md#2-every-deploy) step 5).
   - The job `database-backup` is production's database copy, not a pg_cron job: `late` (the newest copy is older than 7 hours), `missing` (no copy in two days) or `failed` (the copies cannot be listed); follow §6 *The copies stopped*.
3. **A failed `activities-partitions` month** needs care: once a month's rows have landed in the default partition, that month's partition cannot be made until the developer moves them out (DATABASE §7). Tell the developer the same day; nothing is lost meanwhile, the timeline only reads more slowly.
4. Each problem is told once per job and run, and again after a week while it lasts; a job that runs well again clears it by itself.

## 12. Calling from the screen is down
Calls placed from the screen go through Exotel ([phase 2 design §6.3](../03-roadmap-appendix/phase2.md#63-t3-click-to-dial-and-recordings)); when Exotel is down, people dial by hand as before and nothing is lost.
- **What it looks like:** pressing **Call** on the Cold Caller or Converting workspace says "The call could not be placed. Try again, or dial by hand and save the call." with a reference, or the call bar stays on **Placing the call** and no phone rings. In the environment's runtime log (CloudWatch Logs, opened from the Amplify console), `calls.dial.uncertain` names a call Exotel never answered by its id, and a refused call logs `action.failed` with `dialCall` and the reference the screen showed (that line also reaches Sentry); Exotel's status page shows the outage.
1. Callers keep working: **Show number** (`D`) on the same lead shows the number to dial on their own phone, and the outcome keys save the call as before. When the call bar still shows **Placing the call**, reload the page first, so the save is recorded as a call dialled by hand and not tied to the call that never rang.
2. A call Exotel refused is closed at once. A call Exotel never answered is closed as not gone through by the sweep that runs at 17 minutes past each hour, once an hour has passed since it was pressed (so one to two hours after), and a call left ringing or on the line after three hours the same way, so the lead's history stays right; nothing is done by hand.
3. When Exotel is back, **Call** works again at once; on a lead whose call bar still shows an open call, reload the page. If it still fails, tell the developer (see *Who to tell*) with the time and a request id. A longer outage, with incoming calls and recordings, is §15.

## 13. A WhatsApp template was turned down
Every message a company starts on WhatsApp outside a customer's 24-hour window, and each customer update (the quote, the confirmed order, the welcome, the stop confirmation, the quote code), goes as a template Meta has approved ([phase 2 design §6.1](../03-roadmap-appendix/phase2.md#61-w1-whatsapp-threads-and-messaging)). Templates are written and sent for review in Meta's WhatsApp Manager, not in the app; Meta's answer reaches each template the app holds under the same name and language (English templates only), and Settings › Message templates (`/settings/whatsapp-templates`) shows it.
- **What it looks like:** no Sentry alert names a template.
  - **Settings › Is everything working?** › **See the details** › **WhatsApp**: the company's **Templates turned down** count rises.
  - **Settings › Message templates**: under **Registered templates** the template's **Review** reads **Turned down**, **Paused** or **Switched off**; the message sent with it reads **Refused by WhatsApp** or **Stopped by WhatsApp**, the company's tab counts it, and such a message is held, not sent.
  - **Admin › Activity log**: "WhatsApp template review recorded".
  - Whoever sent a quote on WhatsApp gets the notice "A quote you sent did not reach the customer on WhatsApp", and the quote's send dialog then says "Not on WhatsApp: this company has no approved WhatsApp template for quotes yet."
  - In a chat, a template message that waited to go shows **Not sent** with "The template is not approved."; the composer offers approved templates only.
- **Who acts:** the Executive (the only role that changes the templates screen), with the person who manages the companies' WhatsApp account in Meta (the developer, in the group's Meta account, until the final phase); the sales team lead tells the callers.
1. In Meta's WhatsApp Manager › **Message templates**, read the template's status and the reason Meta gives.
2. Change the wording as the reason asks and send it for review again under the **same name and language**: the app records Meta's new answer by itself, with nothing to do in the app while its kind, its blanks and its buttons stay the same. When one of these changed, an Executive also registers it again under the same name (**Settings › Message templates** › **Register a template**): the app shows what is registered now and asks before it changes it. Fill in everything, the buttons included, since what is filled in replaces all of it; a template chosen for a customer update can change only once that update has another template (step 3). For a template under a new name, an Executive first registers it under **Settings › Message templates** › **Register a template** (its name, kind, blanks and buttons as in WhatsApp Manager), then it is sent for review: Meta's answer reaches only a template the app already holds, so one registered after its approval stays **Waiting for review** until Meta reports on it again.
3. Meanwhile, for a customer update (the quote, the confirmed order), an Executive may choose another approved template of the company by opening the message in **Settings › Message templates** (its box offers only templates with the right blanks and buttons) and pressing **Save**, or untick **Send this message to customers** so nothing more is held.
4. For each quote named in a notice (a quote whose template is an offer is also named when offers wait, §14): open the quote › **Quote document** › **Open the document**, and give it to the customer by email or by hand. An update held while its template was not approved is never sent later, and the same quote does not go on WhatsApp a second time.
5. The welcome turned down: a customer's first message gets no welcome (no AI notice, no "reply HUMAN"), and people answer as usual. The stop confirmation turned down: a STOP is still recorded and honoured; only its confirmation does not go.
- **Meanwhile:** inside a customer's 24-hour window people reply in free text as usual, which needs no template. Outside it, only approved templates can be sent ("The customer last wrote more than 24 hours ago. Send an approved template."). A customer whose update was held receives nothing in its place.
- **When it is approved again:** the template's **Review** reads **Approved** and **Templates turned down** goes back down; the next quote sent on WhatsApp shows **Sent**, then **Delivered**, in the customer's chat.

## 14. The WhatsApp messaging limit is reached
Meta limits how many new chats the four companies may start in a rolling 24 hours, across all their numbers: a template sent to a customer whose 24-hour window is closed starts one, and a customer counts once a day however many messages they get. The app counts against the limit Meta last reported (250 until Meta reports one). From 80 % of the limit, and while a company's number is rated Low, offers (marketing templates) wait; at the limit, every other message that would start a chat is refused. A chat the customer wrote in during the last 24 hours never counts, so replies always go ([phase 2 design §6.1](../03-roadmap-appendix/phase2.md#61-w1-whatsapp-threads-and-messaging)).
- **What it looks like:**
  - Sentry: `whatsapp.budget_high` when 80 % is used; `whatsapp.quality_low` when a number's quality falls to Low.
  - **Settings › Is everything working?** › **See the details** › **WhatsApp**: "{used} of today's {limit} new chats started by the companies are used.", each company's **Quality** (High, Low, or Not known yet), and under **Messages not sent in the last 24 hours** the count for "Today's WhatsApp limit was reached."
  - In a chat, an offer stays **Waiting to send** (when the number's rating is the cause, it says "Offers wait while WhatsApp rates this company's number Low."); any other template to a customer whose window is closed shows **Not sent** with "Today's WhatsApp limit was reached."
- **Who acts:** the Executive reads the page and tells the sales team lead, who tells the team.
1. On **Settings › Is everything working?** › **See the details** › **WhatsApp**, read how much is used, and each number's quality. Meta's WhatsApp Manager shows the same limit and quality per number.
2. For the rest of the day, start no new chats: hold offers and template follow-ups, answer only the chats customers wrote in, and reach the customers whose message was not sent by phone from the Cold Caller or Converting workspace.
3. A quote sent on WhatsApp to a customer whose window is closed is refused at the limit, and its sender gets the notice "A quote you sent did not reach the customer on WhatsApp": give the customer the quote from **Quote document** › **Open the document** by email or by hand.
4. Quality at Low: the app holds that company's offers by itself until Meta reports a better rating, and sends its updates and replies as before; Meta may lower the limit meanwhile, which ends no hold. A quote sent with an offer template waits too, and its sender gets the notice of step 3. The rating belongs to the number: another number put in its place starts with its own, and the old one is still Low if it is brought back before Meta reports a better rating. Look at what the number sent in the last days (customers block or report a number for messages they did not want); tell the developer.
- **Meanwhile:** customers who write get replies as usual. Customers outside an open chat get nothing new that day. An offer held at 80 % or for a Low rating stays **Waiting to send** and is not sent later by itself; a refused message is not tried again.
- **When it clears:** the count is a rolling 24 hours, so room comes back hour by hour as the oldest chats leave it, and the line under WhatsApp on **Is everything working?** › **See the details** falls below the limit. Send the refused messages again by hand from each chat; a held offer still listed **Waiting to send** is sent again the same way. Check that the next template to a customer whose window is closed shows **Sent**.

## 15. Exotel is down
Exotel places the calls made from the screen, brings in calls to each company's incoming-call and missed-call numbers, and sends each call's progress and its recording ([phase 2 design §6.3](../03-roadmap-appendix/phase2.md#63-t3-click-to-dial-and-recordings) and [§7.4](../03-roadmap-appendix/phase2.md#74-t4-inbound-calls-and-screen-pop)). While it is down, callers dial by hand and save each call as before.
- **What it looks like:**
  - On the screen: §12's signs.
  - Sentry: `webhooks.failing` when Exotel's messages fail to be handled, `webhooks.backlog` when they wait too long; a refused call's `action.failed` line.
  - **Settings › Is everything working?** › **See the details** › **Messages from other systems**: **Call updates** and **Incoming calls** stop counting new messages in calling hours; a recording that could not be copied ends under **Messages that failed** with "It failed ten times".
  - Exotel's status page.
- **Who acts:** callers and the sales team lead keep calling; the Executive watches **Settings › Is everything working?**; the developer follows the outage with Exotel.
1. Callers dial by hand as §12 says: **Show number** (`D`), their own phone, then an outcome key; reload the page first when a call bar still shows **Placing the call**. A call saved this way is recorded as dialled by hand, counts as an attempt as before, and keeps the calling hours, consent and do-not-disturb rules: the number is not shown outside 9 AM to 9 PM, to a customer who withdrew consent, or for a sales call to a number on the do-not-disturb list.
2. For an outage that lasts, an Executive opens Settings › Companies › **Numbers** and presses **Turn off** under **Calling from the screen**, company by company: the call bar then says that calling from the screen is off, and to dial by hand where the calling rules allow the call, and no call goes to Exotel. Ask the callers to reload the page: a page already open keeps **Call** until then, and refuses it when pressed. Leave the numbers themselves as they are; one taken out of use by mistake comes back with **Bring back** under **Numbers out of use**.
3. Incoming calls: while Exotel is down nothing reaches the app, so no customer pops up on screen and no missed call becomes a lead or a callback. When Exotel is back, the sales team lead reads the missed calls of the outage from Exotel's own call log, if Exotel kept them, and gives each one to a caller as a lead. Calls Exotel sends late are handled as usual, with their callbacks made then.
4. Recordings: calls placed from the screen go out unrecorded until each company's Exotel flow plays the recording notice ([STATUS](../10-status.md)). Once they are recorded, a recording that could not be copied is tried again for about two and a half hours; after ten tries it is listed under **Messages that failed**, and the Executive presses **Process again**, with **All companies** chosen at the top, once Exotel is back.
- **Meanwhile:** customers see the caller's own mobile number instead of the company's calling number, and a customer who calls a company's number gets whatever Exotel answers during its outage. Nothing saved by hand is lost.
- **When it is back:** press **Turn on** under **Calling from the screen** for each company it was turned off for. Ask the callers to reload the page, or theirs keeps saying it is off. **Call** works again; reload any lead whose call bar still shows an open call. Place one call from the screen and check that it rings and its outcome saves. On **Settings › Is everything working?** › **See the details**, **Call updates** count again, **Waiting** is 0 with no **Waiting since**, and nothing new is under **Messages that failed**.

## 16. LiveKit is down: type instead of talking
Talk to Shakti (`/voice`, for Executives and General Managers) runs in a LiveKit room ([phase 2 design §7.5](../03-roadmap-appendix/phase2.md#75-v2-live-voice-teach-and-ask)). Its push-to-talk button and its text box also run inside that room, so while LiveKit is down none of the three works; when a talk cannot start or breaks off, the screen itself offers **Type your question instead**, which **Ask the Business** (`/ask`) answers from the same records.
- **What it looks like:**
  - Starting a talk says "Talking to Shakti is not working right now. Try again later." (the room could not be made; Sentry and the environment's runtime log get `voice.room_failed`), or "Shakti could not join the talk. Check your network, then start again."
  - During a talk: "The connection dropped. Joining the talk again…", then "The connection was lost, so this talk ended. Start again when your network is back."
  - **Settings › Is everything working?** › **See the details** › **Messages from other systems**: **Voice sessions** stops counting new messages. LiveKit's status page shows the outage. No alert names LiveKit.
- **Who acts:** the Executive or General Manager using it; the developer follows the outage in LiveKit Cloud.
1. Ask in writing under **Type your question instead** on the same screen, or on **Ask the Business**. Teach waits: meanwhile a rule for the Playbook can be written with **New rule** on **Knowledge › Playbook**.
2. Do not start talk after talk: a person may start 10 talks in 5 minutes, and more are refused until the 5 minutes pass. A start whose room could not be made ends at once, so it takes next to nothing from the day's minutes.
3. The developer checks LiveKit Cloud's status page and the project's dashboard. An Executive can stop every new talk while the outage lasts: **Settings › Assistants**, viewing all companies, **Talk to Shakti** › **Stop new talks**, which asks first. A talk under way ends at its own limit, and typed questions still work.
- **Meanwhile:** customers are not affected; voice is for staff only.
- **When it is back:** a new talk starts, **What Shakti is doing** reads **Listening** and **What was said** follows the talk. On **Settings › Is everything working?** › **See the details**, **Voice sessions** counts again and nothing is under **Messages that failed**; the minutes of a talk, recorded from LiveKit's messages, show in the minutes left today on `/voice` after it ends.

## 17. The speech service is down
Sarvam AI turns speech into text and text into speech; no second speech service is connected yet ([voice §6](../04-architecture-appendix/voice.md#6-speech-vendors)). It serves Talk to Shakti, recordings filed in the Knowledge Vault (when `KNOWLEDGE_TRANSCRIBE=on`) and the Co-pilot's call transcripts (when `CALL_TRANSCRIBE=on`, off today).
- **What it looks like:**
  - In a talk, the screen shows "Shakti cannot hear speech right now. The problem is on our side, not your connection." and offers the button and the text box, and Shakti says "Abhi aapki awaaz sun nahi pa rahi hoon. Dikkat hamari taraf hai. Screen par likh dijiye." While the service is down, holding the button does nothing either, since push-to-talk uses the same service; typing works. When only speaking back fails, answers go on as captions, with "Shakti cannot speak right now, so read the answers here."
  - A weak connection is told apart: the screen shows "Your connection has been weak in this talk." and Shakti says "Network kamzor hai. Button dabakar boliye, ya screen par likh dijiye." That is the person's network, not Sarvam.
  - On a customer's timeline, a call whose recording could not be turned into text says so with its reason, such as "No transcript yet: the speech service did not answer."
  - The voice worker's log, where it runs: `voice.stt_open_failed`, `voice.stt_failed`, `voice.tts_open_failed`, `voice.tts_failed`.
  - On **Knowledge**, an audio file stays **Being read** with "The recording is being turned into text. The transcript shows here when it is ready."; after its tries run out, the update is listed under **Settings › Is everything working?** › **See the details** › **Held-back updates**.
  - Sarvam AI's status page.
- **Who acts:** the Executive or General Manager in a talk; whoever filed the recording; the Executive for **Send again**; the developer follows the outage with Sarvam.
1. In a talk, type in **Type instead** (in a Command talk the box is **Type what to set up**, and what is typed is a task to confirm), or ask on **Ask the Business**. An Executive can stop new talks while the outage lasts (§16 step 3).
2. Recordings in the Knowledge Vault wait and are tried again by themselves. Once the service is back, press **Read again** on a file still **Being read** (it shows after six minutes), or the Executive presses **Send again** on its held-back update. A recording read again part way through is paid for again.
3. Call transcripts: calls are saved as usual; a transcript and the Co-pilot's summary of it come late, and an update held back after its tries is sent again the same way. Whoever reads the call can also press **Try again** beside the reason on the customer's timeline, once the service is back. A try-again that made nothing within an hour shows **Try again** again.
- **Meanwhile:** customers are not affected.
- **When it is back:** a new talk reads **Listening** and shows what is said under **What was said**; an audio file filed in the Knowledge Vault reaches its transcript; **Held-back updates** shows none of these updates.

## 18. The AI provider is down: people take the chats
When Anthropic's service fails (§8 for the signs on Settings › Assistants), every agent stops proposing and acting: the WhatsApp Concierge, the Caller Co-pilot, the Triage agent, the Sizing & Quote agent, the Project Orchestrator, the Chief of Staff's briefing, Ask the Business and the answers of Talk to Shakti. An agent acts on its own only on a kind of action an Executive has signed off (§20), and none of those kinds sends anything to a customer, so nothing reaches a customer without a person; the work goes on with people.
- **What it looks like:**
  - Sentry: `ai.provider_failing`, one issue per agent, when its runs recorded as unavailable in the last hour reach the threshold of DEPLOY §1 step 8. A store outage or an environment with no AI key raises it too, since those runs are recorded the same way: check Anthropic's status page in step 1. In the environment's runtime log (CloudWatch Logs, opened from the Amplify console), `ai.breaker_opened` (calls paused for a minute after five failures in a minute); **Settings › Assistants** still shows each agent **Running**.
  - **Admin › Activity log**: runs end with "AI service not available".
  - No new suggestions reach the **Agent Inbox**, and the Concierge's drafts stop appearing in the chats.
  - The Co-pilot panel stays on "No brief for this lead yet."; **Ask for a brief** comes back after about a minute with no brief.
  - **Ask the Business** says "Something went wrong on our side. Please try again in a minute." or "The service took too long to answer. Try again in a few minutes."
  - Talk to Shakti answers "Abhi jawab nahi mil paya. Thodi der baad dobara poochiye." and shows "Shakti cannot answer right now. The problem is on our side, not your connection. Ask again in a few minutes." Typed questions there use the same service, so they fail too.
  - Anthropic's status page shows the outage.
- **Who acts:** an Executive or a General Manager stops the Concierge; everyone who answers WhatsApp takes the chats; the sales team lead tells the callers.
1. Confirm the outage on Anthropic's status page.
2. On **Settings › Assistants**, open **WhatsApp replies** and press **Stop this assistant** under its More (or press **Stop all assistants** on the list). A customer message on a chat the assistant holds already goes to people when the service cannot answer it ("The assistant was not available" in the chat's history); stopping the Concierge also starts each new chat with people and saves runs that cannot succeed.
3. People take the chats: **Messages** (`/messages`) lists the chats waiting for a reply, and the composer works without taking over. Press **Take over chat** on each chat the assistant still holds, so it drafts nothing there when the service is back. A chat left 10 minutes in calling hours sends its person "A WhatsApp customer is waiting for your reply".
4. Callers carry on from the call log and the chat; nothing in calling waits for the Co-pilot.
5. Leave autonomy and the spending limits as they are; runs that failed are recorded as unavailable and nothing is run again by hand.
- **Meanwhile:** customers get people's replies, more slowly; the welcome on a customer's first message still goes, since it is sent by the messaging system, not by the agent. No assistant draft reaches a customer without a person in any setting today.
- **When it is back:** on **Settings › Assistants** open **WhatsApp replies** and press **Start it again** (or **Start them again** on the list, when all were stopped). Chats handed to people stay with people until someone presses **Give back to assistant** on each. Check that the **Admin › Activity log** shows new runs without "AI service not available", that **Settings › Is everything working?** › **See the details** › **AI spend** shows **Spent today** rising, that a question on **Ask the Business** is answered, and that **Ask for a brief** gives a brief.

## 19. A field phone is lost or stolen
A phone signed in to Shakti Field holds the person's jobs, their customers' places and the work not yet sent: changes, photos and customers' signatures. Signing it out from the website ends its access at its next call to the office; emptying it also has the app remove everything it keeps.
- **What it looks like:** the engineer or their Project Manager reports it; no alert names a lost phone.
- **Who acts:** the Project Manager or General Manager of a company the person works in, or an Executive (whoever may sign phones out, `field.device.revoke`), at once.
- **Which button:** the person still has the phone, or it is only being replaced: **Sign out**. It is lost or stolen: **Sign out and empty**.
1. **Tell the person first**, by phone: work the lost phone had not sent goes with it. Ask when they last used it and whether they are sure it is gone.
2. **People** › **Staff** › **Phones**: choose **All companies** at the top, or a company the person works in, find the person by name and open them. (An Executive can also open the person in **Admin › People**: **Phones with the field app** on their page is the same list.) Each phone shows its model, when it was signed in, when it was last used and last synced, what it last said was waiting on it, and its app version. Check the model and the last use, so that the phone in use this morning is not taken for the lost one.
3. Press **Sign out and empty** on the lost phone, or **Empty this phone** when it is signed out already, read the question and confirm. The phone reads **To be emptied** and "The phone has not been reached yet." Its sign-in has ended: its next call to the office is refused, and the refresh it would use is ended with it.
   - "… signed in on this phone last": two people used the phone, and the order is given from the later one's line. The page names them when you have them on **Phones**: open their phones and give the order there; it empties the phone for both. "Someone of another company signed in on this phone last": ask an Executive, who chooses **All companies**, presses the same button and reads the name. It is the same phone on both people's pages: the same model, and the later sign-in on theirs.
   - **A phone two people used:** tell both before the order, since the work of both goes. Once it is empty, the earlier one's line says that it was emptied under a colleague's sign-in, with what the phone had last said of their work; it names nobody. When they work in another company, nobody there is told by the page: whoever gives the order tells that company's Executive.
4. If the person's password may be known to whoever has the phone (written down, or the phone unlocked when lost), the person changes it on the website (**Forgot your password?** on the sign-in page); a password change signs out every phone of theirs and every website sign-in.
5. **The register.** An Executive presses **Enter it in the register** on the phone's line, checks what is filled in and records it; the page names the phone and the companies whose registers do not hold it yet, and leads back to the person's phones. When a Project Manager or General Manager gave the order, the company's Executives get the notice "A lost phone is being emptied", which opens the same entry. The entry itself shows when the phone said it was empty, or that the office took the order back. When a colleague of another company used the phone too, an Executive of that company records it there by hand (**Settings** › **Privacy** › the privacy incidents › **Record incident**), since the entry offers only the companies of the person the order was given on. Whether the Data Protection Board and the customers are told follows the register's own dates.
6. The engineer records the lost work again on their new phone or on the website (a visit recorded as done from the board, a step marked done on the project), and takes new photos at the site where a photo is needed.
- **The phone is found again:**
  - It still reads "The phone has not been reached yet.": the person keeps Shakti Field closed, or the phone without a signal; the office presses **Keep what is on it**; then the person signs in and their work is sent. If the app was opened with a signal first, the phone is empty.
  - It reads "Reached on" or "Emptied on": the person signs in as on a new phone, and the first sync brings their records. **Phones** shows a new line, and the old line keeps its history. A phone lost again before the office heard that it was empty the first time says so of the second order alone: the first line then stays "Reached on", and it is empty.
- **The person has left the company:** the night after their last day closes their sign-in and signs their phones out, which removes nothing from a phone. One that did not come back is emptied all the same: **Empty this phone** on its line under **Phones signed out**. An order given before they left stands, and the phone still hears it.
- **What "Emptied on" proves:** it is the app's own word, sent after it looked at its storage again and found nothing left. The office cannot see the phone. It does not cover a copy made before, nor what special tools can read from the phone's storage, and the rest of the phone (its own photos, other apps) is not touched. Its counts are of changes and photos: a claim the office had refused counts as a change, a form that was not finished is in neither, and a phone that could not count says so. Until the line says **Emptied**, take it that everything is still there: the phone can be told only when Shakti Field is opened on it with a signal, and a finder who keeps it closed never lets it hear.
- **"Shakti Field is still removing what it kept on this phone"** on the phone's screen: something would not go yet, most often because the phone has no signal, since the alerts are switched off at Google's side too. The app tries again by itself, at each start and every 30 seconds while it is open; nobody can sign in meanwhile. If it stays with a good signal, take the app off the phone, which removes everything it kept, and install it again; the office's line then stays "Reached on", and the developer looks in Sentry for "The phone could not remove everything".
- **What the finder can and cannot reach:** the app opens only with the person's 4-digit PIN or fingerprint, and signs the person out after too many wrong PINs, on a full phone and after the app was closed too; the sign-in keys are kept in the phone's protected key store, never in its files. Until the phone has heard, whoever knows the PIN can still read what was pulled onto it: the person's own jobs, their sites' villages and map points, their visits and the work not yet sent. No identity paper, bank paper or cost is ever sent to a phone.
- **When it is done:** the phone reads **Emptied**, the entry stands in the register, and the person signs in on their new phone, which appears as a new line, **Signed in**. A phone that stays "not reached" for weeks is left so: the order stands until it is opened.

## 20. A phone's work is not reaching the office
The app keeps every change and photo on the phone and sends them when it can: changes on start, back on the screen, every 5 minutes while open and every 30 seconds while offline; photos one by one beside them. Work that waits is safe on the phone, but the office does not see it.
- **What it looks like:**
  - Sentry: `field.sync_failing` names a phone (`subject`, the phone's record) whose last calls to the office failed (`failures`, for `minutes`): five failed calls in a row over at least 30 minutes. `field.uploads_pending` names a company (`company`, `waiting`, `oldestHours`) with field photos begun more than a day ago and not received, or a phone that reached the office in the last hour while still holding a photo more than a day old.
  - **Admin › People** › the person › **Phones with the field app**: "Last synced" is old, "The last … tries to sync did not get through, since …" shows, or "Waiting on the phone at …" counts changes or photos.
  - On the phone, **Settings** › **Your changes**: "N changes are waiting to be sent." with the last time anything reached the office; "N photos wait on this phone to be sent."
  - In the office: a visit the engineer says is done still shows **Booked** on the board.
- **Who acts:** the engineer with their Project Manager; the developer for a Sentry alert they cannot clear.
1. Find the person. From **Phones** when the engineer or manager reports it. From a `field.sync_failing` alert or a per-phone `field.uploads_pending`, the alert names the phone's record only: send the alert to the developer, who reads which person it belongs to (the owner's go-ahead is not needed for a read), then open that person's **Phones**.
2. The engineer opens **Settings** on the phone, checks that the phone has signal (the app says "No signal." when it has none) and presses **Send now**, and **Send photos now** under the photos. A phone with no signal is never counted as failing: it waits for signal.
3. The app shows **Update the app**: this version is too old to keep working. The engineer updates it from the Play Store and opens it again; the screen says what is kept ("Kept on this phone: N changes and N photos") and they are sent after the update.
4. Still waiting: the engineer opens **Changes to check** (the tab with a count): a change the office did not take waits there for their choice, **Send mine again**, **Keep the office's** or **OK**, and does not block the others. Then **Send now** again.
5. Still waiting after the steps above, with signal: the engineer signs out in **Settings** › **Sign out** only after the Phones line shows "no changes, no photos" waiting; a sign-out with work waiting keeps that work on the phone for the same person's next sign-in, whoever signs in between (a form begun and not saved for 30 days at most), and deletes only what came from the office, which the next sign-in brings again; but tell the developer first. Never press **Sign out and empty** for this: it removes the work that waits, for good, and is only for a phone that is lost or stolen (section 19).
6. `field.uploads_pending` per company, with no phone named: photos that began uploading and never arrived, or are stuck in the file checks. Send the alert to the developer, who reads the files by their purpose and age; the engineer takes the photo again if the job still needs it.
- **Meanwhile:** the engineer keeps working on the phone; nothing is lost while the app stays signed in. The office works from what it sees and asks the engineer by phone what was done.
- **When it has recovered:** the Phones lines show a recent "Last synced", no failed tries and "no changes, no photos" waiting; the board and the project show the engineer's work; the alert is not raised again the next day.

## 21. The electricity company returned a subsidy step
A PM Surya Ghar project waits at each approval (portal registration, feasibility, net meter) until the portal or the electricity company (the DISCOM) approves it. A return is recorded with what they said, the documents are put right, and the step is sent again.
- **What it looks like:** the portal or the DISCOM's letter or message says the application was returned, with a reason. No alert names it. Once it is recorded, the project stands under **Needs attention** in **Projects** as **Papers sent back**, and its page says "The papers for … were sent back" with what they said; **Papers and approvals** (Projects) lists what was sent back under *For you to do*, and what lies with the portal or the electricity company under *Waiting for others*.
- **Who acts:** the Project Manager (or General Manager) who runs the project records the return; someone other than the person who sent it records approvals and returns.
1. Open the project and press **Record the answer** (**Record what came back** for whoever sent the papers), choose **Sent back**, write what the portal or the DISCOM said (3 to 300 characters) and press **Record the return**: "It is recorded that the papers came back." The reason stays under **What has happened** and in **Admin › Activity log** ("Subsidy approval returned").
2. Put the papers right: the project's **Papers** tab lists what is needed now and what is filed; **File it** adds the right one, and **Take off this project** under a paper's **More** takes a wrong one off (§22). A pack the DISCOM asked for is made again on the page that **Put it right** opens.
3. Once the application is resubmitted on the portal or to the DISCOM, press **Put it right**, enter the day and press **Send again**: the project waits for their answer again.
4. Tell the customer, by phone or in their WhatsApp chat (**Messages**), what was returned and what they need to give, in plain words; the app sends the customer nothing on a return.
- **Meanwhile:** the project stays at its stage; nothing that waits for the approval (the next stage, dispatch where a loan or DCR gate holds it) moves on.
- **When it has recovered:** someone other than the sender has recorded the approval, and the project stands at its next step.

## 22. A customer's document was filed wrongly
A paper filed for the wrong customer, as the wrong kind, or a photo of another family member. Papers come in two ways: uploaded and filed on the customer's page, or sent by the customer on WhatsApp, where the classifier suggests what each is and a person files it from **Papers and approvals**.
- **What it looks like:** a person notices it on the customer's page under **Documents**, on the project's **Papers** tab, or the DISCOM returns a step for it (§21). No alert names it.
- **Who acts:** the Project Manager or whoever files documents for the company; only people who may see identity and bank papers open those. The Executive for a paper filed against the wrong person (step 4).
1. Open the document on the customer's page › **Documents** and press **Unfile**. Write why ("Say what was wrong, such as a photo of another family member.") and press **Unfile**: "Document unfiled." It stays on the customer's record as **Unfiled: …** with the reason; **Admin › Activity log** keeps "Unfiled a customer document" with "Why it was unfiled", who and when. Nothing is deleted.
2. Upload and file the right paper for the right customer, or, for one the customer sent on WhatsApp, file it from **Papers and approvals** (Projects): press **Check** beside it, choose what the paper is and press **File this paper**; one that is not a document at all is turned down with **Reject** and a reason (the copy kept is removed; the message stays in the chat).
3. A step marked done on the strength of the wrong paper stays done; a subsidy step waiting on it is §21.
4. **A paper filed against the wrong person** showed one customer's paper on another's record. An identity or bank paper is only ever kept masked (the last four digits), and only people who may see such papers open it. The Executive records it as a privacy incident: **Settings › Privacy cases** › **Incidents** › **Record incident**, with the records affected and each step taken; whether and when the customer is told is set there by the incident's timelines. Tell the developer.
- **Meanwhile:** the unfiled paper no longer counts as filed: the step that needs it lists it under **Needed now**, and a step needing it waits ("Some documents this step needs are not filed yet." on the phone).
- **When it has recovered:** the right paper shows **Filed** on the customer's page and stands under **Filed** on the project's **Papers** tab; the wrong one shows **Unfiled** with its reason.

## 23. A visit was missed
A confirmed visit the engineer did not make: the engineer was held up, the customer was away, or the visit was never told to the customer.
- **What it looks like:** the customer calls or writes; the visit still reads **Booked** on the board after its time; or `projects.reminders_failing` names a company (`company`, `visits`, `cmc`) where the evening's reminders run left visits of the next day without their reminder that it should have sent. What the run sends nothing for by design is not counted: an archived company, a company whose **Site visit reminder** has no template chosen or is switched off (Settings › **Message templates**), a customer with no WhatsApp chat, or one whose number opted out or never gave WhatsApp consent; a template not yet approved is held, not failed. A reminders run that did not run at all is `job.problem` `late` for `project-reminders` (§11), and one that failed three times `job.failing`.
- **Who acts:** the Project Manager or whoever books visits (**Visit schedule**); the engineer on the phone.
1. First ask the engineer: a visit done but not yet sent from the phone reads **Marked done. It is sent to the office when you have signal.** on the phone, and the visit shows done on the board once it arrives (§20 if it does not).
2. Not made: open **Visit schedule** (Projects), open the visit from the day or the week and press **Move the visit** to give it a new day, time or engineer, or **Cancel the visit** (under its More button) with why, and book a new one with **Book a visit**. A visit made but not recorded is closed by the office with **Record it as done** and a note.
3. The customer is told by WhatsApp when a confirmed visit is moved to another time or engineer (the visit's booking message, sent again whenever the time or who comes changes) and the evening before (the reminder). A confirmed visit cancelled while still to come, by a person or with its project, is told too (**Site visit cancelled**), once for all the visits cancelled together, naming the time the customer was last told and going to the chat that told them. Nothing is sent once that time has passed. When the customer cannot be told, the message comes too late, or WhatsApp does not take or deliver it, the notice **Call a customer about a cancelled visit** goes to whoever cancelled, or to the project's people when the platform did or that person may get no notice (nobody, when the customer was erased): call the customer, or write in their chat on **Messages**. A message held because its template is not approved is §13.
4. `projects.reminders_failing`: read the company's visits for the next day on the board, and tell those customers by phone or in their chats; send the alert to the developer, who reads why the run left them.
- **Meanwhile:** the engineer's phone shows the visit as the office last told it; a moved visit reaches the phone at its next sync.
- **When it has recovered:** the visit reads **Booked** at its new time (or **Done**), the customer has the booking message in their chat, and the next evening's run raises no alert.
## 24. A stock difference found outside a count
Someone picking, receiving or looking for stock finds a bin holding more or less than **Inventory › Stock** says, or a serial where the records do not put it. The records change only through a movement with its reason, so the difference is counted, reviewed and posted, never typed over ([phase 3 design §7.3](../03-roadmap-appendix/phase3.md#73-h3-stock-counts)).
- **What it looks like:** a person reports it; a pick or a move is refused for want of stock ("There isn't enough of this item in that bin."); a serial scanned at a bin opens a page that names another bin. No alert names a single difference: the nightly ledger check (§29) compares the records with their own movements, not with the shelf.
- **Who acts:** the Inventory Manager of the company (counts, reverses and posts); the Store Manager counts.
1. On the item's page (**Stock** › **All items**, then the item), press **Show all movements** and read them, newest first. A movement made in error in the last 7 days (`WORKSHOP_DEFAULTS.stock.reversalDays`), such as a move to the wrong bin or an adjustment of the wrong quantity, is undone with **Reverse** on its row (**Reverse movement**, a reason is optional). A receipt, a dispatch or an opening line has no **Reverse**: §26 covers a receipt, and a dispatch is cancelled from its own page (**Cancel dispatch**) while it has not left.
2. Otherwise count it: **Inventory › Stock counts** › **Start a count**, the hub, and **Chosen items** (or the bins), then **Start count**. The Store Manager counts on the counting screen without seeing what the records expect, and presses **Send for review**.
3. On the review, the Inventory Manager reads each difference and the movements made during the count, presses **Count again** on any line in doubt, and posts. Each difference becomes a count movement; a serial missing is written off with its reason, and a serial found is taken in where it was counted.
4. Damage the person can see (a broken pump, a cut cable) is an adjustment instead: **Adjust stock** on the item's page, **Damaged (take stock out)**, with the reason.
- **Meanwhile:** the stock card shows the records as they stand; an order whose hold sits on the short stock may be picked short, and its dispatch waits for the rest.
- **When it is settled:** the count reads **Finished**, the item's page shows its count movements, and the bin holds what was counted. Print the count sheet (`/inventory/counts/{id}/sheet`) for the record.

## 25. An e-way bill lapsed on the road
A dispatch above the e-way bill limit (₹50,000, `WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise`) leaves the hub only with a valid e-way bill for its vehicle. The hourly e-way watch tells the dispatch's maker and the Inventory Manager when the bill of a dispatch still on the road lapses within 6 hours, and again once it has lapsed ([phase 3 design §8.1](../03-roadmap-appendix/phase3.md#81-d2-dispatch-challans-and-the-e-way-bill-gate)).
- **What it looks like:**
  - Sentry: `stock.eway_lapsed`, once a day per company, with the company's code, the number of dispatches on the road whose latest bill has lapsed and the hours since the oldest lapsed (DEPLOY §1 step 8).
  - Notices "E-way bill lapses soon" and "E-way bill lapsed" to the dispatch's maker and the Inventory Manager.
  - **Dispatch** › **On the road**: the dispatch stands first and says "E-way bill runs out" or "E-way bill has run out", and the **Inventory overview** figure "E-way bills running out".
- **Who acts:** Accounts or the Inventory Manager (each may enter e-way bills); the Inventory Manager calls the driver.
1. Open the dispatch from the notice or from **Dispatch** › **On the road** and note its e-way bill number, vehicle and where the driver is.
2. Extend the bill on the e-way bill portal, or make a new one where the portal no longer allows it; both are done outside the app, as the bill was.
3. On the dispatch's page press **Record a new bill** and enter the new number and validity, with the vehicle: an extension is recorded as a new entry, and the dispatch reads the latest.
4. Send the driver the new number by phone, for any check on the road.
- **Meanwhile:** the goods are on the road with a lapsed bill and can be held at a check; the customer sees nothing in the app.
- **When it is settled:** the dispatch leaves "E-way bills lapsing on the road", its page lists the new bill under **E-way bills**, and the next day's alert does not come for that company. Once the goods arrive (**Record arrival**), the watch stops.

## 26. Goods received wrongly
A receipt recorded the wrong quantity, the wrong item, the wrong bin or the wrong serials against a purchase order ([phase 3 design §7.2](../03-roadmap-appendix/phase3.md#72-u2-purchase-orders-and-goods-receipt)).
- **What it looks like:** the Store Manager or the Inventory Manager finds the goods on the shelf differ from **Procurement › Goods received**, or the vendor's invoice differs from the receipt.
- **Who acts:** the Inventory Manager (who receives, reverses and returns goods).
1. While none of the receipt's stock or serials has moved on, reverse it whole: **Procurement › Goods received**, **Reverse** on its row, the reason, then **Reverse receipt**. Its goods leave stock and the order expects them again; receive them again correctly from the purchase order.
2. When some of its stock has moved on, the app refuses ("Some of this receipt’s stock has already moved on, so the receipt cannot be reversed. Correct the stock with an adjustment instead."). Then:
   - goods that go back to the vendor: **Return to supplier** on the receipt's row, with the quantities or serials going back;
   - records only wrong (a quantity miscounted, a serial typed wrongly): count the items as §24 says, and post the count.
3. Tell Accounts, who match the vendor's invoice in Tally.
- **Meanwhile:** the stock card shows what was received until the reversal, return or count posts; an order waiting for the item may have been given stock from the receipt, which a reversal does not take back while it has moved on.
- **When it is settled:** the receipt reads **Reversed**, or the return or the count is posted, and the item's stock card and the purchase order's received quantity match what is on the shelf.

## 27. The label printer is down
Labels for bins and serials are printed from the app as a sheet, one label a page at the stock size (50 × 25 mm), on the hub's label printer ([phase 3 design §7.4](../03-roadmap-appendix/phase3.md#74-q1-labels)).
- **What it looks like:** the sheet opens (**Open the labels**) but the printer prints nothing, or prints blank or cut labels. No alert names a printer: the app cannot see it.
- **Who acts:** the Inventory Manager or whoever prints labels at the hub.
1. Check the printer's power, paper and its connection to the computer; print the printer's own test label.
2. Keep working without labels: posting a receipt, moving stock and counting do not wait for a label. A serial or a bin code typed into the scan field finds it as a scanned label would.
3. Write the serial number on the goods' tag by hand where a picker needs it.
4. Once the printer works, print what is missing: a hub's bin labels with **Print labels for** (the hub) on **Inventory › Hubs and bins**, a bin's with **Print the label** in its row menu, and a serial's with **Print the label** on its page. A sheet that never came out of the printer is simply printed again the same way; **Print the label again** is for a label lost or damaged after it was stuck on.
- **Meanwhile:** customers are not affected. Serials received meanwhile have no label until step 4; the receipt screen has no button that prints a whole receipt's serial labels, so each serial's label is printed from its own page.
- **When it is back:** a printed label scanned into the scan field opens its serial or bin.

## 28. The e-way bill portal is down
E-way bills are made on the government's portal or in Tally, outside the app. A dispatch above the e-way bill limit cannot be sent off until its bill is recorded: the gate holds it on every path, including a direct call to the command ([phase 3 design §8.1](../03-roadmap-appendix/phase3.md#81-d2-dispatch-challans-and-the-e-way-bill-gate)).
- **What it looks like:** the portal does not answer, or the bill cannot be made in Tally. In the app, **Send off** refuses the dispatch: "This consignment needs an e-way bill. Record the e-way bill number and its validity before it leaves." The **Inventory overview** shows "Dispatches ready but missing an e-way bill".
- **Who acts:** Accounts makes the bills; the Inventory Manager holds or sends the dispatches.
1. Keep each dispatch above the limit at **Ready to leave**: picked, packed and with its challan printed. Nothing is undone while it waits.
2. Dispatches below the limit, and collections at the hub, go as usual.
3. When the portal answers again, Accounts makes each bill and records it (**Record e-way bill** on each dispatch); the Inventory Manager then presses **Send off**.
4. A dispatch that cannot wait: the app has no way to send it off without a recorded bill. Speak to the owner; the goods leave the hub only once the bill is recorded.
- **Meanwhile:** customers waiting for those deliveries are told of the delay by the order's owner. **Left the hub** on the dispatch's page records the time **Send off** was pressed, so a dispatch sent off late records the late time.
- **When it is back:** **Dispatches ready but missing an e-way bill** falls to none, and each held dispatch reads **On the road**.

## 29. The ledger check found a difference
Every night the jobs check compares each company's stock balances with the sum of their movements (`app.stock_balance_check()`). The two must agree exactly; a difference is a defect in the app, never a stock difference on the shelf ([phase 3 design §9.2](../03-roadmap-appendix/phase3.md#92-g3-phase-3-exit-pack)).
- **What it looks like:** Sentry: `stock.ledger_mismatch`, once a day per company, with the company's code and the number of bins and items out of step (DEPLOY §1 step 8). Nothing changes on any screen. A check that failed or took too long comes as `job.problem` for `phase3-alerts` (§11) and is tried again at the next hourly check; the other three stock alerts are raised before the check runs, so its failure holds none of them back.
- **Who acts:** the owner tells the developer the same day; the developer finds the cause.
1. Nobody adjusts, counts or reverses stock to make the alert go away: the movements are the record, and a movement made to hide the difference would hide the defect too.
2. The developer reads the check's rows (company, bin, item, the balance and the movements' sum) on the database, with the owner's go-ahead for a hosted one, and finds the movement or the change that broke the agreement.
3. The fix is a pull request that corrects the cause with a test that fails without it; where a balance itself is wrong, the same change rebuilds it from the movements.
- **Meanwhile:** the stock list and the stock card may show a balance that differs from its own movements for the bins named; staff go on working.
- **When it is settled:** the next night's check finds nothing and no alert comes; the developer resolves the Sentry issue.

## 30. Holds lapsing in bulk, and orders waiting too long
Stock held for a confirmed order is held for 15 days (`WORKSHOP_DEFAULTS.stock.reservationHoldDays`) and can be extended once. When a hold ends, its stock is free and the order waits behind the orders already waiting, for stock that arrives later ([phase 3 design §7.1](../03-roadmap-appendix/phase3.md#71-h2-reservations-and-availability)).
- **What it looks like:**
  - Sentry: `stock.reservations_lapsing`, once a day per company, when 10 or more holds end within 2 days (`WORKSHOP_DEFAULTS.stock.reservationReminderDays`), with the company's code and the count; `stock.backorder_old`, once a day per company, when an order has waited 14 days or more for stock, with the count and the oldest wait in days (DEPLOY §1 step 8).
  - Notices "Held stock is released soon" to each order's owner and the Inventory Manager.
  - **Inventory › Reports › Backorders**: what confirmed orders still wait for, oldest first, with the date stock is expected.
- **Who acts:** the Inventory Manager, with each order's owner in sales.
1. Open each order from its notice. Under **Stock held for orders**, for each hold: **Extend** (once, with the reason) when the goods leave soon; **Release** when the order will not take them now; **Move** to hold the same quantity in another hub with free stock.
2. There is no list of every hold ending soon across orders: the notices and each item's page (**Held for orders**, soonest to end first) are the way in.
3. For orders waiting long: on **Backorders**, read what each waits for and its expected date. Chase the purchase order (**Inventory › Reports** › **Purchase orders and receipts**, its overdue orders), or raise one; stock received into a storage bin goes to the waiting orders in turn by itself.
4. The order's owner tells each customer whose delivery moves.
- **Meanwhile:** an order whose hold ended keeps its place behind earlier orders only for stock that arrives later; stock freed by the hold may go to another order.
- **When it is settled:** the next day's alerts do not come, or come with lower counts; the orders' holds show their new dates.
## 31. An agent is doing the wrong thing: stop it
An agent's suggestions or the actions it took on its own look wrong: the wrong person, the wrong quantity, a visit on the wrong day. Stop it first and find out why after; people carry on meanwhile.
- **What it looks like:**
  - In the **Agent Inbox**, suggestions that make no sense for the customer or project they name.
  - Where a kind of action is signed off, the person it was for gets the notice "An agent acted on its own", and the record it changed is wrong.
  - Every Executive gets "An agent needs approval again", and Sentry `agents.demoted` (§32), when someone undid one of its actions or too few of them were kept.
  - **Admin › Activity log** lists what the agent did, under the agent's name.
- **Who acts:** an Executive or a General Manager stops it; the person each action was for, or their manager, undoes it; an Executive reads why; the developer finds the cause.
1. **Stop it.** On **Settings › Assistants** (`/admin/agents`), choose the company at the top to stop it there, or **All companies** to stop it for the whole group, then press **Stop all assistants** (**Stop all at** the company), or open one assistant and press **Stop this assistant** under its More; each asks first. A stopped agent starts no new work: each run is recorded as "Stopped by a switch", so it neither suggests nor acts on its own. What it already put in the Agent Inbox waits there; while it is stopped none of it can be carried out: one that somebody tries comes back to their inbox ("This assistant is switched off, so nothing it suggests can be carried out now."), but each can be turned down.
2. **Undo what it did**, on the record's own screen, by a person allowed to change it:
   - a follow-up or callback task: the customer's page › the task › **Cancel task**;
   - a fact of a lead it recorded: the lead's details › **Change details**, and set the fact back;
   - who takes a new lead: on **Leads**, give the lead to the right person (**Assign lead**);
   - a card linking a repeat enquiry to its open lead: **Not the same** on the card;
   - a draft quote: open the quote › **Withdraw**;
   - a site visit it proposed: on the **Schedule** board, the visit › **Cancel visit**, while it is still proposed;
   - an alert that a project step is late: the project manager's notice › **Not needed: tell us why**.
   Undoing an action it took on its own puts that kind of action back to approval at once in that company (§32). Asking a customer for documents, the morning briefing and WhatsApp replies are never done on its own, so there is nothing of theirs to undo.
3. **Read why it did it** (an Executive): **Settings › Assistants** › More › **What they did** (`/admin/agents/runs`), with the company chosen at the top or on the page; choose the assistant and how it ended, open the line, then **The full text**. It shows what the agent gave the AI, with phone and identity numbers hidden, and what the AI answered. Runs are kept 30 days.
4. Tell the developer (see *Who to tell*) the agent, the company and the time of the run; never copy the run's text into a message. Leave the agent stopped until the developer says the cause is fixed.
- **Meanwhile:** people do the agent's work themselves: callers set their own follow-ups, the sales team quotes from the sizing, project managers book their visits. Customers see no difference: no agent writes to a customer on its own.
- **When it is fixed:** on **Settings › Assistants** press **Start it again** on its page (or **Start them again** on the list). Check on **What they did** that new runs end as expected, and that its next suggestions in the Agent Inbox make sense.

## 32. An action went back to approval, or a sign-off was wrong
A kind of action an Executive signed off runs on its own in one company. It goes back to waiting for approval by itself when the nightly check finds that fewer than 90 % of its actions in the last 7 days were kept as it made them, or as soon as someone undoes one of them (`AGENT_DEFAULTS.demotion`, values for the owner to confirm).
- **What it looks like:**
  - Every Executive gets the notice "An agent needs approval again"; Sentry `agents.demoted` carries the agent, the kind of action, the cause and the company's number.
  - On **Settings › Assistants**, with the company chosen at the top, the kind of work on the assistant's page reads "It went back to asking first on {date}", with the cause: "Too few of its recent actions were kept as it made them" or "A person undid one of its actions".
- **Who acts:** an Executive.
1. Read the line on **Settings › Assistants**. From now on each of these suggestions waits in the Agent Inbox for approval, as before the sign-off; nothing else changes. Look at the undone or changed actions (§31, step 3) before anything else.
2. **A sign-off that was wrong** but has not gone back yet: on **Settings › Assistants**, open the assistant, choose the company, set the kind of work to **Asks first** and press **Save changes**. It applies from its next step.
3. **A new sign-off** follows the same rule as the first: in that company, at least 200 decisions in the last 90 days on suggestions that waited for approval, with at least 95 % approved without changes (a rejection counts as a decision). Only when the page reads "Its record meets the rule, so an Executive may let it do this on its own here." may the Executive press **Sign off** › **Let it act on its own**. Each sign-off is recorded in the Activity log; tell the developer, who records it in DECISIONS.
- **Meanwhile:** suggestions wait in the Agent Inbox and are carried out, changed or turned down there; customers see no difference.
- **When it is settled:** the page reads "The agent does this on its own here, and tells the person it was for." after a new sign-off, or shows the autonomy chosen in step 2.

## 33. The agents' live check failed
Each night at two in the morning India time, and on a pull request that changes an agent's instructions, its test cases or its settings, the workflow *Agent evals* runs every agent's test cases against the live AI model ([TESTING §6](../09-testing.md#6-what-ci-runs)). It changes nothing in any environment; it measures.
- **What it looks like:**
  - Sentry `agents.eval_failed`, one issue per agent, with the agent's name (`triage`, `copilot`, `concierge`, `sizing`, `orchestrator`, `chief` or `command`, or `setup` when the run failed before the checks) and `run`, the number at the end of the run's address (not the run number #n the Actions list shows); never a line of the log.
  - GitHub › **Actions** › *Agent evals*: the run is red. On a pull request, its check *Live agent evals* is red, and the merge workflow does not merge the pull request.
- **Who acts:** the owner reads the alert and tells the developer; only the owner adds or replaces a secret.
1. Open GitHub › **Actions** › *Agent evals* › the run whose address ends in the alert's `run`. Its summary lists each agent as passed or failed, with one line per kind of action (the share of cases right, against 90 %) and its cost. The artifact `agent-evals-<run>`, with the same number, keeps each agent's full log for 30 days.
2. **`setup`**: the run stopped before the checks, or stopped at its 90-minute limit, which also shows as `setup` (the run's page says the job exceeded its maximum execution time). "The repository secret ANTHROPIC_API_KEY is not set" means the owner adds it ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 4). **Every agent failed at once**: a key the vendor refuses fails each agent on its own, so the alert names all seven agents, not `setup`; the owner replaces the key the same way. Then press **Run workflow** on *Agent evals*, and re-run each open pull request's failed *Agent evals* run (`gh run rerun <id>`, or **Re-run jobs** on the run's page): a run on `main` does not count for a pull request, which merges only once a run on its own head passes.
3. **A nightly failure with no change merged since the last pass**: the AI model or the vendor changed. Leave every agent's instructions as they are and tell the developer with the run's address; no pull request that changes an agent's instructions merges until a run passes. When the agent's suggestions also look wrong, stop it (§31).
4. **A pull request's failure**: the change made the agent worse; the developer changes the pull request, and it merges only once its run passes.
5. Each agent's run is held to ₹50 of AI spending, so a night costs at most ₹350.
- **Meanwhile:** the agents run as before in every environment.
- **When it is back:** the next nightly run, or one started with **Run workflow**, is green; resolve the Sentry issues, and a later failure opens them again.

## 34. The Tally connector has stopped
The connector is a Windows service, **Shakti Tally Connector**, on the office computer beside Tally ([its README](../../apps/tally-connector/README.md)). It reads each linked Tally company every 2 minutes, keeps what it read in its own outbox until Shakti Prime accepts it, and checks in every 5 minutes. It only reads Tally; nothing is lost while it is stopped, and it catches up in order when it runs again ([phase 5 design §6.2](../03-roadmap-appendix/phase5.md#62-tc1-the-tally-connector)).
- **What it looks like:**
  - Sentry: `tally.connector.silent` with the connector's id and the minutes since it last checked in, once it has been quiet for 30 minutes, told once per silence; `tally.connector.rows_held` when it holds records Shakti Prime keeps refusing; `tally.connector.backlog` when its outbox holds 100 pages or more.
  - **Settings › Is everything working?** › **See the details** › **Tally**: **Checking in** reads **Late** or **Stopped**, **Last check-in** stops moving, and **Changes still to arrive** grows while people work in Tally.
  - **Settings › Tally**: "Last checked in on …" is old.
- **Who acts:** the office computer's IT person (or whoever looks after it); Accounts tell the team; the developer when the steps below do not clear it.
1. Check that the office computer is on, awake and online, and that Tally Prime is open with each company loaded and its XML server on port 9000 (F1, Settings, Connectivity, "TallyPrime acts as Server").
2. On the office computer, open **Services** (press the Windows key, type `services.msc`), find **Shakti Tally Connector** and check that it reads **Running**; if not, right-click it › **Start**. The service starts again by itself after a fault, three times, then waits; a service that stops again at once needs the developer.
3. Its log is in `%ProgramData%\ShaktiTallyConnector`: one file per India day, ids and counts only. Send the developer the day's file and the service's own log (the `service` folder beside it) with the time it stopped, never the settings file.
4. If **Settings › Is everything working?** › **See the details** › **Tally** says **Stopped** while the service runs, check the office computer reaches the internet; a refused key shows in the log as `tally_connector_refused` (follow §38 if the key was turned off on purpose, else tell the developer).
- **Meanwhile:** Tally works as usual. Shakti Prime shows Tally's figures as of the last sync: a dealer's outstanding reads "From Tally, as of …" with that date, receipts entered since do not yet pay their orders' payments, and the daily reminders at 09:30 may chase a payment already entered in Tally; Accounts tell the customer it is recorded and needs nothing more. Orders, quotes and dispatches go on as usual.
- **When it is back:** **Checking in** reads **On time**, **Changes still to arrive** counts down to 0 within minutes (a few thousand records an hour at most), **Waiting on the office computer** is 0, and the receipts entered while it was stopped pay their orders' payments or wait under **Money › Tally work**. The alert is told again only if it falls silent again.

## 35. A voucher was deleted in Tally
A voucher removed or cancelled in Tally is seen by the daily check: after 02:00 India time the connector lists every voucher in Tally, and Shakti Prime marks removed what it stored and the list lacks ([phase 5 design §6.3](../03-roadmap-appendix/phase5.md#63-tc2-tally-ingest-on-the-bos), [§7.1](../03-roadmap-appendix/phase5.md#71-tc3-reconciliation)).
- **What it looks like:**
  - **Admin › Activity log**: "Records removed in Tally" on the morning after the deletion.
  - **Money › Tally work**: the record shows **Removed in Tally** under **To match** until its effects are taken back (within minutes), then leaves the list.
  - On the order: a receipt's payments are taken back, so the order owes that amount again; a sale's order is no longer invoiced; an order that was closed opens again.
  - When more than 20 records, and more than a tenth of the company's records, would be removed in one day, nothing is removed and the check waits under **Tally work** › **Daily check** (§36).
- **Who acts:** Accounts.
1. In Tally, confirm that the voucher was meant to be deleted or cancelled (Tally's Day Book, or the edit log where it is on).
2. Deleted by mistake: enter it again in Tally. It comes as a new record (Tally gives it a new id) within minutes, and is matched to its order on its own or waits under **Money › Tally work** to be matched (**Match**, or **Find the order** by the customer or its number). The removed one stays removed.
3. Deleted on purpose (a receipt entered twice, a sale raised in error): nothing more is needed; check the order's payments read as they should.
- **Meanwhile:** until the check runs the next morning, Shakti Prime still counts the deleted voucher: its order shows as paid, and its dealer's outstanding includes it until the ledger's balance arrives with the same check.
- **When it is recovered:** the order's payments match Tally, the record is no longer under **To match**, and **Payments due** shows the order's amount where it belongs.

## 36. A daily Tally check waits for Accounts
A daily check that would mark many records removed (more than 20, and more than a tenth of the company's records) is held, because it is more likely a wrong company, an empty list or the wrong period than a real removal (`DEFAULT_SNAPSHOT_LIMITS`, [phase 5 design §10](../03-roadmap-appendix/phase5.md#10-workshop-defaults)).
- **What it looks like:** **Tally work** › **Daily check** (`/tally-checks`) lists the check with how many of the company's records are gone from Tally; **Admin › Activity log**: "Daily Tally check received". Nothing is removed while it waits.
- **Who acts:** Accounts, with the office computer's IT person when Tally itself looks wrong.
1. On **Daily check**, press **See the records** beside the check: the number, date, party and type of each record that is gone, and what changes here once it is marked removed (purchases only for people who see supplier rates).
2. Find each in Tally. If they are deleted or cancelled there (a year's vouchers moved to a new company, a clean-up), press **Mark … as removed** on the same page: the records are marked removed and their effects taken back as in §35.
3. If they are still in Tally, press nothing. Check on the office computer that Tally has the right company open with its full period, and on **Settings › Tally** that each line under **Companies it reads** names the Tally company exactly as Tally shows it; a wrong one is taken off with its More, **Stop reading it**, and made again with **Link a Tally company** under the page’s More. The next day's check replaces the waiting one ("Replaced by a newer check").
4. **A daily list too large to send:** a company with more vouchers than 20 parts of the list can carry is not checked at all; **Settings › Is everything working?** › **See the details** › **Tally** › **Reading** says so for the company. Removals in that company are then not seen: Accounts tell the developer, and undo the match by hand under **Money › Tally work** › **Matched** of any record they know was deleted in Tally.
- **Meanwhile:** the records stay as they were, so a voucher really deleted in Tally still counts as paid until the check is confirmed.
- **When it is recovered:** **Daily check** shows "No daily check waits" and the next morning's check reads **Checked** in the Activity log.

## 37. A record was linked to the wrong order
A receipt, sale or credit note from Tally is linked to an order on its own only when its Buyer Order No. names the order or its proforma, or its party's GSTIN names exactly one open order; Accounts link the rest by hand ([phase 5 design §7.1](../03-roadmap-appendix/phase5.md#71-tc3-reconciliation)). A wrong Buyer Order No. in Tally, or a slip by hand, links it to the wrong order.
- **What it looks like:** a customer says they paid but their order still owes it, while another order shows paid; a dealer's outstanding looks wrong; the sales team sees an order invoiced that was not dispatched.
- **Who acts:** Accounts (`finance.recon.write`).
1. Open **Money › Tally work** › **Matched** (newest first) and find the record by its number; **How it was matched** says whether it was by the order number, the GSTIN or by hand.
2. Under **More** on its row, press **Undo the match**. What it paid is taken back, a sale's order is no longer invoiced, a referral partner's commission it released is withdrawn, and the record waits under **To match** again.
3. Press **Link** beside the right order, or **Find the order** and type its order or proforma number.
4. If Tally's Buyer Order No. was wrong, correct it in Tally too: the corrected voucher comes back as a change, its link is undone and it is matched again on its own, so the wrong link cannot return.
- **Meanwhile:** the daily reminders at 09:30 may chase the order wrongly shown as owing; fix the link before then, or tell the customer the payment is recorded.
- **When it is recovered:** both orders' payments read as Tally does, and the record shows under **Matched** with the right order.

## 38. A Tally connector's key leaked
A connector's key lets whoever holds it send records from Tally as that connector, for the companies linked to it; it reads nothing from Shakti Prime. It is shown once when made, and kept on the office computer sealed to the service's Windows account. The steps every secret shares are in §5; these are the connector's own.
- **What it looks like:** the key was seen on a screen, sent in a message, or the office computer was lost or broken into; **Admin › Activity log** shows "Records received from Tally" at a time the office computer was off.
- **Who acts:** an Executive (Settings › Tally), with the office computer's IT person.
1. Choose **All companies** at the top first: with one company chosen, a new key, turning a key or the connector off, and setting up a connector are not offered, and a page left open is refused, because a connector serves the whole group. Then **Settings › Tally** › the computer’s More › **Make a new key**. Copy the number and the new key; the old key still works until it is turned off.
2. On the office computer, run the setup again under the service's account with the new key (the README's step 5), then restart **Shakti Tally Connector** in **Services**.
3. When "Last checked in on …" moves, press **Turn old key off** and answer the question the same way ("The old key is turned off. Only the new key works now.").
4. If the office computer itself is not trusted any more, press **Stop this computer** under its More instead, and again in the question: every key of the connector stops at once and its Tally companies are freed. Set up a new one on a clean computer and link the companies again.
5. Records a thief sent show under **Money › Tally work** like any other; Accounts undo the match of those Tally does not hold, and the next daily check from the real connector marks them removed.
- **Meanwhile:** records from Tally stop between turning a key off and the new key reaching the office computer; §34's **Meanwhile** applies.
- **When it is recovered:** the connector checks in **On time** with the new key's last four characters shown on **Settings › Tally**, and the Activity log shows "Old Tally connector key turned off".

## 39. The month-end stock check differs from Tally
Each month Accounts set Tally's closing stock value beside the value of the stock Shakti Prime holds on the month's last day. Shakti Prime keeps the record; any adjustment is made in Tally ([phase 5 design §7.3](../03-roadmap-appendix/phase5.md#73-fn4-stock-valuation-reconciliation)).
- **What it looks like:** **Tally work** › **Month-end stock** (`/finance/stock-valuation`) shows a **Difference** that is not near zero for a month; no alert names it.
- **Who acts:** Accounts (record and correct need `finance.recon.write`, `finance.cost.read` and `inventory.stock.read`), with the CA for the adjustment.
1. After the month ends, open **Tally work** › **Month-end stock**, choose the company and press **Record the month**; type Tally's closing stock value from its stock summary for the month's last day and press **Record the month**. Shakti Prime's value is read then and kept as it is.
2. A typing slip: open the month and press **Correct figures** with the reason; the earlier figures stay in its history.
3. A real difference: compare **Reports › Stock value** (per hub and category, at the month's close) with Tally's stock summary. The usual causes are a goods receipt or dispatch entered in one and not the other, or entered in another month; fix the missing entry where it belongs (a stock movement in Shakti Prime, a voucher in Tally).
4. Record the adjustment the CA agrees in Tally, never in Shakti Prime, and write what explains the difference in the month's note with **Correct figures**.
- **Meanwhile:** nothing waits on the check; stock and orders work as usual.
- **When it is recovered:** the month's latest version shows the difference with its note, and the CA has the figures for the month's books.

## 40. Tally was restored from a backup
When Tally's data is restored from a backup, or its data folder copied from another computer, Tally's change counter (the AlterID) goes back below what Shakti Prime has read. The connector then stops reading that company, because reading on would miss what is entered after the restore ([phase 5 design §9.3](../03-roadmap-appendix/phase5.md#93-g5-phase-5-exit-pack)).
- **What it looks like:** Sentry `tally.connector.went_back` with the connector's id and the company, told once until it clears; **Settings › Is everything working?** › **See the details** › **Tally** › **Reading** says "Tally's records went back to an earlier copy" for the company, and **Changes still to arrive** stops moving.
- **Who acts:** the office computer's IT person says what was restored and from when; Accounts re-enter in Tally what the backup lacks; an Executive reads the company again.
1. Ask the office which backup was restored and its date. Accounts re-enter in Tally the vouchers made after that date that the restore removed: that is Tally's own work, and it must be done whatever Shakti Prime holds.
2. On **Settings › Tally**, under **Companies it reads**, open the company's More and press **Read again from the start**, give the reason (what was restored, and its date) and confirm. Shakti Prime then reads the company again from its first record; the Activity log shows "Tally company read again from the start".
3. Within a few minutes **Changes still to arrive** counts down. A record read again unchanged keeps its link; a changed one is taken back and matched again, or waits under **Money › Tally work**.
4. The next daily check (after 02:00 India time) marks removed what the restore lost. When many are lost, it waits under **Daily check**: follow §36 and mark them removed only after checking those records are not in Tally.
- **Meanwhile:** no new record of that company arrives until step 2, dealer outstanding reads as of the last sync, and receipts entered after the restore do not yet pay their orders; the daily reminders may chase them, and Accounts tell the customer the payment is recorded.
- **When it is recovered:** **Reading** reads **Reading normally**, **Changes still to arrive** is 0, the alert is not told again, and the next daily check reads **Checked** or its records have been marked removed on **Daily check**.

## 41. No Executive can manage a company's people
Shakti Prime never lets the widest Executive's companies become fewer, but a company can be left with no Executive of its own while others remain elsewhere: its only Executive left, or lost the role before another had it ([SECURITY §2](../07-security.md#2-identity-and-authentication)).
- **What it looks like:** nobody can invite, suspend or change the roles of the people of that company; People says to ask an Executive who works in every company, and there is none.
- **Who acts:** the owner decides who becomes an Executive; the developer does it, since no screen can.
1. If an Executive of every company is left, no developer is needed: they choose **All companies**, open **Admin › People** and use **Change roles** to make somebody Executive of that company.
2. Otherwise the developer adds a new person: `pnpm --filter web invite-executive -- --email <their address> --name "<their name>" --force`, with that environment's `DATABASE_URL_MIGRATOR`. It makes somebody not yet in Shakti Prime an Executive of the four companies it was set up with, and prints a link to choose a password. An address that is there already is refused: use another address of the person's.
3. The person opens the link, chooses a password and sets up the authenticator app; then they do step 1 for whoever is to stay the company's Executive.
4. When nobody but the added person was meant to keep every company, an Executive of every company takes their roles down to the ones they need.
- **A company added after the four, or one taken back from the archive:** step 2 does not reach a company added later, and no screen archives a company or takes one back. Whoever writes that change first names who holds the Executive role there.
- **Meanwhile:** the company's people work as usual with the roles they have; the sign-in of a person who left it closes by itself in the night after their last day, but an Executive's waits for an Executive of all their companies, so step 2 comes first when one waits.
- **When it is recovered:** **Admin › People**, with that company chosen, shows an active Executive.
