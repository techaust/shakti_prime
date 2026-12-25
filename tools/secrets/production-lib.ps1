# Shared helpers for the secret scripts in this folder (docs/runbooks/deploy.md). Nothing here holds a secret.
# The scripts work on one Amplify environment, production unless a script names preview
# (docs/03-roadmap-appendix/new-deployment.md section 2). Its secret values go into the Secrets
# Manager secret shakti-prime/<environment>/app, as one JSON object; the values the browser, the
# proxy or the build read, and the switches, are the environment's plain Amplify variables
# (section 3.6), together under 3 KB. No secret value is ever given to a program on its command
# line.
#
# The vault is a file in your Documents folder that only your Windows account can open (Windows
# DPAPI): the generated passwords and keys, and the plain variables these scripts set, are kept
# there so the later scripts (schedules, first Executive) and rotations can reuse them without
# anyone seeing them.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Global:Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Global:Node = 'C:\Program Files\nodejs\node.exe'
$Global:Gh = 'C:\Program Files\GitHub CLI\gh.exe'
$Global:GhRepo = 'techaust/shakti_prime'
$Global:Region = 'ap-south-1'
# The profile set-aws-login.ps1 signs in (aws login), unless another is chosen for this window.
if (-not $env:AWS_PROFILE) { $env:AWS_PROFILE = 'shakti' }
if (-not $Global:BosEnvironment) { $Global:BosEnvironment = 'production' }
$Global:VaultPath = Join-Path $env:USERPROFILE "Documents\shakti-$($Global:BosEnvironment).vault.xml"
$Global:SecretId = "shakti-prime/$($Global:BosEnvironment)/app"
# The environment's plain variables as Amplify holds them, read on first use (Get-AmplifyPlain).
$Global:AmplifyPlain = $null

# The plain Amplify variables (docs/03-roadmap-appendix/new-deployment.md section 3.6). Amplify's
# compute sets AWS_REGION itself. Every other value is in the secret.
$Global:PlainVariables = @(
  'BOS_ENVIRONMENT', 'BOS_HOSTING', 'BOS_SECRETS_ARN', 'BETTER_AUTH_URL', 'MAILER', 'SES_FROM',
  'NEXT_PUBLIC_SENTRY_DSN', 'SENTRY_DSN', 'TURNSTILE_SITE_KEY', 'VAPID_PUBLIC_KEY', 'VAPID_SUBJECT',
  'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SCREEN_POP_TRANSPORT',
  'FILES_BUCKET', 'FILES_KMS_KEY_ID', 'SCHEDULE_MAP_TILE_URL',
  'QSTASH_URL', 'FIELD_MIN_APP_VERSION', 'FIELD_LATEST_APP_VERSION', 'WHATSAPP_GRAPH_VERSION',
  'SARVAM_STT_MODEL', 'SARVAM_STT_MODE', 'SARVAM_TTS_MODEL', 'SARVAM_TTS_SPEAKER',
  'KNOWLEDGE_TRANSCRIBE', 'CALL_TRANSCRIBE', 'WHATSAPP_MEDIA_RETENTION', 'WHATSAPP_MEDIA_ORPHAN_SWEEP',
  'EXOTEL_RECORDING_HOSTS', 'OCR_LANG_PATH'
)
# The names the secret holds, as the app's loader takes them (SECRET_VARIABLES in
# apps/web/src/config/hosted-secrets.ts); any other name stops the script.
$Global:SecretVariables = @(
  'DATABASE_URL', 'DATABASE_URL_AUTH', 'DATABASE_URL_OUTBOX', 'DATABASE_URL_READER',
  'DATABASE_URL_WEBHOOKS', 'DATABASE_CA_CERT', 'BETTER_AUTH_SECRET', 'TURNSTILE_SECRET_KEY',
  'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'QSTASH_TOKEN',
  'QSTASH_CURRENT_SIGNING_KEY', 'QSTASH_NEXT_SIGNING_KEY', 'BACKUP_BUCKET', 'ANTHROPIC_API_KEY',
  'VOYAGE_API_KEY', 'VAPID_PRIVATE_KEY', 'FCM_PROJECT_ID', 'FCM_CLIENT_EMAIL', 'FCM_PRIVATE_KEY',
  'BOS_JWT_CURRENT_KEY', 'BOS_JWT_NEXT_KEY', 'MOBILE_JWT_PRIVATE_KEY', 'MOBILE_JWT_PUBLIC_KEY',
  'EXOTEL_ACCOUNT_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN', 'EXOTEL_SUBDOMAIN',
  'EXOTEL_CALLBACK_SECRET', 'EXOTEL_INCOMING_SECRET', 'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN',
  'WHATSAPP_BUTTON_SECRET', 'WHATSAPP_STOP_KEYS', 'META_LEADGEN_APP_SECRET', 'META_LEADGEN_VERIFY_TOKEN',
  'GOOGLE_LEADFORM_KEY', 'SARVAM_API_KEY', 'VOICE_SPIKE_MODEL', 'VOICE_SPIKE_EFFORT',
  'LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'
)
# Amplify allows 4 KB of variables for an environment; the plain ones stay under 3 KB.
$Global:PlainLimitBytes = 3072
# Names the secret never holds (section 3.5): the plain ones, and these.
$Global:RefusedSecretNames = @('BOS_ENVIRONMENT', 'BOS_HOSTING', 'BOS_SECRETS_ARN', 'BOS_COMMIT_SHA')
$Global:RefusedSecretPrefixes = @('NEXT_', 'NODE_', 'AWS_')

