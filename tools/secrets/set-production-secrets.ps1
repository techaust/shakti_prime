# The secrets and variables of production, the one hosted environment (docs/runbooks/deploy.md
# section 1; docs/03-roadmap-appendix/new-deployment.md section 3):
#   - the GitHub environment production: the database secrets the migrations use, and the
#     variables SUPABASE_PROJECT_REF and AWS_DEPLOY_ROLE_ARN;
#   - the Secrets Manager secret shakti-prime/production/app: every secret value of the app;
#   - the Amplify environment's plain variables (section 3.6), kept under 3 KB together.
# Every secret is typed into a hidden prompt, made here, or read from a file you name; it is
# checked where it can be and never shown, and never given to a program on its command line. Each
# part can be skipped, and running the script again is safe: passwords made on an earlier run are
# taken from your vault, not made again, and the secret keeps every value a part does not change.
#
# Before running: the AWS command line 2.39.4 or later, signed in with `aws login` as the account's
# administrator; the environment's stacks infra/aws/files.yaml and infra/aws/app.yaml; the
# project's CA certificate (Supabase, Project Settings, Database, SSL Configuration), its reference
# and its database password.
# Run:  powershell -ExecutionPolicy Bypass -File "<repository>\tools\secrets\set-production-secrets.ps1"
$Environment = 'production'
. (Join-Path $PSScriptRoot 'production-lib.ps1')
$vault = Get-Vault
$site = 'https://shaktiprime.com'
Write-Host "Secrets of $Environment ($site). Copy only RESULT or error lines into the chat." -ForegroundColor Cyan

# --- Sign-ins for this run only ---------------------------------------------------------------
if (-not (Get-Command aws -ErrorAction SilentlyContinue)) { Fail 'the AWS command line is not installed (docs/runbooks/deploy.md section 1).' }
$version = (Invoke-AwsCapture @('--version')).Out
if ($version -notmatch '^aws-cli/2\.(\d+)\.(\d+)' -or [int]$Matches[1] -lt 39 -or ([int]$Matches[1] -eq 39 -and [int]$Matches[2] -lt 4)) {
  Fail "the AWS command line is $version; Amplify's commands need 2.39.4 or later."
}
$account = Invoke-Aws @('sts', 'get-caller-identity', '--query', 'Account') 'say who is signed in'
Ok "AWS signed in to the account $account"
$null = Get-AppSecret
Ok "the secret $SecretId can be read"

$ghToken = Read-Hidden 'Paste your own GitHub token for this run, or just press Enter to use the GitHub sign-in already on this PC'
if ($ghToken -match '^(ghp_|gho_|github_pat_)[A-Za-z0-9_]{20,}$') { $env:GH_TOKEN = $ghToken }
elseif ($ghToken -ne '') { Write-Host '  (that is not a GitHub token, so the sign-in already on this PC is used)' }
$ghToken = $null
& $Gh api "repos/$GhRepo/environments/$Environment" --jq .name | Out-Null
if ($LASTEXITCODE -ne 0) { Fail "GitHub: the environment $Environment cannot be read with this sign-in." }
Ok "GitHub sign-in reads the environment $Environment"

