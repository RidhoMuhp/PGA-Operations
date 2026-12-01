<#
.SYNOPSIS
  Read-only Production health, Git, service, port, and database connectivity status check.
  Delegates directly to scripts/deploy-production.ps1 -Status to avoid duplicated logic.
#>
[CmdletBinding()]
param(
  [string]$ProductionPath = "D:\PGA\applications\PGA"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$deployScript = Join-Path $PSScriptRoot "deploy-production.ps1"
if (-not (Test-Path $deployScript)) {
  throw "Script utama tidak ditemukan: $deployScript"
}

& $deployScript -Status -ProductionPath $ProductionPath
exit $LASTEXITCODE