function Read-Hidden([string]$prompt) {
  $s = Read-Host $prompt -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

function Get-Vault {
  if (Test-Path -LiteralPath $Global:VaultPath) { return Import-Clixml -LiteralPath $Global:VaultPath }
  return @{}
}

function Save-Vault($vault) { $vault | Export-Clixml -LiteralPath $Global:VaultPath }

function Set-VaultValue($vault, [string]$name, [string]$value) {
  $vault[$name] = ConvertTo-SecureString -String $value -AsPlainText -Force
  Save-Vault $vault
}

function Get-VaultValue($vault, [string]$name) {
  if (-not $vault.ContainsKey($name)) { return $null }
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($vault[$name])
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

function New-RandomSecret([int]$bytes = 32) {
  $buffer = New-Object byte[] $bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Fail([string]$message) {
  Write-Host "RESULT: $message" -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}

function Ok([string]$message) { Write-Host "  done: $message" -ForegroundColor Green }

function Ask-Section([string]$title) {
  Write-Host ''
  Write-Host "== $title ==" -ForegroundColor Cyan
  $answer = Read-Host 'Press Enter to do this part now, or type s and Enter to skip it'
  return ($answer.Trim().ToLower() -ne 's')
}

# The AWS command line, with its exit code, what it printed and its error text kept apart. The
# error text is captured, never left to PowerShell: Windows PowerShell 5.1, with
# $ErrorActionPreference 'Stop', turns a native command's redirected error output into an error that
# stops the script before its RESULT line, so the preference is 'Continue' for the call alone.
function Invoke-AwsCapture([string[]]$arguments) {
  $saved = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $lines = & aws @arguments 2>&1
    $code = $LASTEXITCODE
  } finally { $ErrorActionPreference = $saved }
  $out = New-Object 'Collections.Generic.List[string]'
  $err = New-Object 'Collections.Generic.List[string]'
  foreach ($line in @($lines)) {
    if ($line -is [Management.Automation.ErrorRecord]) { $err.Add($line.ToString()) } else { $out.Add([string]$line) }
  }
  return [pscustomobject]@{ Code = $code; Out = ($out -join "`n").Trim(); Err = ($err -join "`n").Trim() }
}

# The AWS command line, signed in (aws login) as the account's administrator. Answers what AWS
# printed, which the caller never shows when it carries a value; stops the script when AWS refuses.
function Invoke-Aws([string[]]$arguments, [string]$what) {
  $result = Invoke-AwsCapture ($arguments + @('--region', $Global:Region, '--output', 'text'))
  if ($result.Code -ne 0) { Fail "AWS refused to $what. Sign in again with aws login, then run the script again." }
  return $result.Out
}

# Whether a name may be one of the secret's: one of its names, and never a plain or refused name.
function Test-SecretName([string]$name) {
  if ($name -cnotmatch '^[A-Z][A-Z0-9_]*$') { return $false }
  if ($Global:SecretVariables -cnotcontains $name) { return $false }
  if ($Global:PlainVariables -contains $name -or $Global:RefusedSecretNames -contains $name) { return $false }
  foreach ($prefix in $Global:RefusedSecretPrefixes) { if ($name.StartsWith($prefix)) { return $false } }
  return $true
}

# The secret's current value as a name-to-value table; empty only while the secret holds no value.
# A secret the template made has no value until its first put, and AWS then answers that it finds
# no value labelled AWSCURRENT. Any other failure stops the script: a table read wrongly as empty
# would be written back as the whole secret, without every value it held.
function Get-AppSecret {
  $null = Invoke-Aws @('secretsmanager', 'describe-secret', '--secret-id', $Global:SecretId, '--query', 'Name') "read the secret $($Global:SecretId) (create the stack infra/aws/app.yaml for $($Global:BosEnvironment) first)"
  $read = Invoke-AwsCapture @('secretsmanager', 'get-secret-value', '--secret-id', $Global:SecretId, '--query', 'SecretString', '--output', 'text', '--region', $Global:Region)
  $values = @{}
  if ($read.Code -ne 0) {
    if ($read.Err -match 'ResourceNotFoundException' -and $read.Err -match 'AWSCURRENT') { return $values }
    Fail "AWS refused to read the secret $($Global:SecretId) - nothing was changed. Sign in again with aws login, then run the script again."
  }
  if ($read.Out -eq '') { return $values }
  $parsed = $null
  try { $parsed = $read.Out | ConvertFrom-Json } catch { $parsed = $null }
  if ($parsed -isnot [Management.Automation.PSCustomObject]) { Fail "the secret $($Global:SecretId) does not hold one JSON object of names and values - nothing was changed." }
  foreach ($p in $parsed.PSObject.Properties) { $values[$p.Name] = [string]$p.Value }
  $read = $null; $parsed = $null
  return $values
}

# Puts the secret's whole value again (aws secretsmanager put-secret-value), with the given names
# changed. The value reaches the AWS command line as a file only your Windows account can read, in
# your own temporary folder, blanked and deleted as soon as AWS has it; never as an argument, so no
# process list or log shows it.
function Set-AppSecretValues([hashtable]$changes) {
  foreach ($name in $changes.Keys) {
    if (-not (Test-SecretName $name)) { Fail "$name may not be in the secret (it is not one of the names the secret holds) - nothing was changed." }
  }
  $values = Get-AppSecret
  foreach ($name in $changes.Keys) { $values[$name] = [string]$changes[$name] }
  $ordered = [ordered]@{}
  foreach ($name in ($values.Keys | Sort-Object)) { $ordered[$name] = $values[$name] }
  $json = $ordered | ConvertTo-Json -Compress
  $file = Join-Path ([IO.Path]::GetTempPath()) ('shakti-secret-' + [guid]::NewGuid().ToString('N') + '.json')
  try {
    [IO.File]::WriteAllText($file, $json, (New-Object Text.UTF8Encoding $false))
    $null = Invoke-Aws @('secretsmanager', 'put-secret-value', '--secret-id', $Global:SecretId, '--secret-string', "file://$file", '--query', 'VersionId') "write the secret $($Global:SecretId)"
  } finally {
    if (Test-Path -LiteralPath $file) {
      [IO.File]::WriteAllText($file, (' ' * $json.Length))
      Remove-Item -LiteralPath $file -Force
    }
    $json = $null; $values = $null; $ordered = $null
  }
  Ok "the secret $($Global:SecretId) holds $(@($changes.Keys) -join ', ')"
}

# The bytes the plain variables take: each name, its value and the sign between.
function Get-PlainBytes([hashtable]$plain) {
  $total = 0
  foreach ($name in $plain.Keys) { $total += [Text.Encoding]::UTF8.GetByteCount($name + '=' + $plain[$name]) }
  return $total
}

# The environment's plain variables as Amplify holds them now (aws amplifygen3 var download), read
# once a run and kept up to date as this script sets them, so the 3 KB check counts every one,
# those set by hand in Amplify's console or from another PC too. The download runs in a folder of
# its own holding a copy of apps/web/amplify.jsonc, so it writes nothing into the repository; every
# NAME=value line it wrote there or printed is read, and the folder is deleted. The download's form
# is the one the trial (ND5) confirms. Plain variables hold no secret (section 3.6).
function Get-AmplifyPlain {
  if ($null -ne $Global:AmplifyPlain) { return $Global:AmplifyPlain }
  $folder = Join-Path ([IO.Path]::GetTempPath()) ('shakti-variables-' + [guid]::NewGuid().ToString('N'))
  $null = New-Item -ItemType Directory -Path $folder
  try {
    Copy-Item -LiteralPath (Join-Path $Global:Repo 'apps\web\amplify.jsonc') -Destination $folder
    Push-Location $folder
    try { $result = Invoke-AwsCapture @('amplifygen3', 'var', 'download', '--env', $Global:BosEnvironment, '--region', $Global:Region) }
    finally { Pop-Location }
    if ($result.Code -ne 0) { Fail "Amplify refused to list the $($Global:BosEnvironment) environment's variables - nothing was changed. Check the AWS command line is 2.39.4 or later and signed in." }
    $lines = @($result.Out -split "`r?`n")
    foreach ($file in @(Get-ChildItem -LiteralPath $folder -Recurse -File -Force | Where-Object { $_.Name -ne 'amplify.jsonc' })) {
      $lines += [IO.File]::ReadAllLines($file.FullName)
    }
  } finally {
    Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue
  }
  $plain = @{}
  foreach ($line in $lines) {
    if ($line -match '^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$') {
      $name = $Matches[1]
      $value = $Matches[2].Trim()
      if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
        $value = $value.Substring(1, $value.Length - 2)
      }
      $plain[$name] = $value
    }
  }
  $Global:AmplifyPlain = $plain
  return $plain
}

# One plain Amplify variable of the environment (aws amplifygen3 var set), refused when the
# environment's variables as Amplify holds them, with this one changed, would pass 3 KB.
function Set-PlainVariable($vault, [string]$name, [string]$value) {
  if ($Global:PlainVariables -notcontains $name) { Fail "$name is not a plain variable (it belongs in the secret) - nothing was changed." }
  $current = Get-AmplifyPlain
  $plain = @{}
  foreach ($key in @($current.Keys)) { $plain[$key] = $current[$key] }
  $plain[$name] = $value
  $bytes = Get-PlainBytes $plain
  if ($bytes -gt $Global:PlainLimitBytes) { Fail "the plain variables would take $bytes bytes, over the $($Global:PlainLimitBytes) allowed - $name was not set." }
  # `aws amplifygen3` reads the app from apps/web/amplify.jsonc, so it runs there. The command's
  # form is the one the trial (ND5) confirms.
  Push-Location (Join-Path $Global:Repo 'apps\web')
  try { $result = Invoke-AwsCapture @('amplifygen3', 'var', 'set', '--env', $Global:BosEnvironment, '--name', $name, '--value', $value, '--region', $Global:Region) }
  finally { Pop-Location }
  if ($result.Code -ne 0) { Fail "Amplify refused the variable $name. Check the AWS command line is 2.39.4 or later and signed in." }
  $current[$name] = $value
  Set-VaultValue $vault "plain:$name" $value
  Ok "Amplify variable $name ($bytes of $($Global:PlainLimitBytes) bytes used)"
}

# One secret of the GitHub environment named like the Amplify one, given to gh on its standard
# input, never on its command line. gh reads GH_TOKEN when it is set.
function Set-GhEnvSecret([string]$name, [string]$value) {
  $value | & $Global:Gh secret set $name --env $Global:BosEnvironment --repo $Global:GhRepo | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail "GitHub refused the secret $name. Check the sign-in can write the environment's secrets." }
  Ok "GitHub $($Global:BosEnvironment) secret $name"
}

# One variable of that GitHub environment: a project's reference or a role's ARN, never a secret.
function Set-GhEnvVariable([string]$name, [string]$value) {
  & $Global:Gh variable set $name --env $Global:BosEnvironment --repo $Global:GhRepo --body $value | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail "GitHub refused the variable $name. Check the sign-in can write the environment's variables." }
  Ok "GitHub $($Global:BosEnvironment) variable $name"
}

# Signs in to a database through the pooler with the certificate checked; returns the user name.
function Test-Database([string]$url, [string]$caText) {
  $env:SIGN_IN_URL = $url
  $env:SIGN_IN_CA = $caText
  try {
    $out = & $Global:Node (Join-Path $Global:Repo 'packages\db\src\sign-in-check.ts')
  } finally {
    Remove-Item Env:SIGN_IN_URL, Env:SIGN_IN_CA -ErrorAction SilentlyContinue
  }
  if ($LASTEXITCODE -ne 0) { return $null }
  return ($out | ConvertFrom-Json)
}