# --- 1. The database ----------------------------------------------------------------------------
if (Ask-Section '1. Database: the project, the GitHub secrets and the app''s four addresses') {
  $projectRef = (Read-Host "The $Environment project's reference (Supabase, Project Settings, General: twenty lower-case letters)").Trim()
  if ($projectRef -cnotmatch '^[a-z]{20}$') { Fail 'that is not a Supabase project reference - nothing was changed.' }
  $defaultCert = Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021.crt'
  $cert = Read-Host "Path of the $Environment project's CA certificate (Enter for $defaultCert)"
  if ([string]::IsNullOrWhiteSpace($cert)) { $cert = $defaultCert }
  $cert = $cert.Trim('"', ' ')
  if (-not (Test-Path -LiteralPath $cert)) { Fail "no file at $cert - nothing was changed." }
  $caText = [IO.File]::ReadAllText($cert).Trim()
  if (-not $caText.StartsWith('-----BEGIN CERTIFICATE-----')) { Fail 'that file is not a PEM certificate - nothing was changed.' }

  $poolerHost = (Read-Host 'Session pooler host (Supabase, Connect, Session pooler; the part after @ and before :5432)').Trim()
  if ($poolerHost -notmatch '^aws-[0-9]+-ap-south-1\.pooler\.supabase\.com$') { Fail 'that is not a Mumbai pooler host like aws-1-ap-south-1.pooler.supabase.com - nothing was changed.' }

  $dbPassword = Read-Hidden "Paste the $Environment database password (typing stays hidden)"
  $migrator = "postgresql://postgres.$($projectRef):$([Uri]::EscapeDataString($dbPassword))@$($poolerHost):5432/postgres"
  $check = Test-Database $migrator $caText
  if ($null -eq $check) { Fail 'the database refused the sign-in (wrong password, host or project?) - nothing was changed.' }
  Ok "signed in to $Environment as $($check.user); its public schema holds $($check.tables) tables"

  $roles = [ordered]@{ APP_USER_PASSWORD = 'app_user'; AUTH_SERVICE_PASSWORD = 'auth_service'; OUTBOX_PUBLISHER_PASSWORD = 'outbox_publisher'; APP_READER_PASSWORD = 'app_reader' }
  foreach ($name in $roles.Keys) {
    if ($null -eq (Get-VaultValue $vault $name)) { Set-VaultValue $vault $name (New-RandomSecret 32) }
  }
  Set-VaultValue $vault 'PROJECT_REF' $projectRef
  Set-VaultValue $vault 'DATABASE_URL_MIGRATOR' $migrator
  Set-VaultValue $vault 'POOLER_HOST' $poolerHost
  Set-VaultValue $vault 'CA_CERT_FILE' $cert
  Ok "the four login passwords are made and kept in $VaultPath"

  Set-GhEnvVariable 'SUPABASE_PROJECT_REF' $projectRef
  Set-GhEnvSecret 'DATABASE_URL_MIGRATOR' $migrator
  Set-GhEnvSecret 'DATABASE_CA_CERT' $caText
  foreach ($name in $roles.Keys) { Set-GhEnvSecret $name (Get-VaultValue $vault $name) }

  # The app's pools use the transaction pooler (port 6543), each login with its own password.
  $urls = [ordered]@{ DATABASE_URL = 'APP_USER_PASSWORD'; DATABASE_URL_AUTH = 'AUTH_SERVICE_PASSWORD'; DATABASE_URL_OUTBOX = 'OUTBOX_PUBLISHER_PASSWORD'; DATABASE_URL_READER = 'APP_READER_PASSWORD' }
  $changes = @{ DATABASE_CA_CERT = $caText }
  foreach ($key in $urls.Keys) {
    $role = $roles[$urls[$key]]
    $url = "postgresql://$role.$($projectRef):$(Get-VaultValue $vault $urls[$key])@$($poolerHost):6543/postgres"
    Set-VaultValue $vault $key $url
    $changes[$key] = $url
  }
  Set-AppSecretValues $changes
  $dbPassword = $null; $migrator = $null; $changes = $null
}

# --- 2. The deploy role --------------------------------------------------------
if (Ask-Section '2. The release''s deploy role (the output DeployRoleArn of production''s app stack)') {
  $role = (Read-Host 'Paste the DeployRoleArn').Trim()
  if ($role -notmatch '^arn:aws:iam::[0-9]{12}:role/shakti-prime-github-deploy$') { Fail 'that is not the role shakti-prime-github-deploy - nothing was changed.' }
  Set-GhEnvVariable 'AWS_DEPLOY_ROLE_ARN' $role
  $sentry = Read-Hidden 'Paste the Sentry token that uploads source maps (Enter to leave it as it is)'
  if ($sentry -ne '') { Set-GhEnvSecret 'SENTRY_AUTH_TOKEN' $sentry }
  $sentry = $null
  $org = (Read-Host 'Sentry''s organisation, as its address names it (SENTRY_ORG; Enter to leave it as it is)').Trim()
  if ($org -ne '' -and $org -cnotmatch '^[a-z0-9][a-z0-9-]*$') { Fail 'that is not the name in Sentry''s address - nothing more was changed.' }
  if ($org -ne '') { Set-GhEnvVariable 'SENTRY_ORG' $org }
  $project = (Read-Host 'Sentry''s project, as its address names it (SENTRY_PROJECT; Enter to leave it as it is)').Trim()
  if ($project -ne '' -and $project -cnotmatch '^[a-z0-9][a-z0-9-]*$') { Fail 'that is not the name in Sentry''s address - nothing more was changed.' }
  if ($project -ne '') { Set-GhEnvVariable 'SENTRY_PROJECT' $project }
}

