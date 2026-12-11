# 上游雷达快照：改造前后对比用，只读。
# 用法：pwsh tools/snapshot.ps1 -DataDir D:\...\updates [-Out snapshot.json]
param(
  [string]$DataDir = $env:DSH_RADAR_DIR,
  [string]$PluginDir = (Split-Path -Parent $PSScriptRoot),
  [string]$Out = ''
)

$ErrorActionPreference = 'Stop'
if (-not $DataDir) { throw '请用 -DataDir 指定数据目录（或用环境变量 DSH_RADAR_DIR）' }

$ledgerPath = Join-Path $DataDir 'ledger.json'
$settingsPath = Join-Path $DataDir 'settings.json'

$ledger = if (Test-Path $ledgerPath) { Get-Content $ledgerPath -Raw | ConvertFrom-Json } else { $null }
$settings = if (Test-Path $settingsPath) { Get-Content $settingsPath -Raw | ConvertFrom-Json } else { $null }
$pkg = Get-Content (Join-Path $PluginDir 'package.json') -Raw | ConvertFrom-Json

$reports = @()
$backups = @()
if (Test-Path (Join-Path $DataDir 'reports')) {
  $reports = @(Get-ChildItem (Join-Path $DataDir 'reports') -Filter *.md | Sort-Object Name | ForEach-Object { $_.Name })
}
if (Test-Path (Join-Path $DataDir 'backups')) {
  $backups = @(Get-ChildItem (Join-Path $DataDir 'backups') -Directory | Sort-Object Name | ForEach-Object { $_.Name })
}

$snapshot = [ordered]@{
  version  = $pkg.version
  settings = $settings
  sources  = @($ledger.sources | ForEach-Object { $_.id })
  counts   = [ordered]@{
    sources       = @($ledger.sources).Count
    items         = @($ledger.items).Count
    updateNew     = @($ledger.items | Where-Object { $_.kind -eq 'update' -and $_.status -eq 'new' }).Count
    discoveryNew  = @($ledger.items | Where-Object { $_.kind -eq 'discovery' -and $_.status -eq 'new' }).Count
    reports       = @($ledger.reports).Count
    actions       = @($ledger.actions).Count
    runs          = @($ledger.runs).Count
  }
  reports  = $reports
  backups  = $backups
}

$json = $snapshot | ConvertTo-Json -Depth 8
if ($Out) { Set-Content -Path $Out -Value $json -Encoding utf8 } else { $json }
