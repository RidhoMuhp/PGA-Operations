<#
.SYNOPSIS
  Safely promotes verified commits from local branch 'development' to 'main' (fast-forward only).

.DESCRIPTION
  Runs strictly inside D:\PGA\applications\PGA-Development.
  - Verifies clean working tree, valid origin remote, and fast-forward ancestry from origin/main.
  - Shows exact commit list and file diff summary.
  - Requires explicit operator confirmation before updating main and pushing to origin.
  - Never runs git reset --hard, force push, destructive rebase, or deletes branches.
#>
[CmdletBinding()]
param(
  [string]$DevelopmentPath = "D:\PGA\applications\PGA-Development",
  [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ExpectedRemoteRegex = "github\.com[:/]RidhoMuhp/PGA-Operations(\.git)?$"
$ResolvedDevPath = [System.IO.Path]::GetFullPath($DevelopmentPath).TrimEnd("\")
$ForbiddenProdPath = [System.IO.Path]::GetFullPath("D:\PGA\applications\PGA").TrimEnd("\")

if ($ResolvedDevPath -ieq $ForbiddenProdPath) {
  throw "Script promosi tidak boleh dijalankan di folder Production ($ForbiddenProdPath)."
}
if (-not (Test-Path (Join-Path $ResolvedDevPath ".git"))) {
  throw "Folder Development bukan repository Git yang valid: $ResolvedDevPath"
}

function Invoke-Git {
  param([string[]]$GitArgs)
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $out = & git -C $ResolvedDevPath @GitArgs 2>&1
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $text = (($out | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine).Trim()
  if ($exitCode -ne 0) {
    throw ("Git command failed (git {0}): {1}" -f ($GitArgs -join " "), $text)
  }
  return $text
}

$remoteUrl = Invoke-Git @("remote", "get-url", "origin")
if ($remoteUrl -notmatch $ExpectedRemoteRegex) {
  throw "Remote origin tidak sesuai repository PGA: $remoteUrl"
}

$activeBranch = Invoke-Git @("rev-parse", "--abbrev-ref", "HEAD")
if ($activeBranch -ne "development") {
  throw "Branch aktif di PGA-Development adalah '$activeBranch'. Pindah ke branch 'development' terlebih dahulu."
}

$status = Invoke-Git @("status", "--porcelain")
if (-not [string]::IsNullOrWhiteSpace($status)) {
  throw "Working tree PGA-Development tidak bersih. Commit atau rapikan perubahan sebelum promosi ke main."
}

Write-Host "Mengambil status terbaru dari remote origin..." -ForegroundColor Cyan
Invoke-Git @("fetch", "origin") | Out-Null

$devHead = Invoke-Git @("rev-parse", "development")
$originMain = Invoke-Git @("rev-parse", "origin/main")

# Ensure origin/main is an ancestor of development (strict fast-forward check)
& git -C $ResolvedDevPath merge-base --is-ancestor $originMain $devHead
if ($LASTEXITCODE -ne 0) {
  throw "Branch 'development' TIDAK berasal dari commit terbaru 'origin/main'. Selesaikan sinkronisasi/konflik terlebih dahulu secara manual."
}

if ($devHead -eq $originMain) {
  Write-Host "Branch 'development' sudah sama dengan 'origin/main' ($(Invoke-Git @('rev-parse','--short','HEAD'))). Tidak ada commit baru untuk dipromosikan." -ForegroundColor Green
  exit 0
}

$commits = Invoke-Git @("log", "--oneline", "$originMain..$devHead")
$diffStat = Invoke-Git @("diff", "--stat", "$originMain..$devHead")

Write-Host ""
Write-Host "============== RINGKASAN PROMOSI development -> main ==============" -ForegroundColor Yellow
Write-Host ("Origin main     : {0}" -f (Invoke-Git @("rev-parse", "--short", "origin/main")))
Write-Host ("Target commit   : {0}" -f (Invoke-Git @("rev-parse", "--short", "development")))
Write-Host ""
Write-Host "Daftar Commit:" -ForegroundColor Cyan
Write-Host $commits
Write-Host ""
Write-Host "Ringkasan File Berubah:" -ForegroundColor Cyan
Write-Host $diffStat
Write-Host "===================================================================" -ForegroundColor Yellow

if ($DryRun) {
  Write-Host "[DryRun] Pemeriksaan lolos. Tidak ada perubahan branch atau push dilakukan." -ForegroundColor Green
  exit 0
}

$confirm = Read-Host "Ketik PROMOTE untuk fast-forward main dan push ke origin (development & main)"
if ($confirm -ne "PROMOTE") {
  Write-Host "Promosi dibatalkan oleh operator." -ForegroundColor Yellow
  exit 0
}

try {
  Write-Host "1/4 Push branch development ke origin..." -ForegroundColor Cyan
  Invoke-Git @("push", "origin", "development") | Out-Null

  Write-Host "2/4 Pindah ke branch main dan fast-forward dari origin/main..." -ForegroundColor Cyan
  Invoke-Git @("checkout", "main") | Out-Null
  Invoke-Git @("merge", "--ff-only", "origin/main") | Out-Null

  Write-Host "3/4 Fast-forward main ke development..." -ForegroundColor Cyan
  Invoke-Git @("merge", "--ff-only", "development") | Out-Null

  Write-Host "4/4 Push branch main ke origin..." -ForegroundColor Cyan
  Invoke-Git @("push", "origin", "main") | Out-Null
} finally {
  # Always return Development workspace back to 'development' branch
  & git -C $ResolvedDevPath checkout development 2>$null | Out-Null
}

Write-Host ""
Write-Host "Promosi BERHASIL! Branch 'main' di origin kini berada di $(Invoke-Git @('rev-parse','--short','origin/main'))." -ForegroundColor Green
Write-Host "Langkah berikutnya: jalankan preflight Production via .\scripts\deploy-production.ps1 -Preflight" -ForegroundColor Cyan
