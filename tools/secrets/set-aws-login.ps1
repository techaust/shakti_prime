# Signs the AWS command line in for the owner's scripts in this folder (docs/03-roadmap-appendix/
# new-deployment.md section 5): `aws login` in the browser, as an administrator of the account,
# into the profile `shakti` (region ap-south-1), which every script here uses. No access key is
# made, typed or kept: `aws login` gives the command line short-lived credentials, and running this
# script again signs in again when they run out. Prints one RESULT line.
#   powershell -ExecutionPolicy Bypass -File "<repository>\tools\secrets\set-aws-login.ps1"
$ErrorActionPreference = 'Stop'
$aws = (Get-Command aws -ErrorAction SilentlyContinue).Source
if (-not $aws) { $aws = 'C:\Program Files\Amazon\AWSCLIV2\aws.exe' }
if (-not (Test-Path -LiteralPath $aws)) { Write-Host 'RESULT: failed - the AWS CLI is not installed'; exit 1 }

# Amplify's commands (`aws amplifygen3`) need 2.39.4 or later. The preference is 'Continue' around
# each call whose error text is redirected: Windows PowerShell 5.1, with 'Stop', turns that text
# into an error that ends the script before its RESULT line.
$ErrorActionPreference = 'Continue'
$version = (& $aws --version 2>&1 | Out-String).Trim()
$ErrorActionPreference = 'Stop'
if ($version -notmatch '^aws-cli/2\.(\d+)\.(\d+)' -or [int]$Matches[1] -lt 39 -or ([int]$Matches[1] -eq 39 -and [int]$Matches[2] -lt 4)) {
  Write-Host "RESULT: failed - the AWS CLI is $version; install 2.39.4 or later from AWS's page, then run this again"
  exit 1
}

& $aws configure set region ap-south-1 --profile shakti
& $aws login --profile shakti
if ($LASTEXITCODE -ne 0) { Write-Host 'RESULT: failed - the sign-in in the browser did not finish'; exit 1 }

$ErrorActionPreference = 'Continue'
$arn = & $aws sts get-caller-identity --profile shakti --query Arn --output text 2>$null
$code = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($code -ne 0 -or -not $arn) { Write-Host 'RESULT: failed - AWS does not accept the sign-in; run this again'; exit 1 }
Write-Host "RESULT: ok - signed in as $arn, profile shakti, region ap-south-1"