# --- 3. The environment's switches -------------------------------------------------------------
if (Ask-Section '3. The environment: where it runs, its secret, its site, its mail, its files and Sentry') {
  $arn = Invoke-Aws @('secretsmanager', 'describe-secret', '--secret-id', $SecretId, '--query', 'ARN') "read the secret $SecretId"
  $mailFrom = (Read-Host 'The address mail is sent from (SES_FROM, an address of shaktiprime.com)').Trim()
  if ($mailFrom -notmatch '^[A-Za-z0-9._%+-]+@shaktiprime\.com$') { Fail 'that is not an address of shaktiprime.com - nothing was changed.' }
  $bucket = (Read-Host 'The files stack''s output FilesBucket').Trim()
  if ($bucket -ne "shakti-prime-$Environment-files") { Fail "the bucket of $Environment is shakti-prime-$Environment-files - nothing was changed." }
  $key = (Read-Host 'The files stack''s output FilesKmsKeyId').Trim()
  if ($key -notmatch '^arn:aws:kms:ap-south-1:[0-9]{12}:key/[0-9a-f-]{36}$') { Fail 'that is not a key of the files stack - nothing was changed.' }
  $dsn = (Read-Host 'Sentry''s DSN for this site (Sentry, the project, Client Keys; Enter to leave it as it is)').Trim()
  if ($dsn -ne '' -and $dsn -notmatch '^https://[0-9a-f]+@[a-z0-9.-]+\.sentry\.io/[0-9]+$') { Fail 'that is not a Sentry DSN - nothing was changed.' }
  Set-PlainVariable $vault 'BOS_ENVIRONMENT' $Environment
  Set-PlainVariable $vault 'BOS_HOSTING' 'amplify'
  Set-PlainVariable $vault 'BOS_SECRETS_ARN' $arn
  Set-PlainVariable $vault 'BETTER_AUTH_URL' $site
  Set-PlainVariable $vault 'MAILER' 'ses'
  Set-PlainVariable $vault 'SES_FROM' $mailFrom
  Set-PlainVariable $vault 'FILES_BUCKET' $bucket
  Set-PlainVariable $vault 'FILES_KMS_KEY_ID' $key
  if ($dsn -ne '') {
    Set-PlainVariable $vault 'SENTRY_DSN' $dsn
    Set-PlainVariable $vault 'NEXT_PUBLIC_SENTRY_DSN' $dsn
  }
}

# --- 4. The sign-in secret ------------------------------------------------------------------------
if (Ask-Section '4. The sign-in secret (made here)') {
  if ($null -eq (Get-VaultValue $vault 'BETTER_AUTH_SECRET')) { Set-VaultValue $vault 'BETTER_AUTH_SECRET' (New-RandomSecret 48) }
  Set-AppSecretValues @{ BETTER_AUTH_SECRET = (Get-VaultValue $vault 'BETTER_AUTH_SECRET') }
}

# --- 5. Turnstile ---------------------------------------------------------------------------------
if (Ask-Section '5. Turnstile (Cloudflare, Turnstile, the widget for shaktiprime.com)') {
  $siteKey = Read-Hidden 'Paste the widget SITE key'
  $secret = Read-Hidden 'Paste the widget SECRET key'
  if ($siteKey -notmatch '^0x[0-9A-Za-z_-]{10,}$' -or $secret -notmatch '^0x[0-9A-Za-z_-]{10,}$') { Fail 'those are not real Turnstile keys (they start with 0x; the 1x, 2x and 3x test keys are refused) - nothing was changed.' }
  Set-AppSecretValues @{ TURNSTILE_SECRET_KEY = $secret }
  Set-PlainVariable $vault 'TURNSTILE_SITE_KEY' $siteKey
  $secret = $null
}

