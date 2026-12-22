---
name: migrate-hosted
description: NOT IN USE, do not run until the new deployment on stack A exists. Migrates the preview environment of Shakti Prime BOS after a merge, on the owner's go-ahead for each run; production changes only by a release the owner approves.
---

# Migrate a hosted environment

**Not in use, do not run:** nothing is deployed yet; the new deployment is stack A ([the design](../../../docs/03-roadmap-appendix/new-deployment.md)), and no account of it is opened before the owner's go-ahead ([DECISIONS](../../../docs/11-decisions.md), 19-12-2026). Once preview exists, the steps below are stack A's; no standing go-ahead is in force.

**On the PC or in the cloud** ([hybrid §1](../../../docs/runbooks/hybrid.md#1-what-runs-where)): the workflow runs with `gh` from either; the migration count of step 3 needs the Supabase connection, which exists only on the PC, so on a cloud day the workflow's `db:verify` is the check. Each run asks the owner first, as every other hosted change does.

1. **Only after** the merged pull request's CI run on `main` is green.
2. **Run the procedure in [DEPLOY §2](../../../docs/runbooks/deploy.md#2-every-deploy)** exactly as written: migrate preview through the *Migrate a hosted database* workflow from the command line (`gh workflow run migrate.yml --ref main -f environment=preview -f seed=true`, the run's id from `gh run list`, `gh run watch <id> --exit-status`; in a cloud session, where `gh` reaches the REST API only, `gh api -X POST repos/techaust/shakti_prime/actions/workflows/migrate.yml/dispatches -f ref=main -f 'inputs[environment]=preview' -f 'inputs[seed]=true'` and the run's state from `gh api repos/techaust/shakti_prime/actions/runs/<id>`). Then the owner deploys preview from the PC (DEPLOY §2 step 3), and `https://preview.shaktiprime.com/api/v1/health` names the commit and `/api/v1/health/ready` answers 200. Its `pnpm db:verify` step fails when a migration on disk is not applied exactly as written. Production is migrated only by a release (DEPLOY §2 step 10), which the owner starts and approves.
3. **The count, where the Supabase tools exist:** `select count(*) from drizzle.__drizzle_migrations` on preview's project (read-only SQL through the Supabase connection) equals the number of `.sql` files in `packages/db/migrations`; a new pg_cron job shows in `select jobname, schedule from cron.job`. Without the Supabase tools, the workflow's `db:verify` step is the check; say so in the record.
4. **Record** the result in `docs/10-status.md` (migrated through NNNN on DD-MM-YYYY, health 200) as DEPLOY §2 says, and tell the owner in one line.

If a step fails, stop and follow `docs/runbooks/incidents.md`; never edit an applied migration (a fix is a new migration).
