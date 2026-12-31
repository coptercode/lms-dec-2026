# Backup and restore drill for TEST DATA ONLY (lms_test + temp uploaded files).
# HARD GUARD: refuses to touch the development database `lms`.
param(
  [string]$SourceDb = "lms_test",
  [string]$RestoreDb = "lms_restore_verify",
  [string]$PgHost = "localhost",
  [string]$PgPort = "5432",
  [string]$PgUser = "lms"
)

$ErrorActionPreference = "Stop"

# Hard refusal guard: never allow running against `lms` (or anything other than lms_test)
if ($SourceDb -ne "lms_test") {
  Write-Error "REFUSED: backup-restore-test.ps1 may ONLY run against 'lms_test', never '$SourceDb'."
  exit 1
}

$envLine = Get-Content (Join-Path $PSScriptRoot "..\.env") | Where-Object { $_ -match '^TEST_DATABASE_URL=' } | Select-Object -First 1
if (-not $envLine) {
  Write-Error "TEST_DATABASE_URL not found in .env"
  exit 1
}
$testUrl = $envLine.Substring('TEST_DATABASE_URL='.Length).Trim('"')
if ($testUrl -match ':([^:@/]+)@') {
  $env:PGPASSWORD = $Matches[1]
}
if ($testUrl -match '@([^:/]+):(\d+)/') {
  $PgHost = $Matches[1]
  $PgPort = $Matches[2]
}

$pgBin = "C:\Program Files\PostgreSQL\19\bin"
if (-not (Test-Path (Join-Path $pgBin "pg_dump.exe"))) {
  $pgDumpCmd = Get-Command pg_dump -ErrorAction SilentlyContinue
  if ($pgDumpCmd) { $pgBin = Split-Path $pgDumpCmd.Source }
}
$pgDump = Join-Path $pgBin "pg_dump.exe"
$pgRestore = Join-Path $pgBin "pg_restore.exe"
$psql = Join-Path $pgBin "psql.exe"

$tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("lms-backup-drill-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Path $tempDir | Out-Null
$dumpFile = Join-Path $tempDir "lms_test.dump"
$filesSrc = Join-Path $tempDir "files_src"
$filesDst = Join-Path $tempDir "files_restored"
New-Item -ItemType Directory -Path $filesSrc, $filesDst | Out-Null

# Create sample test uploaded file and record SHA-256
$sampleFile = Join-Path $filesSrc "sample-upload.pdf"
[System.IO.File]::WriteAllText($sampleFile, "%PDF-1.4`nbackup-restore-verification-payload")
$srcHash = (Get-FileHash $sampleFile -Algorithm SHA256).Hash

try {
  Write-Host "1. Dumping $SourceDb -> $dumpFile ..."
  & $pgDump -h $PgHost -p $PgPort -U $PgUser -d $SourceDb -Fc -f $dumpFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }

  Write-Host "2. Recreating temporary restore database $RestoreDb ..."
  & $psql -h $PgHost -p $PgPort -U $PgUser -d postgres -c "DROP DATABASE IF EXISTS $RestoreDb;" | Out-Null
  & $psql -h $PgHost -p $PgPort -U $PgUser -d postgres -c "CREATE DATABASE $RestoreDb OWNER $PgUser;" | Out-Null

  Write-Host "3. Restoring dump into $RestoreDb ..."
  & $pgRestore -h $PgHost -p $PgPort -U $PgUser -d $RestoreDb --no-owner --no-acl $dumpFile
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed" }

  Write-Host "4. Comparing row counts between $SourceDb and $RestoreDb ..."
  $tables = @("School", "User", "AuditEvent", "Invoice", "Payment")
  $allMatch = $true
  foreach ($t in $tables) {
    $sql = "SELECT count(*) FROM public.\`"$t\`";"
    $srcCount = (& $psql -h $PgHost -p $PgPort -U $PgUser -d $SourceDb -t -A -c $sql).Trim()
    $dstCount = (& $psql -h $PgHost -p $PgPort -U $PgUser -d $RestoreDb -t -A -c $sql).Trim()
    $match = ($srcCount -eq $dstCount)
    if (-not $match) { $allMatch = $false }
    Write-Host ("   {0,-12} source={1,-6} restored={2,-6} match={3}" -f $t, $srcCount, $dstCount, $match)
  }

  Write-Host "5. Backing up and restoring uploaded test file & verifying SHA-256 ..."
  $zipPath = Join-Path $tempDir "uploads_backup.zip"
  Compress-Archive -Path (Join-Path $filesSrc "*") -DestinationPath $zipPath -Force
  Expand-Archive -Path $zipPath -DestinationPath $filesDst -Force
  $dstHash = (Get-FileHash (Join-Path $filesDst "sample-upload.pdf") -Algorithm SHA256).Hash
  $fileMatch = ($srcHash -eq $dstHash)
  Write-Host "   file_sha256_match=$fileMatch ($dstHash)"

  if (-not $allMatch -or -not $fileMatch) {
    throw "Backup/restore verification FAILED"
  }
  Write-Host "BACKUP_RESTORE_DRILL=PASS"
}
finally {
  & $psql -h $PgHost -p $PgPort -U $PgUser -d postgres -c "DROP DATABASE IF EXISTS $RestoreDb;" | Out-Null
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