# --- 6. Redis -------------------------------------------------------------------------------------
if (Ask-Section "6. Redis (Upstash, Redis, the database of $Environment, REST API section)") {
  $redisUrl = (Read-Host 'Paste UPSTASH_REDIS_REST_URL (the https address)').Trim()
  $redisToken = Read-Hidden 'Paste UPSTASH_REDIS_REST_TOKEN (the read-write one, not the read-only one)'
  if ($redisUrl -notmatch '^https://[a-z0-9-]+\.upstash\.io/?$') { Fail 'that is not an Upstash REST address - nothing was changed.' }
  $redisUrl = $redisUrl.TrimEnd('/')
  try { $pong = Invoke-RestMethod -Uri "$redisUrl/ping" -Headers @{ Authorization = "Bearer $redisToken" } } catch { Fail 'Redis refused the token - nothing was changed.' }
  if ($pong.result -ne 'PONG') { Fail 'Redis did not answer PONG - nothing was changed.' }
  try { $null = Invoke-RestMethod -Method Post -Uri "$redisUrl/set/secrets-check/1/EX/60" -Headers @{ Authorization = "Bearer $redisToken" } } catch { Fail 'that is the read-only token: paste the read-write one.' }
  Ok 'Redis answered and accepted a write'
  Set-AppSecretValues @{ UPSTASH_REDIS_REST_URL = $redisUrl; UPSTASH_REDIS_REST_TOKEN = $redisToken }
  $redisToken = $null
}

# --- 7. QStash ------------------------------------------------------------------------------------
if (Ask-Section '7. QStash (Upstash, QStash, the EU Central (Frankfurt) region)') {
  $qToken = Read-Hidden 'Paste QSTASH_TOKEN'
  $qCurrent = Read-Hidden 'Paste QSTASH_CURRENT_SIGNING_KEY'
  $qNext = Read-Hidden 'Paste QSTASH_NEXT_SIGNING_KEY'
  if ($qCurrent -notmatch '^sig_' -or $qNext -notmatch '^sig_') { Fail 'the signing keys start with sig_ - nothing was changed.' }
  # The account's EU (Frankfurt) region, which QStash's default address serves.
  $s = $null
  try { $s = Invoke-RestMethod -Uri 'https://qstash-eu-central-1.upstash.io/v2/schedules' -Headers @{ Authorization = "Bearer $qToken" } } catch { $s = $null }
  if ($null -eq $s) {
    $us = $false
    try { $null = Invoke-RestMethod -Uri 'https://qstash-us-east-1.upstash.io/v2/schedules' -Headers @{ Authorization = "Bearer $qToken" }; $us = $true } catch { $us = $false }
    if ($us) { Fail 'that is the token of the US East region. In the QStash page switch the region to EU Central (Frankfurt) and copy its token and both signing keys - nothing was changed.' }
    Fail 'QStash refused the token (check for a missing character or a space; copy it with the copy button) - nothing was changed.'
  }
  Ok "QStash token is the EU region's ($(@($s).Count) schedules there)"
  Set-VaultValue $vault 'QSTASH_TOKEN' $qToken
  Set-VaultValue $vault 'QSTASH_CURRENT_SIGNING_KEY' $qCurrent
  Set-VaultValue $vault 'QSTASH_NEXT_SIGNING_KEY' $qNext
  Set-AppSecretValues @{ QSTASH_TOKEN = $qToken; QSTASH_CURRENT_SIGNING_KEY = $qCurrent; QSTASH_NEXT_SIGNING_KEY = $qNext }
  $qToken = $null; $qCurrent = $null; $qNext = $null
}

