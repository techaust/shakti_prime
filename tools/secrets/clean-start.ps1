# The clean start (docs/runbooks/deploy.md, "The clean start"): empties production's database once,
# before the group's first real record, and makes it again as on its first day. Before that it only
# looks, as often as you like: a look changes nothing.
# It asks for the address and the password here, hands them to the tool for this one run, and shows
# neither. The tool asks everything else itself, and nothing here answers a question for you.
#
# Before running: the commit the site runs is checked out here with nothing changed and its packages
# installed; the AWS command line is signed in with set-aws-login.ps1 as the account's
# administrator; the PostgreSQL 17 tools are installed; Supabase's CA certificate is downloaded.
# Run:  powershell -ExecutionPolicy Bypass -File "<repository>\tools\secrets\clean-start.ps1"
$ErrorActionPreference = 'Stop'
if (-not $env:AWS_PROFILE) { $env:AWS_PROFILE = 'shakti' }
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }

$what = (Read-Host 'Type look to look only, empty to empty the database, or back to make room for its copy').Trim()
if ($what -cne 'look' -and $what -cne 'empty' -and $what -cne 'back') {
  Write-Host 'RESULT: none of the three words was typed - nothing was changed.' -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}
$defaultCert = Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021.crt'
$cert = Read-Host "Path of the project's CA certificate (Enter for $defaultCert)"
if ([string]::IsNullOrWhiteSpace($cert)) { $cert = $defaultCert }
if (-not (Test-Path -LiteralPath $cert)) {
  Write-Host "RESULT: no file at $cert - nothing was changed." -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}
$projectRef = (Read-Host "The project's reference (Supabase, Project Settings, General: twenty lower-case letters)").Trim()
$poolerHost = (Read-Host 'Session pooler host (Supabase, Connect, Session pooler; for example aws-1-ap-south-1.pooler.supabase.com)').Trim()
$tools = (Read-Host 'Folder of the PostgreSQL 17 tools (Enter when they are on the PATH)').Trim('"', ' ')

$s = Read-Host 'Paste the database password from your password manager (typing stays hidden)' -AsSecureString
$b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
$password = [Uri]::EscapeDataString([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b))
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)
$env:DATABASE_URL_MIGRATOR = "postgresql://postgres.$($projectRef):$($password)@$($poolerHost):5432/postgres"
$password = $null
$env:DATABASE_CA_CERT = [IO.File]::ReadAllText($cert)
if ($tools -ne '') { $env:PG_TOOLS = $tools }

Push-Location (Join-Path $repo 'packages\db')
try {
  & $node --import tsx src\clean-start\command.ts $what
} finally {
  Pop-Location
  Remove-Item Env:DATABASE_URL_MIGRATOR, Env:DATABASE_CA_CERT, Env:PG_TOOLS -ErrorAction SilentlyContinue
}
Read-Host 'Press Enter to close'
