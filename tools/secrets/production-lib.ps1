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

# The AWS command line, signed in (aws login) as the account's administrator. Answers what AWS
# printed, which the caller never shows when it carries a value; stops the script when AWS refuses.
function Invoke-Aws([string[]]$arguments, [string]$what) {
  $out = & aws @arguments --region $Global:Region --output text 2>$null
  if ($LASTEXITCODE -ne 0) { Fail "AWS refused to $what. Sign in again with aws login, then run the script again." }
  return ($out | Out-String).Trim()
}

# Whether a name may be one of the secret's: the secret's form, and never a plain or refused name.
function Test-SecretName([string]$name) {
  if ($name -cnotmatch '^[A-Z][A-Z0-9_]*$') { return $false }
  if ($Global:PlainVariables -contains $name -or $Global:RefusedSecretNames -contains $name) { return $false }
  foreach ($prefix in $Global:RefusedSecretPrefixes) { if ($name.StartsWith($prefix)) { return $false } }
  return $true
}

# The secret's current value as a name-to-value table; empty while the secret holds no value.
function Get-AppSecret {
  $null = Invoke-Aws @('secretsmanager', 'describe-secret', '--secret-id', $Global:SecretId, '--query', 'Name') "read the secret $($Global:SecretId) (create the stack infra/aws/app.yaml for $($Global:BosEnvironment) first)"
  $text = & aws secretsmanager get-secret-value --secret-id $Global:SecretId --query SecretString --output text --region $Global:Region 2>$null
  $values = @{}
  if ($LASTEXITCODE -ne 0) { return $values }
  $text = ($text | Out-String).Trim()
  if ($text -eq '') { return $values }
  $parsed = $text | ConvertFrom-Json
  foreach ($p in $parsed.PSObject.Properties) { $values[$p.Name] = [string]$p.Value }
  return $values
}

# Puts the secret's whole value again (aws secretsmanager put-secret-value), with the given names
# changed. The value reaches the AWS command line as a file only your Windows account can read, in
# your own temporary folder, blanked and deleted as soon as AWS has it; never as an argument, so no
# process list or log shows it.
function Set-AppSecretValues([hashtable]$changes) {
  foreach ($name in $changes.Keys) {
    if (-not (Test-SecretName $name)) { Fail "$name may not be in the secret (it is a plain variable or a refused name) - nothing was changed." }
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

# One plain Amplify variable of the environment (aws amplifygen3 var set). The vault keeps every
# plain value these scripts set, so their sum is checked against 3 KB before anything is set.
function Set-PlainVariable($vault, [string]$name, [string]$value) {
  if ($Global:PlainVariables -notcontains $name) { Fail "$name is not a plain variable (it belongs in the secret) - nothing was changed." }
  $plain = @{}
  foreach ($key in @($vault.Keys)) {
    if ($key.StartsWith('plain:')) { $plain[$key.Substring(6)] = Get-VaultValue $vault $key }
  }
  $plain[$name] = $value
  $bytes = Get-PlainBytes $plain
  if ($bytes -gt $Global:PlainLimitBytes) { Fail "the plain variables would take $bytes bytes, over the $($Global:PlainLimitBytes) allowed - $name was not set." }
  # `aws amplifygen3` reads the app from apps/web/amplify.jsonc, so it runs there. The command's
  # form is the one the trial (ND5) confirms.
  Push-Location (Join-Path $Global:Repo 'apps\web')
  try {
    & aws amplifygen3 var set --env $Global:BosEnvironment --name $name --value $value --region $Global:Region 2>$null | Out-Null
    $code = $LASTEXITCODE
  } finally { Pop-Location }
  if ($code -ne 0) { Fail "Amplify refused the variable $name. Check the AWS command line is 2.39.4 or later and signed in." }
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
