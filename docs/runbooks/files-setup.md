# Setting up file storage for an environment

**Nothing is deployed yet** ([DECISIONS](../11-decisions.md), 19-12-2026: stack A; [STATUS](../10-status.md#hosted-environments)): the steps below make an environment's files stack and app stack for [the new deployment](../03-roadmap-appendix/new-deployment.md), on the owner's go-ahead, the trial (ND5) first. Of the mail set-up of §7, the verified identity `shaktiprime.com`, its production access and its DNS records are kept; the environment's execution role sends from it ([design §2](../03-roadmap-appendix/new-deployment.md#2-the-stack)).

What the owner does, once for `preview` and once for `production`, so the BOS can take uploads (a company's logo and letterhead first, then signed quotes, consent proof and vault documents), seal bank details and send mail from Amazon Web Services in Mumbai. It takes about half an hour per environment. Two CloudFormation stacks make everything, the files stack from `infra/aws/files.yaml` and the app stack from `infra/aws/app.yaml`; nothing is made by hand, and no access key exists.

The files stack makes, for the environment named `<env>` (`preview` or `production`):
- the bucket `shakti-prime-<env>-files`: private, owned by the account, versioned, encrypted with the environment's key, refusing any call without TLS, accepting browser uploads only from `https://preview.shaktiprime.com` (production: `https://shaktiprime.com`), dropping an unfinished upload after a day, and removing a replaced or deleted file's earlier version a day after it stops being current;
- the key `alias/shakti-prime-<env>-files`, rotated every year by AWS, which encrypts the files and seals bank details;
- GuardDuty Malware Protection for the bucket, which scans every new file and writes its verdict on the file as a tag, with the role it needs;
- once its parameter `AppExecutionRoleArn` names the environment's execution role (§2), bucket and key policies that let that role use the bucket's files and the key, as the role's own policy does;
- when `ReadOnlyUserName` names an existing read-only IAM user, a permission for it to list the bucket and read its settings, never a file; left empty, it gives no user anything.

Production also has a backup stack of its own, `shakti-prime-production-backups` from `infra/aws/backups.yaml` ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 9): it copies the database every 6 hours in AWS CodeBuild, and lets production's execution role `shakti-prime-app-production` list the copies' names and times (never read one), so the hourly jobs check can tell when they stop. Create the app stack first; the backup stack names its execution role.

## 1. Create the files stack
1. Sign in to the AWS console as the owner's IAM admin user (never the root account) and pick **Asia Pacific (Mumbai) ap-south-1** in the region menu at the top right.
2. Open **CloudFormation** (type it in the search bar) › **Create stack** › **With new resources (standard)**.
3. Under *Specify template* choose **Upload a template file**, click **Choose file** and pick `infra/aws/files.yaml` from the repository (on the owner's PC, `D:\Business\3. Client Projects\Shakti Prime\Application\shakti_prime\infra\aws\files.yaml`). Click **Next**.
4. **Stack name:** `shakti-prime-<env>-files`, for example `shakti-prime-preview-files`.
5. **Parameters:**
   - `EnvironmentName`: `preview` or `production`;
   - `ReadOnlyUserName`: leave empty, unless a read-only IAM user exists that may see the bucket's settings;
   - `AppExecutionRoleArn`: leave empty; §2 sets it once the role exists.
   Click **Next**.
6. On *Configure stack options* change nothing and click **Next**.
7. On the review page tick **I acknowledge that AWS CloudFormation might create IAM resources with custom names**, then click **Submit**.
8. Wait until the stack shows **CREATE_COMPLETE** (a few minutes; press the refresh button). If it shows **ROLLBACK_COMPLETE**, open the **Events** tab, copy the first red line and send it to the developer; then delete the stack and start again.
9. Open the **Outputs** tab and keep it open: it shows `FilesBucket` and `FilesKmsKeyId`.

## 2. Create the app stack
1. **CloudFormation** › **Create stack** › **With new resources (standard)** › **Upload a template file**: `infra/aws/app.yaml`. Click **Next**.
2. **Stack name:** `shakti-prime-<env>-app`. **Parameters:** `EnvironmentName` as in §1; `AmplifyAppName` `shakti-prime` (the trial's app is `shakti-prime-trial`); `FilesBucketName` and `FilesKmsKeyArn`, the files stack's outputs `FilesBucket` and `FilesKmsKeyId`; `SesFromAddress`, the sender address of §7 step 6 (`no-reply@shaktiprime.com`); `GitHubOidcProviderArn` empty in production's stack, which then makes the account's GitHub sign-in provider (name the provider when one exists already; preview's stack does not use it). **Next**, **Next**, tick the IAM acknowledgement and **Submit**.
3. When it shows **CREATE_COMPLETE**, its **Outputs** tab shows `ExecutionRoleArn` (the environment's execution role in Amplify, [DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 10), `SecretArn` (the plain variable `BOS_SECRETS_ARN`) and, in production's stack, `DeployRoleArn` (the GitHub environment's variable `AWS_DEPLOY_ROLE_ARN`). The stack makes the execution role `shakti-prime-app-<env>`, trusted only by Amplify in this account and allowed only to read its secret, use the files bucket and key, send mail from `SesFromAddress` and write its own logs; the empty secret `shakti-prime/<env>/app`; and in production's stack the deploy role `shakti-prime-github-deploy`, which only the GitHub environment `production` can take ([design §3.7](../03-roadmap-appendix/new-deployment.md#37-iam-in-infraawsappyaml-new)).
4. Back on the files stack: **Update** › **Use existing template** › **Next**, set `AppExecutionRoleArn` to the app stack's `ExecutionRoleArn`, then **Next**, **Next**, tick the IAM acknowledgement and **Submit**. A policy cannot name a role before it exists, hence this order.

## 3. Put the values in the environment
1. The files stack's outputs are plain Amplify variables of the environment ([DEPLOY §1](deploy.md#1-before-the-first-deploy-once-per-environment) step 11); `tools/secrets/set-production-secrets.ps1` part 3 sets them, checking each (with `-Environment preview` for preview):
   - `FILES_BUCKET`: the `FilesBucket` output;
   - `FILES_KMS_KEY_ID`: the `FilesKmsKeyId` output.
   No AWS key is set anywhere: the app reaches the bucket and the key as the environment's execution role, and AWS's compute sets `AWS_REGION` itself. Never add `FIELD_ENCRYPTION_KEY`, which is for developers' machines only: a deployment refuses to start with it.
2. Deploy the environment again ([DEPLOY §5](deploy.md#5-rotating-a-secret)): an instance reads its values only when it starts.
3. When it is ready, sign in as an Executive, open **Settings › Companies**, choose **Logo and letterhead** on a company and upload its logo. It shows as *Checking* until the malware scan tags it and the checks finish, a few seconds to a minute, then as the company's current logo.
4. **Files that waited.** The file checks run as soon as a file lands. A file that has waited more than ten minutes (for example one uploaded before the checks were switched on, or one whose checks gave up while the store was unreachable) is listed on **Settings › Is everything working?** › **See the details** under *Files waiting for their checks*: an Executive presses **Check files again** and the checks run again from where each file stopped, so nothing has to be uploaded again. Once checked, a logo shows as the company's current logo.

## 4. Mail from the client's domain
Mail goes through SES from the verified identity `shaktiprime.com` ([§7](#7-verifying-the-clients-domain-for-mail)), sent as the environment's execution role, which may send only from the app stack's `SesFromAddress`.
1. `SES_FROM` and `MAILER` are plain Amplify variables: `set-production-secrets.ps1` part 3 sets `SES_FROM` to the sender address and `MAILER` to `ses`. Preview may keep `MAILER=log` until SES's production access is granted.
2. To change the sender: update the app stack (**Update** › **Use existing template**) with the new `SesFromAddress`, then set `SES_FROM` to the same address and deploy the environment again. A set-password or reset message then arrives by mail from it.

## 5. No access key to rotate
The app holds no AWS access key: Amplify gives each instance the execution role's short-lived credentials ([ADR 0023](../adr/0023-secrets-manager-and-the-execution-role.md)), so nothing here is rotated. The values in the environment's secret are rotated as [DEPLOY §5](deploy.md#5-rotating-a-secret) says.

## 6. Removing an environment
The bucket and the key are kept when the files stack is deleted, and the secret when the app stack is, so no file or sealed value is lost by mistake. Empty and delete the bucket, and schedule the key's deletion, only when the environment's data is no longer needed.

## 7. Verifying the client's domain for mail
Once per AWS account, in Mumbai, when the group has its domain and someone who can change its DNS records ([accounts](accounts.md#planned-not-yet-opened)). Until production access is granted, SES sends only to addresses verified in it, so the BOS keeps `MAILER=log` on preview.

1. Sign in to the AWS console as the owner's IAM admin user, region **Asia Pacific (Mumbai) ap-south-1**, and open **Amazon Simple Email Service** › **Configuration** › **Identities** › **Create identity**.
2. Choose **Domain**, type the group's domain, and under *Verifying your domain* keep **Easy DKIM** with **RSA_2048_BIT**. Tick **Use a custom MAIL FROM domain** and type a subdomain only mail uses (for example `mail.<domain>`). Click **Create identity**.
3. The identity's page lists the DNS records to publish. Send them to whoever runs the domain's DNS, to add exactly as shown:
   - **DKIM:** the three `CNAME` records;
   - **SPF:** the custom MAIL FROM domain's `MX` record and its `TXT` record (`v=spf1 include:amazonses.com ~all`);
   - **DMARC:** a `TXT` record named `_dmarc.<domain>`, starting `v=DMARC1;`, with the policy and report address the group's mail administrator chooses.
4. Wait until the identity shows **Verified** and *DKIM configuration* shows **Successful** (minutes to a day after the records are published; press the refresh button).
5. **Production access:** open **Account dashboard** › **Request production access**. Mail type **Transactional**; the website is the production address; the use case in plain words (set-password, password-reset and account messages to the group's own staff; bounces and complaints kept off by SES's account-level suppression list). Submit; AWS answers by mail, usually within a day.
6. **The sender address:** a `no-reply@<domain>` address on the verified domain. It needs no mailbox; it goes into the app stack as `SesFromAddress` and into the plain Amplify variable `SES_FROM` (§4).