# --- 8. Browser alerts --------------------------------------------------------------------------
if (Ask-Section '8. Browser alerts (a key pair made here)') {
  $subject = (Read-Host 'An email address the push services may write to about the alerts (for example your own)').Trim()
  if ($subject -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') { Fail 'that is not an email address - nothing was changed.' }
  $env:WP_PATH = Join-Path $Repo 'apps\web\node_modules\web-push'
  try { $json = & $Node -e "const w=require(process.env.WP_PATH);process.stdout.write(JSON.stringify(w.generateVAPIDKeys()))" }
  finally { Remove-Item Env:WP_PATH -ErrorAction SilentlyContinue }
  $keys = $json | ConvertFrom-Json
  if (-not $keys.publicKey -or -not $keys.privateKey) { Fail 'the alert keys could not be made - nothing was changed.' }
  Set-AppSecretValues @{ VAPID_PRIVATE_KEY = $keys.privateKey }
  Set-PlainVariable $vault 'VAPID_PUBLIC_KEY' $keys.publicKey
  Set-PlainVariable $vault 'VAPID_SUBJECT' "mailto:$subject"
  $keys = $null; $json = $null
}

# --- 9. Other secret values, from a file you name --------------------------------------------------
if (Ask-Section '9. Other secret values (key pairs, vendor keys) from a JSON file of names and values') {
  $file = (Read-Host 'Path of the file (one JSON object; each name in capitals, each value a string)').Trim('"', ' ')
  if (-not (Test-Path -LiteralPath $file)) { Fail "no file at $file - nothing was changed." }
  try { $parsed = [IO.File]::ReadAllText($file) | ConvertFrom-Json } catch { Fail 'that file is not one JSON object - nothing was changed.' }
  $changes = @{}
  foreach ($p in $parsed.PSObject.Properties) {
    if ($p.Value -isnot [string] -or $p.Value -eq '') { Fail "the value of $($p.Name) is not a text - nothing was changed." }
    if (-not (Test-SecretName $p.Name)) { Fail "$($p.Name) may not be in the secret (it is not one of the names the secret holds) - nothing was changed." }
    $changes[$p.Name] = $p.Value
  }
  if ($changes.Count -eq 0) { Fail 'the file names no value - nothing was changed.' }
  Set-AppSecretValues $changes
  $parsed = $null; $changes = $null
  Write-Host "  Delete $file now, or keep it only in your password manager's own storage." -ForegroundColor Yellow
}

# --- Read back ------------------------------------------------------------------------------------
Write-Host ''
Write-Host '== Read back ==' -ForegroundColor Cyan
$secretNeeded = @('DATABASE_URL', 'DATABASE_URL_AUTH', 'DATABASE_URL_OUTBOX', 'DATABASE_URL_READER', 'DATABASE_CA_CERT', 'BETTER_AUTH_SECRET', 'TURNSTILE_SECRET_KEY', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'QSTASH_TOKEN', 'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY', 'VAPID_PRIVATE_KEY', 'BACKUP_BUCKET', 'MOBILE_JWT_PRIVATE_KEY', 'MOBILE_JWT_PUBLIC_KEY')
$secretHave = @((Get-AppSecret).Keys)
$missingSecret = @($secretNeeded | Where-Object { $secretHave -notcontains $_ })
$plainNeeded = @('BOS_ENVIRONMENT', 'BOS_HOSTING', 'BOS_SECRETS_ARN', 'BETTER_AUTH_URL', 'MAILER', 'SES_FROM', 'TURNSTILE_SITE_KEY', 'SENTRY_DSN', 'NEXT_PUBLIC_SENTRY_DSN', 'FILES_BUCKET', 'FILES_KMS_KEY_ID', 'VAPID_PUBLIC_KEY', 'VAPID_SUBJECT')
$plainHave = @((Get-AmplifyPlain).Keys)
$missingPlain = @($plainNeeded | Where-Object { $plainHave -notcontains $_ })
$ghHave = @(& $Gh secret list --env $Environment --repo $GhRepo --json name --jq '.[].name')
$ghNeeded = @('DATABASE_URL_MIGRATOR', 'APP_USER_PASSWORD', 'AUTH_SERVICE_PASSWORD', 'OUTBOX_PUBLISHER_PASSWORD', 'DATABASE_CA_CERT', 'APP_READER_PASSWORD', 'SENTRY_AUTH_TOKEN')
$missingGh = @($ghNeeded | Where-Object { $ghHave -notcontains $_ })
$varHave = @(& $Gh variable list --env $Environment --repo $GhRepo --json name --jq '.[].name')
$varNeeded = @('SUPABASE_PROJECT_REF', 'AWS_DEPLOY_ROLE_ARN', 'SENTRY_ORG', 'SENTRY_PROJECT')
$missingVar = @($varNeeded | Where-Object { $varHave -notcontains $_ })
Remove-Item Env:GH_TOKEN -ErrorAction SilentlyContinue
# Not needed to start: without it the webhook routes answer that they are not available.
if ($ghHave -notcontains 'WEBHOOK_RECEIVER_PASSWORD') { Write-Host '  Optional and not set: WEBHOOK_RECEIVER_PASSWORD (GitHub), for the webhook routes.' }

if ($missingSecret.Count + $missingPlain.Count + $missingGh.Count + $missingVar.Count -eq 0) {
  Write-Host "RESULT: $Environment has every secret and variable these scripts set: $($secretNeeded.Count) in the secret, $($plainNeeded.Count) plain, $($ghNeeded.Count + $varNeeded.Count) in GitHub." -ForegroundColor Green
} else {
  Write-Host "RESULT: still missing - secret: $($missingSecret -join ', '); plain (set by these scripts or by hand): $($missingPlain -join ', '); GitHub secrets: $($missingGh -join ', '); GitHub variables: $($missingVar -join ', ')" -ForegroundColor Yellow
}
Read-Host 'Press Enter to close'
