<#
.SYNOPSIS
  Safe, manual Production deployment, preflight, status, and rollback utility for PGA Operations.

.DESCRIPTION
  Follows docs/Instruksi_Antigravity_Automasi_Update_PGA.md:
  - Controlled-downtime release (backup -> stop PGA-Next -> fast-forward pull -> npm ci -> npm run build -> start -> health check)
  - Never touches PostgreSQL data/schema, never restarts PostgreSQL, never modifies NSSM config,
    never reads/prints/overwrites .env.local or secrets, and never runs destructive Git commands (no git reset --hard or force push).

.EXAMPLE
  .\scripts\deploy-production.ps1 -Status
  .\scripts\deploy-production.ps1 -Preflight
  .\scripts\deploy-production.ps1 -Deploy
  .\scripts\deploy-production.ps1 -Rollback
  .\scripts\deploy-production.ps1 -Rollback -BackupId 20261201-090000-681899d
#>
[CmdletBinding(DefaultParameterSetName = "Status")]
param(
  [Parameter(ParameterSetName = "Status")]
  [switch]$Status,

  [Parameter(ParameterSetName = "Preflight")]
  [switch]$Preflight,

  [Parameter(ParameterSetName = "Deploy")]
  [switch]$Deploy,

  [Parameter(ParameterSetName = "Rollback")]
  [switch]$Rollback,

  [Parameter(ParameterSetName = "Rollback")]
  [string]$BackupId = "",

  [string]$ProductionPath = "D:\PGA\applications\PGA",
  [string]$BackupRoot = "D:\PGA\backups\deployments",
  [string]$LogRoot = "D:\PGA\logs\deployments",
  [string]$ServiceName = "PGA-Next",
  [string]$PostgresServiceName = "postgresql-x64-18",
  [string]$NssmPath = "C:\Tools\nssm-2.24\win64\nssm.exe",
  [int]$ProductionPort = 3000,
  [double]$MinFreeDiskGB = 2.0
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ExpectedRemoteRegex = "github\.com[:/]RidhoMuhp/PGA-Operations(\.git)?$"
$ForbiddenDevPath = [System.IO.Path]::GetFullPath("D:\PGA\applications\PGA-Development").TrimEnd("\")
$ResolvedProdPath = [System.IO.Path]::GetFullPath($ProductionPath).TrimEnd("\")

$Mode = if ($Deploy) { "Deploy" } elseif ($Rollback) { "Rollback" } elseif ($Preflight) { "Preflight" } else { "Status" }
$RunStartedAt = Get-Date
$TimestampId = $RunStartedAt.ToString("yyyyMMdd-HHmmss")

if (-not (Test-Path $LogRoot)) {
  New-Item -ItemType Directory -Path $LogRoot -Force | Out-Null
}
$LogFile = Join-Path $LogRoot ("deploy-" + $Mode.ToLowerInvariant() + "-" + $TimestampId + ".log")
$LockFile = Join-Path $LogRoot ".deploy.lock"

function Write-Log {
  param(
    [string]$Message,
    [ValidateSet("INFO", "OK", "WARN", "ERROR")]
    [string]$Level = "INFO"
  )
  $stamp = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  $line = "[$stamp] [$Level] $Message"
  Add-Content -Path $LogFile -Value $line -Encoding UTF8
  switch ($Level) {
    "OK"    { Write-Host $line -ForegroundColor Green }
    "WARN"  { Write-Host $line -ForegroundColor Yellow }
    "ERROR" { Write-Host $line -ForegroundColor Red }
    default { Write-Host $line }
  }
}

function Invoke-Stage {
  param(
    [string]$Name,
    [scriptblock]$Action
  )
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  Write-Log "START stage: $Name" "INFO"
  try {
    $result = & $Action
    $sw.Stop()
    Write-Log ("PASS stage: {0} ({1:N2}s)" -f $Name, $sw.Elapsed.TotalSeconds) "OK"
    return $result
  } catch {
    $sw.Stop()
    Write-Log ("FAIL stage: {0} ({1:N2}s) - {2}" -f $Name, $sw.Elapsed.TotalSeconds, $_.Exception.Message) "ERROR"
    throw
  }
}

function Test-IsAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-CleanNssmValue {
  param([string]$Property)
  if (-not (Test-Path $NssmPath)) { return "" }
  $raw = (& $NssmPath get $ServiceName $Property 2>$null) -join ""
  # NSSM sometimes emits UTF-16 null bytes in PowerShell pipes; strip them cleanly
  return ($raw -replace "`0", "").Trim()
}

function Get-GitOutput {
  param([string[]]$GitArgs)
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $output = & git -C $ResolvedProdPath @GitArgs 2>&1
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $text = (($output | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine).Trim()
  if ($exitCode -ne 0) {
    throw ("Git command failed (git {0}): {1}" -f ($GitArgs -join " "), $text)
  }
  return $text
}

function Invoke-NativeCommand {
  param(
    [string]$Executable,
    [string[]]$Arguments,
    [string]$WorkingDirectory
  )
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  Push-Location $WorkingDirectory
  try {
    & $Executable @Arguments 2>&1 | ForEach-Object { Write-Host $_.ToString() }
    $exitCode = $LASTEXITCODE
  } finally {
    Pop-Location
    $ErrorActionPreference = $prevEap
  }
  if ($exitCode -ne 0) {
    throw ("Perintah gagal ({0} {1}) dengan exit code {2}" -f $Executable, ($Arguments -join " "), $exitCode)
  }
}

function Get-AllowedDirtyItems {
  param([string]$PorcelainOutput)
  $allowed = @(".env.local", ".env.local.backup", "logs/", "logs")
  $disallowed = @()
  if ([string]::IsNullOrWhiteSpace($PorcelainOutput)) { return $disallowed }
  foreach ($line in ($PorcelainOutput -split "`r?`n")) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $status = $line.Substring(0, [Math]::Min(2, $line.Length))
    $itemPath = $line.Substring([Math]::Min(3, $line.Length)).Trim()
    if ($status -eq "??" -and ($allowed -contains $itemPath -or $itemPath -like "logs/*")) {
      continue
    }
    $disallowed += $line
  }
  return $disallowed
}

function Test-ProductionHealth {
  param(
    [int]$TimeoutSeconds = 30,
    [switch]$RequireApiHealth
  )
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $lastError = "Belum ada respons"

  while ((Get-Date) -lt $deadline) {
    $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if (-not $svc -or $svc.Status -ne "Running") {
      $lastError = "Service $ServiceName tidak berstatus Running"
      Start-Sleep -Seconds 2
      continue
    }

    $portOpen = Get-NetTCPConnection -LocalPort $ProductionPort -State Listen -ErrorAction SilentlyContinue
    if (-not $portOpen) {
      $lastError = "Port $ProductionPort belum listen"
      Start-Sleep -Seconds 2
      continue
    }

    try {
      $healthResp = Invoke-WebRequest -Uri "http://127.0.0.1:$ProductionPort/api/health" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
      if ($healthResp.StatusCode -eq 200) {
        $json = $healthResp.Content | ConvertFrom-Json
        if ($json.status -eq "ok" -and $json.database -eq "connected") {
          return @{
            Ok = $true
            Mode = "/api/health"
            Detail = "HTTP 200 | database connected"
          }
        }
        $lastError = "Respons /api/health degraded ($($healthResp.Content))"
      }
    } catch {
      $statusCode = $null
      if ($_.Exception.Response) {
        $statusCode = [int]$_.Exception.Response.StatusCode
      }
      if (-not $RequireApiHealth -and ($statusCode -eq 401 -or $statusCode -eq 404)) {
        try {
          $loginResp = Invoke-WebRequest -Uri "http://127.0.0.1:$ProductionPort/login" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
          if ($loginResp.StatusCode -eq 200) {
            return @{
              Ok = $true
              Mode = "/login (legacy pre-/api/health)"
              Detail = "HTTP 200 pada /login (commit aktif belum memiliki endpoint /api/health)"
            }
          }
        } catch {
          $lastError = $_.Exception.Message
        }
      } else {
        $lastError = if ($statusCode) { "HTTP $statusCode pada /api/health" } else { $_.Exception.Message }
      }
    }

    Start-Sleep -Seconds 2
  }

  return @{
    Ok = $false
    Mode = "/api/health"
    Detail = $lastError
  }
}

function Run-PreflightChecks {
  param([switch]$StrictForMutation)

  $failures = @()
  $warnings = @()
  $info = [ordered]@{}

  # 1. Privilege check
  $isAdmin = Test-IsAdministrator
  $info["IsAdministrator"] = $isAdmin
  if (-not $isAdmin) {
    if ($StrictForMutation) {
      $failures += "Script harus dijalankan sebagai Administrator untuk mengelola service $ServiceName."
    } else {
      $warnings += "Shell saat ini bukan Administrator (cukup untuk read-only, tetapi -Deploy/-Rollback memerlukan Run as Administrator)."
    }
  }

  # 2. Path guard
  if ($ResolvedProdPath -ieq $ForbiddenDevPath) {
    $failures += "Path target menunjuk ke folder Development ($ForbiddenDevPath). Ditolak."
  }
  if (-not (Test-Path $ResolvedProdPath)) {
    $failures += "Folder Production tidak ditemukan: $ResolvedProdPath"
  } elseif (-not (Test-Path (Join-Path $ResolvedProdPath ".git"))) {
    $failures += "Folder target bukan repository Git: $ResolvedProdPath"
  }

  # 3. Git remote check
  $remoteUrl = ""
  if (Test-Path (Join-Path $ResolvedProdPath ".git")) {
    try {
      $remoteUrl = Get-GitOutput @("remote", "get-url", "origin")
      $info["RemoteOrigin"] = $remoteUrl
      if ($remoteUrl -notmatch $ExpectedRemoteRegex) {
        $failures += "Remote origin tidak sesuai repository PGA: $remoteUrl"
      }
    } catch {
      $failures += "Gagal membaca remote origin: $($_.Exception.Message)"
    }
  }

  # 4. Active branch must be main (or allow detached HEAD only during Rollback)
  $branch = ""
  $currentCommit = ""
  if (Test-Path (Join-Path $ResolvedProdPath ".git")) {
    try {
      $branch = Get-GitOutput @("rev-parse", "--abbrev-ref", "HEAD")
      $currentCommit = Get-GitOutput @("rev-parse", "--short", "HEAD")
      $currentCommitFull = Get-GitOutput @("rev-parse", "HEAD")
      $info["Branch"] = $branch
      $info["CurrentCommit"] = $currentCommit
      $info["CurrentCommitFull"] = $currentCommitFull
      if ($Mode -ne "Rollback" -and $branch -ne "main") {
        $failures += "Branch aktif di Production adalah '$branch', harus 'main'."
      }
    } catch {
      $failures += "Gagal membaca branch/commit aktif: $($_.Exception.Message)"
    }
  }

  # 5. Clean working tree (ignoring allowed local files)
  if (Test-Path (Join-Path $ResolvedProdPath ".git")) {
    try {
      $porcelain = Get-GitOutput @("status", "--porcelain")
      $dirty = @(Get-AllowedDirtyItems -PorcelainOutput $porcelain)
      $info["DirtyItems"] = $dirty
      if ($dirty.Count -gt 0) {
        $failures += ("Working tree Production kotor ({0} item): {1}" -f $dirty.Count, ($dirty -join "; "))
      }
    } catch {
      $failures += "Gagal memeriksa git status: $($_.Exception.Message)"
    }
  }

  # 6. Fetch origin/main & resolve target commit
  $targetCommit = ""
  $targetCommitFull = ""
  $pendingCommits = @()
  if ($failures.Count -eq 0 -or (Test-Path (Join-Path $ResolvedProdPath ".git"))) {
    try {
      if ($Mode -ne "Status") {
        Get-GitOutput @("fetch", "origin", "main") | Out-Null
      }
      $targetCommit = Get-GitOutput @("rev-parse", "--short", "origin/main")
      $targetCommitFull = Get-GitOutput @("rev-parse", "origin/main")
      $info["TargetCommit"] = $targetCommit
      $info["TargetCommitFull"] = $targetCommitFull
      if ($currentCommitFull -and $targetCommitFull) {
        $logRange = Get-GitOutput @("log", "--oneline", "$currentCommitFull..$targetCommitFull")
        if (-not [string]::IsNullOrWhiteSpace($logRange)) {
          $pendingCommits = $logRange -split "`r?`n"
        }
      }
      $info["PendingCommits"] = $pendingCommits
    } catch {
      $failures += "Gagal mengambil/memeriksa origin/main: $($_.Exception.Message)"
    }
  }

  # 7. Concurrent deployment lock check
  if (Test-Path $LockFile) {
    $failures += "Ditemukan lock file deployment aktif ($LockFile). Pastikan tidak ada proses deploy lain yang sedang berjalan."
  }

  # 8. Node.js & npm availability
  try {
    $nodeVer = (& node -v 2>$null)
    $npmVer = (& npm -v 2>$null)
    if (-not $nodeVer -or -not $npmVer) { throw "Node/npm tidak ditemukan di PATH" }
    $info["NodeVersion"] = $nodeVer.Trim()
    $info["NpmVersion"] = $npmVer.Trim()
  } catch {
    $failures += "Node.js atau npm tidak tersedia: $($_.Exception.Message)"
  }

  # 9. PostgreSQL service running (never restart)
  $pgSvc = Get-Service -Name $PostgresServiceName -ErrorAction SilentlyContinue
  $info["PostgresStatus"] = if ($pgSvc) { [string]$pgSvc.Status } else { "NotFound" }
  if (-not $pgSvc -or $pgSvc.Status -ne "Running") {
    $failures += "Service PostgreSQL ($PostgresServiceName) tidak berstatus Running."
  }

  # 10. NSSM & PGA-Next service config verification (read-only, no secrets)
  $nssmSvc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
  $info["ServiceStatus"] = if ($nssmSvc) { [string]$nssmSvc.Status } else { "NotFound" }
  if (-not (Test-Path $NssmPath)) {
    $failures += "NSSM executable tidak ditemukan di $NssmPath"
  }
  if (-not $nssmSvc) {
    $failures += "Windows service $ServiceName tidak ditemukan."
  } else {
    $appDir = Get-CleanNssmValue -Property "AppDirectory"
    $info["NssmAppDirectory"] = $appDir
    if ($appDir -and ([System.IO.Path]::GetFullPath($appDir).TrimEnd("\") -ine $ResolvedProdPath)) {
      $failures += "AppDirectory NSSM ($appDir) tidak cocok dengan ProductionPath ($ResolvedProdPath)."
    }
  }

  # 11. .env.local existence ONLY (never read/print contents)
  $envPath = Join-Path $ResolvedProdPath ".env.local"
  $envExists = Test-Path $envPath
  $info["EnvLocalExists"] = $envExists
  if (-not $envExists) {
    $failures += "File .env.local tidak ditemukan di $ResolvedProdPath."
  }

  # 12. Disk free space
  $driveLetter = $ResolvedProdPath.Substring(0, 1)
  $drive = Get-PSDrive -Name $driveLetter -ErrorAction SilentlyContinue
  $freeGB = if ($drive) { [math]::Round($drive.Free / 1GB, 2) } else { 0 }
  $info["DiskFreeGB"] = $freeGB
  if ($freeGB -lt $MinFreeDiskGB) {
    $failures += ("Ruang disk {0}: tidak mencukupi ({1} GB tersisa, minimal {2} GB)." -f $driveLetter, $freeGB, $MinFreeDiskGB)
  }

  return @{
    Passed = ($failures.Count -eq 0)
    Failures = $failures
    Warnings = $warnings
    Info = $info
  }
}

function Stop-ProductionService {
  $svc = Get-Service -Name $ServiceName -ErrorAction Stop
  if ($svc.Status -eq "Stopped") {
    Write-Log "Service $ServiceName sudah dalam keadaan Stopped." "INFO"
    return
  }
  & $NssmPath stop $ServiceName | Out-Null
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline) {
    $svc.Refresh()
    if ($svc.Status -eq "Stopped") { return }
    Start-Sleep -Seconds 1
  }
  throw "Service $ServiceName gagal berhenti dalam 30 detik."
}

function Start-ProductionService {
  $svc = Get-Service -Name $ServiceName -ErrorAction Stop
  if ($svc.Status -ne "Running") {
    & $NssmPath start $ServiceName | Out-Null
  }
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline) {
    $svc.Refresh()
    if ($svc.Status -eq "Running") { return }
    Start-Sleep -Seconds 1
  }
  throw "Service $ServiceName gagal masuk status Running dalam 30 detik."
}

function New-DeploymentBackup {
  param(
    [string]$PreviousCommitFull,
    [string]$PreviousCommitShort,
    [string]$TargetCommitFull
  )
  if (-not (Test-Path $BackupRoot)) {
    New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
  }
  $backupId = "{0}-{1}" -f $TimestampId, $PreviousCommitShort
  $backupDir = Join-Path $BackupRoot $backupId
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

  # Backup active .next build if present
  $nextDir = Join-Path $ResolvedProdPath ".next"
  $hasNextBackup = $false
  if (Test-Path $nextDir) {
    Copy-Item -Path $nextDir -Destination (Join-Path $backupDir ".next") -Recurse -Force
    $hasNextBackup = Test-Path (Join-Path $backupDir ".next\BUILD_ID")
    if (-not $hasNextBackup) {
      throw "Verifikasi backup .next gagal (BUILD_ID tidak ditemukan pada hasil salinan)."
    }
  }

  # Backup package manifests for lockfile hash comparison on rollback
  foreach ($manifest in @("package.json", "package-lock.json")) {
    $src = Join-Path $ResolvedProdPath $manifest
    if (Test-Path $src) {
      Copy-Item -Path $src -Destination (Join-Path $backupDir $manifest) -Force
    }
  }

  # Save sanitized metadata ONLY (ZERO secrets, ZERO .env.local content)
  $metadata = [ordered]@{
    BackupId = $backupId
    CreatedAt = (Get-Date).ToString("o")
    ProductionPath = $ResolvedProdPath
    PreviousCommitFull = $PreviousCommitFull
    PreviousCommitShort = $PreviousCommitShort
    TargetCommitFull = $TargetCommitFull
    HasNextBackup = $hasNextBackup
    EnvLocalVerifiedPresent = (Test-Path (Join-Path $ResolvedProdPath ".env.local"))
    NssmMetadata = [ordered]@{
      ServiceName = $ServiceName
      Application = (Get-CleanNssmValue -Property "Application")
      AppDirectory = (Get-CleanNssmValue -Property "AppDirectory")
      AppParameters = (Get-CleanNssmValue -Property "AppParameters")
      AppStdout = (Get-CleanNssmValue -Property "AppStdout")
      AppStderr = (Get-CleanNssmValue -Property "AppStderr")
    }
  }
  $metadataPath = Join-Path $backupDir "metadata.json"
  $metadata | ConvertTo-Json -Depth 5 | Set-Content -Path $metadataPath -Encoding UTF8

  # Verify backup metadata is readable
  $verify = Get-Content -Path $metadataPath -Raw | ConvertFrom-Json
  if ($verify.PreviousCommitFull -ne $PreviousCommitFull) {
    throw "Verifikasi baca metadata backup gagal."
  }

  return @{
    BackupId = $backupId
    BackupDir = $backupDir
    Metadata = $metadata
  }
}

function Restore-FromBackup {
  param(
    [string]$BackupDir,
    [switch]$AlreadyStopped
  )
  $metadataPath = Join-Path $BackupDir "metadata.json"
  if (-not (Test-Path $metadataPath)) {
    throw "File metadata.json tidak ditemukan di $BackupDir"
  }
  $meta = Get-Content -Path $metadataPath -Raw | ConvertFrom-Json
  $targetPrevCommit = [string]$meta.PreviousCommitFull

  if (-not $AlreadyStopped) {
    Invoke-Stage "Stop service $ServiceName untuk rollback" { Stop-ProductionService }
  }

  Invoke-Stage "Checkout commit sebelumnya ($($meta.PreviousCommitShort)) tanpa git reset --hard" {
    $currentHead = Get-GitOutput @("rev-parse", "HEAD")
    if ($currentHead -ne $targetPrevCommit) {
      Get-GitOutput @("checkout", "--quiet", $targetPrevCommit) | Out-Null
    }
  }

  # Check if package-lock.json differs from backup; if so run npm ci
  $backupLock = Join-Path $BackupDir "package-lock.json"
  $liveLock = Join-Path $ResolvedProdPath "package-lock.json"
  if ((Test-Path $backupLock) -and (Test-Path $liveLock)) {
    $h1 = (Get-FileHash $backupLock -Algorithm SHA256).Hash
    $h2 = (Get-FileHash $liveLock -Algorithm SHA256).Hash
    if ($h1 -ne $h2) {
      Invoke-Stage "Sinkronkan node_modules via npm ci untuk rollback" {
        Invoke-NativeCommand -Executable "npm" -Arguments @("ci") -WorkingDirectory $ResolvedProdPath
      }
    }
  }

  Invoke-Stage "Pulihkan folder .next dari backup" {
    $backupNext = Join-Path $BackupDir ".next"
    $liveNext = Join-Path $ResolvedProdPath ".next"
    if (-not (Test-Path $backupNext)) {
      throw "Backup .next tidak tersedia di $BackupDir"
    }
    if (Test-Path $liveNext) {
      Remove-Item -Path $liveNext -Recurse -Force
    }
    Copy-Item -Path $backupNext -Destination $liveNext -Recurse -Force
  }

  Invoke-Stage "Start ulang service $ServiceName setelah rollback" { Start-ProductionService }

  $health = Invoke-Stage "Health check pasca-rollback" {
    Test-ProductionHealth -TimeoutSeconds 30
  }
  if (-not $health.Ok) {
    throw "Health check pasca-rollback gagal: $($health.Detail)"
  }
  Write-Log "Rollback berhasil ke $($meta.PreviousCommitShort) ($($health.Detail))." "OK"
}

# =============================================================================
# MAIN EXECUTION
# =============================================================================

Write-Log "=== PGA Production Manager | Mode: $Mode | Target: $ResolvedProdPath ===" "INFO"
Write-Log "Log file: $LogFile" "INFO"

if ($Mode -eq "Status") {
  $pre = Run-PreflightChecks
  $health = Test-ProductionHealth -TimeoutSeconds 8
  Write-Host ""
  Write-Host "================ PGA PRODUCTION STATUS ================" -ForegroundColor Cyan
  Write-Host ("Path            : {0}" -f $ResolvedProdPath)
  Write-Host ("Branch          : {0}" -f $pre.Info["Branch"])
  Write-Host ("Commit Aktif    : {0}" -f $pre.Info["CurrentCommit"])
  Write-Host ("Commit origin   : {0}" -f $pre.Info["TargetCommit"])
  Write-Host ("Service NSSM    : {0} ({1})" -f $ServiceName, $pre.Info["ServiceStatus"])
  Write-Host ("PostgreSQL      : {0} ({1})" -f $PostgresServiceName, $pre.Info["PostgresStatus"])
  Write-Host (".env.local      : {0}" -f ($(if ($pre.Info["EnvLocalExists"]) { "Ada" } else { "TIDAK ADA" })))
  Write-Host ("Disk Free       : {0} GB" -f $pre.Info["DiskFreeGB"])
  Write-Host ("Health Check    : {0} ({1})" -f ($(if ($health.Ok) { "SEHAT" } else { "GAGAL" }), $health.Detail))
  if ($pre.Info["PendingCommits"] -and $pre.Info["PendingCommits"].Count -gt 0) {
    Write-Host ("Update Tersedia : {0} commit di origin/main" -f $pre.Info["PendingCommits"].Count) -ForegroundColor Yellow
  } else {
    Write-Host "Update Tersedia : Sudah sinkron dengan origin/main" -ForegroundColor Green
  }
  Write-Host "=======================================================" -ForegroundColor Cyan
  Write-Log "Status check selesai (Health OK=$($health.Ok): $($health.Detail))." "INFO"
  exit ($(if ($health.Ok) { 0 } else { 1 }))
}

if ($Mode -eq "Preflight") {
  $pre = Invoke-Stage "Preflight Checks (Read-Only)" { Run-PreflightChecks }
  Write-Host ""
  Write-Host "============== PGA PRODUCTION PREFLIGHT ===============" -ForegroundColor Cyan
  Write-Host ("Branch / Commit : {0} @ {1}" -f $pre.Info["Branch"], $pre.Info["CurrentCommit"])
  Write-Host ("Target Commit   : origin/main @ {0}" -f $pre.Info["TargetCommit"])
  Write-Host ("Service NSSM    : {0} ({1}) | AppDir: {2}" -f $ServiceName, $pre.Info["ServiceStatus"], $pre.Info["NssmAppDirectory"])
  Write-Host ("PostgreSQL      : {0} ({1})" -f $PostgresServiceName, $pre.Info["PostgresStatus"])
  Write-Host ("Node / npm      : {0} / {1}" -f $pre.Info["NodeVersion"], $pre.Info["NpmVersion"])
  Write-Host (".env.local      : {0}" -f ($(if ($pre.Info["EnvLocalExists"]) { "Ada (isi tidak dibaca)" } else { "TIDAK ADA" })))
  Write-Host ("Disk Free       : {0} GB" -f $pre.Info["DiskFreeGB"])
  if ($pre.Info["PendingCommits"] -and $pre.Info["PendingCommits"].Count -gt 0) {
    Write-Host "Commit baru di origin/main:" -ForegroundColor Yellow
    foreach ($c in $pre.Info["PendingCommits"]) { Write-Host "  - $c" }
  } else {
    Write-Host "Commit baru     : Tidak ada (sudah sama dengan origin/main)"
  }
  foreach ($w in $pre.Warnings) { Write-Log $w "WARN" }
  foreach ($f in $pre.Failures) { Write-Log $f "ERROR" }
  Write-Host "=======================================================" -ForegroundColor Cyan

  if (-not $pre.Passed) {
    Write-Log "Preflight GAGAL ($($pre.Failures.Count) masalah kritis)." "ERROR"
    exit 1
  }
  Write-Log "Preflight LOLOS. Tidak ada perubahan yang dilakukan." "OK"
  exit 0
}

if ($Mode -eq "Rollback") {
  $pre = Run-PreflightChecks -StrictForMutation
  if (-not $pre.Passed) {
    foreach ($f in $pre.Failures) { Write-Log $f "ERROR" }
    Write-Log "Preflight Rollback gagal. Tidak ada perubahan dilakukan." "ERROR"
    exit 1
  }

  if (-not (Test-Path $BackupRoot)) {
    Write-Log "Folder backup tidak ditemukan: $BackupRoot" "ERROR"
    exit 1
  }

  $backups = @(Get-ChildItem -Path $BackupRoot -Directory | Sort-Object Name -Descending)
  if ($backups.Count -eq 0) {
    Write-Log "Belum ada backup deployment di $BackupRoot" "ERROR"
    exit 1
  }

  $selectedBackup = if ($BackupId) {
    $backups | Where-Object { $_.Name -eq $BackupId } | Select-Object -First 1
  } else {
    $backups[0]
  }
  if (-not $selectedBackup) {
    Write-Log "Backup ID '$BackupId' tidak ditemukan di $BackupRoot" "ERROR"
    exit 1
  }

  Write-Host ""
  Write-Host "Backup target rollback: $($selectedBackup.FullName)" -ForegroundColor Yellow
  $confirm = Read-Host "Ketik ROLLBACK untuk mengembalikan Production ke backup ini"
  if ($confirm -ne "ROLLBACK") {
    Write-Log "Rollback dibatalkan oleh operator." "WARN"
    exit 0
  }

  Set-Content -Path $LockFile -Value "Rollback started at $TimestampId" -Encoding UTF8
  try {
    Restore-FromBackup -BackupDir $selectedBackup.FullName
    Write-Log "Rollback selesai dengan sukses." "OK"
    exit 0
  } catch {
    Write-Log "Rollback GAGAL: $($_.Exception.Message)" "ERROR"
    exit 1
  } finally {
    Remove-Item -Path $LockFile -Force -ErrorAction SilentlyContinue
  }
}

if ($Mode -eq "Deploy") {
  $pre = Run-PreflightChecks -StrictForMutation
  foreach ($w in $pre.Warnings) { Write-Log $w "WARN" }
  if (-not $pre.Passed) {
    foreach ($f in $pre.Failures) { Write-Log $f "ERROR" }
    Write-Log "Preflight GAGAL. Deployment dibatalkan sebelum menyentuh Production." "ERROR"
    exit 1
  }

  $prevCommitFull = $pre.Info["CurrentCommitFull"]
  $prevCommitShort = $pre.Info["CurrentCommit"]
  $targetCommitFull = $pre.Info["TargetCommitFull"]
  $targetCommitShort = $pre.Info["TargetCommit"]

  Write-Host ""
  Write-Host "============== KONFIRMASI DEPLOY PRODUCTION ==============" -ForegroundColor Yellow
  Write-Host ("Commit Aktif    : {0}" -f $prevCommitShort)
  Write-Host ("Commit Target   : {0} (origin/main)" -f $targetCommitShort)
  if ($pre.Info["PendingCommits"] -and $pre.Info["PendingCommits"].Count -gt 0) {
    Write-Host "Ringkasan Commit:"
    foreach ($c in $pre.Info["PendingCommits"]) { Write-Host "  - $c" }
  } else {
    Write-Host "Catatan         : Commit aktif sudah sama dengan origin/main (rebuild terkontrol)."
  }
  Write-Host "Catatan DB      : Deployment ini TIDAK mengubah/migrasi PostgreSQL."
  Write-Host "==========================================================" -ForegroundColor Yellow

  $confirm = Read-Host "Ketik DEPLOY untuk melanjutkan deployment ke Production"
  if ($confirm -ne "DEPLOY") {
    Write-Log "Deployment dibatalkan oleh operator." "WARN"
    exit 0
  }

  Set-Content -Path $LockFile -Value "Deploy started at $TimestampId" -Encoding UTF8
  $backup = $null
  $serviceStopped = $false

  try {
    $backup = Invoke-Stage "Backup release aktif & metadata NSSM" {
      New-DeploymentBackup -PreviousCommitFull $prevCommitFull -PreviousCommitShort $prevCommitShort -TargetCommitFull $targetCommitFull
    }
    Write-Log "Backup tersimpan di: $($backup.BackupDir)" "INFO"

    Invoke-Stage "Stop service $ServiceName" {
      Stop-ProductionService
      $script:serviceStopped = $true
    }

    Invoke-Stage "Fast-forward git pull origin main" {
      Get-GitOutput @("pull", "--ff-only", "origin", "main") | Out-Null
    }

    Invoke-Stage "Install dependencies (npm ci)" {
      Invoke-NativeCommand -Executable "npm" -Arguments @("ci") -WorkingDirectory $ResolvedProdPath
    }

    Invoke-Stage "Build aplikasi Production (npm run build)" {
      Invoke-NativeCommand -Executable "npm" -Arguments @("run", "build") -WorkingDirectory $ResolvedProdPath
    }

    if (-not (Test-Path (Join-Path $ResolvedProdPath ".env.local"))) {
      throw ".env.local hilang setelah proses update - memicu rollback!"
    }

    Invoke-Stage "Start service $ServiceName" {
      Start-ProductionService
      $script:serviceStopped = $false
    }

    $health = Invoke-Stage "Post-activation health check (Service + Port $ProductionPort + /api/health DB)" {
      Test-ProductionHealth -TimeoutSeconds 35 -RequireApiHealth
    }
    if (-not $health.Ok) {
      throw "Health check gagal setelah aktivasi: $($health.Detail)"
    }

    $activeAfter = Get-GitOutput @("rev-parse", "--short", "HEAD")
    $duration = ((Get-Date) - $RunStartedAt).TotalSeconds

    Write-Host ""
    Write-Host "================ DEPLOYMENT BERHASIL ================" -ForegroundColor Green
    Write-Host ("Commit Sebelum  : {0}" -f $prevCommitShort)
    Write-Host ("Commit Aktif    : {0}" -f $activeAfter)
    Write-Host ("Service Status  : Running ($ServiceName)")
    Write-Host ("Health Check    : OK ({0})" -f $health.Detail)
    Write-Host ("Lokasi Backup   : {0}" -f $backup.BackupDir)
    Write-Host ("Durasi Total    : {0:N1} detik" -f $duration)
    Write-Host ("Log Deployment  : {0}" -f $LogFile)
    Write-Host "=====================================================" -ForegroundColor Green
    Write-Log "DEPLOYMENT BERHASIL ke $activeAfter." "OK"
    exit 0
  } catch {
    $failureReason = $_.Exception.Message
    Write-Log "DEPLOYMENT GAGAL: $failureReason" "ERROR"

    if ($backup -and $backup.BackupDir) {
      Write-Log "Memulai rollback otomatis dari backup: $($backup.BackupDir)" "WARN"
      try {
        Restore-FromBackup -BackupDir $backup.BackupDir -AlreadyStopped:$serviceStopped
        Write-Log "Rollback otomatis berhasil. Production kembali ke $prevCommitShort dan service Running." "WARN"
      } catch {
        Write-Log "CRITICAL: Rollback otomatis gagal ($($_.Exception.Message)). Periksa service $ServiceName segera!" "ERROR"
      }
    } elseif ($serviceStopped) {
      Write-Log "Mencoba menyalakan kembali service $ServiceName..." "WARN"
      try { Start-ProductionService } catch { Write-Log "Gagal menyalakan ulang service: $($_.Exception.Message)" "ERROR" }
    }

    Write-Host ""
    Write-Host "================ DEPLOYMENT GAGAL ===================" -ForegroundColor Red
    Write-Host ("Penyebab        : {0}" -f $failureReason)
    Write-Host ("Log Deployment  : {0}" -f $LogFile)
    if ($backup) { Write-Host ("Lokasi Backup   : {0}" -f $backup.BackupDir) }
    Write-Host "=====================================================" -ForegroundColor Red
    exit 1
  } finally {
    Remove-Item -Path $LockFile -Force -ErrorAction SilentlyContinue
  }
}
