# ADR 0022 — The web app on AWS Amplify Hosting in Mumbai, in place of Vercel

**Status:** Accepted: the owner chose stack A on 19-12-2026 (DECISIONS); built in ND1 to ND3 of [the new deployment's design](../03-roadmap-appendix/new-deployment.md), and proved by its trial (ND5) before production. Replaces in part ADR 0009 (where Chromium runs) and ADR 0019 (the app's access to AWS) · **Date:** 19-12-2026 · **Deciders:** Owner (the stack), the lead (the settings) · **Blueprint:** §5, §12, §17 · **Architecture:** §9 · **ADR:** 0009, 0019, 0023

## Context
The web app ran as Vercel functions in `bom1` beside Supabase Mumbai until every deployment was deleted on 17-12-2026. The owner ruled Vercel out for its billing and chose stack A on 19-12-2026: the web app on AWS Amplify Hosting in Mumbai, with Supabase, Upstash, the AWS file services and SES, Cloudflare and Sentry as before ([accounts](../runbooks/accounts.md#productions-stack-and-monthly-budget)).

The app is a Next.js 16 server: server rendering and streaming, route handlers for the API and the QStash workers, a proxy, `after()` for work after the response, headless Chromium for PDFs, OCR on uploads. Amplify runs Next.js on its own compute in the region, with limits of 60 seconds a request, 2,048 MB of memory, 512 MB of temporary space and 6 MB a request body, and 4 KB of variables and secrets together per environment. AWS's pages do not mention `after()`, the compute's processor or the visitor's address header.

## Decision
**The web app runs on AWS Amplify Hosting in `ap-south-1`, one app `shakti-prime` with the environments `production` and `preview`, deployed only by the release workflow from a build made in GitHub Actions.**

- The app is not connected to the repository: no push and no pull request deploys. `release.yml` builds with `npx @aws-amplifygen3/adapter-nextjs` and deploys the output with `aws amplifygen3 deploy --env production --prebuilt`, signed in through GitHub's OpenID Connect to the role `shakti-prime-github-deploy`, which only the GitHub environment `production` may take.
- `apps/web/amplify.jsonc` names the app, the build and the two environments, and has no `backend` block: Supabase stays the database (ADR 0002).
- `BOS_HOSTING=amplify` marks a hosted runtime in place of Vercel's `VERCEL`; `BOS_COMMIT_SHA`, set at build, names the commit in place of `VERCEL_GIT_COMMIT_SHA`; CloudFront's `x-amz-cf-id` is the platform's request id in place of `x-vercel-id`.
- Chromium for PDFs is `@sparticuz/chromium` on Amplify, as it was on Vercel (ADR 0009).
- The app reaches AWS through the environment's execution role, and its secrets beyond Amplify's limit come from AWS Secrets Manager (ADR 0023).
- `shaktiprime.com` serves `production` and `preview.shaktiprime.com` serves `preview`, through records in Cloudflare and certificates from AWS Certificate Manager.
- Before go-live the app is on Amplify's Basic plan; before the group's staff use it, on Pro with overage on and a cap.

## Consequences
- A trial on Basic proves `after()`, a PDF, OCR, the request id, the visitor's address and the build before production exists ([design §5](../03-roadmap-appendix/new-deployment.md#5-the-trial-nd5)). If `after()` is cut off at the response, the four places that use it move their work to the outbox. If the trial fails on something the app cannot change, one EC2 server in Mumbai is the fallback (DECISIONS, 19-12-2026).
- Releases need the AWS CLI 2.39.4 or later on the runner, installed by the workflow.
- The 6 MB request limit replaces Vercel's 4.5 MB; the Tally connector's parts stay within the smaller of the two.
- Rolling back is Amplify's own, one step, per environment (INCIDENTS).
- `apps/web/vercel.json` and its build gate (`scripts/vercel-ignore.ts`) go, with the Vercel plugin and MCP server in the tooling.
