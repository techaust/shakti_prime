# ADR 0023 — Secrets from AWS Secrets Manager at start, and AWS access through the environment's execution role

**Status:** Accepted: within the owner's choice of stack A (19-12-2026, DECISIONS) and its requirement that the secrets beyond Amplify's limit load from AWS Secrets Manager; the execution role is the lead's call in [the new deployment's design](../03-roadmap-appendix/new-deployment.md) §7; built in ND2 and ND3 · **Date:** 19-12-2026 · **Deciders:** Owner (Secrets Manager), the lead (the role) · **Blueprint:** §17 · **Security:** §5, §8 · **ADR:** 0019, 0022

## Context
Amplify allows 4 KB of variables and secrets together for an environment. Production needs about 80 values, among them PEM key pairs and the database's CA certificate: about 7 to 9 KB.

On Vercel the app reached S3, KMS and SES with an IAM user's access key held in the project's variables. An Amplify environment instead takes an execution role trusted by `amplifygen3.amazonaws.com`; in the permissions mode `full` the app's code gets that role's permissions as short-lived credentials (AWS's pages on Amplify's permissions and on moving an app, read 19-12-2026). In the default mode `scoped`, a session policy allows only what Amplify's own integrations need, and none covers Secrets Manager, KMS or SES.

## Decision
**One Secrets Manager secret per Amplify environment holds every secret value, read once when an instance starts; the environment's execution role, in the full mode, is the app's only AWS identity.**

- The secret `shakti-prime/<amplify environment>/app` holds one JSON object of names and string values. The plain Amplify variable `BOS_SECRETS_ARN` names it.
- `register()` in `instrumentation.ts` loads it into the environment, on a hosted runtime only, before the configuration check, so a missing or unsafe value still stops the instance from starting. Nothing reads a secret at import time, so every module sees the loaded values.
- The load fails closed: no answer within 5 seconds, a value that is not such an object, a name the design refuses or a name already set each stop the instance from starting.
- Values the browser, the proxy or the build read, and the switches, stay plain Amplify variables, under 3 KB.
- The execution role `shakti-prime-app-<amplify environment>` may read that one secret, use the files bucket and its key as ADR 0019 allows the app, send mail from `shaktiprime.com` and write its own logs. No IAM user or access key is made for the app.
- The client is `@aws-sdk/client-secrets-manager`, beside the app's other AWS clients, and takes the role's credentials from the SDK's default chain.

## Consequences
- No long-lived AWS key exists for the app or for releases (ADR 0022's deploy role is short-lived too), so none can leak from a variable, a log or a laptop.
- A changed secret reaches the app on the next deploy, since instances read it only at start; INCIDENTS' rotation steps say so.
- Each cold start makes one Secrets Manager call: a few rupees a month at the expected traffic, and up to 5 seconds added to a start when Secrets Manager is slow.
- The full mode gives the app everything the role allows, so the role's policy is the boundary: it is written in `infra/aws/app.yaml` and checked by a test of the template.
- A secret's names are checked against the plain list by a test, so a value cannot quietly live in both places.
