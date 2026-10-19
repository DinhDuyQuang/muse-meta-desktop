# Detects an installed Muse Code CLI. Read-only: changes nothing on the machine.
#
# Used by the Muse Desktop installer. Mirrors the layout produced by the
# official installer (irm https://dev.meta.ai/install.ps1 | iex):
#   %MUSE_INSTALL_DIR% or %LOCALAPPDATA%\Programs\muse
#     muse.cmd, .muse-launcher.ps1, .muse-version, muse-bin-<version>.exe
#
# PATH is read fresh from the registry (User + Machine), so a CLI installed
# in a terminal that was never restarted is still found.
#
# Exit 0 + "FOUND|<path>|<version>|<onPath>" when a working CLI exists,
# exit 1 + "MISSING|<reason>" otherwise.

# -TestDirs (testing only): search exactly these dirs instead of PATH/defaults.
param([string[]]$TestDirs)

$ErrorActionPreference = 'SilentlyContinue'

# Testing only: lets the wizard's "CLI missing" path be exercised on a machine
# that has the CLI installed (the installer itself never sets this).
if (-not $TestDirs -and $env:MUSE_DESKTOP_TEST_CLI_DIRS) {
  $TestDirs = $env:MUSE_DESKTOP_TEST_CLI_DIRS.Split(';')
}

function Get-SearchDirs {
  $parts = @()
  foreach ($scope in 'User', 'Machine') {
    $v = [Environment]::GetEnvironmentVariable('Path', $scope)
    if ($v) { $parts += [Environment]::ExpandEnvironmentVariables($v).Split(';') }
  }
  if ($env:Path) { $parts += $env:Path.Split(';') }
  $seen = @{}
  foreach ($p in $parts) {
    $t = $p.Trim().TrimEnd('\')
    if ($t -and -not $seen.ContainsKey($t.ToLowerInvariant())) {
      $seen[$t.ToLowerInvariant()] = $true
      $t
    }
  }
}

function Test-Binary([string]$Exe) {
  if (-not (Test-Path -LiteralPath $Exe -PathType Leaf)) { return $null }
  # `-V` is offline and instant; it never contacts any service.
  $out = & $Exe -V 2>$null
  if ($LASTEXITCODE -eq 0 -and ("$out" -match 'muse')) { return ("$out".Trim()) }
  return $null
}

function Resolve-FromDir([string]$Dir) {
  $versionFile = Join-Path $Dir '.muse-version'
  if (Test-Path -LiteralPath $versionFile -PathType Leaf) {
    $ver = ([IO.File]::ReadAllText($versionFile)).Trim()
    if ($ver -match '^[0-9]+\.[0-9]+\.[0-9]+-R[0-9]+(\.[0-9]+)?$') {
      $bin = Join-Path $Dir "muse-bin-$ver.exe"
      $v = Test-Binary $bin
      if ($v) { return @{ Path = (Join-Path $Dir 'muse.cmd'); Version = $v } }
    }
  }
  $exe = Join-Path $Dir 'muse.exe'
  $v = Test-Binary $exe
  if ($v) { return @{ Path = $exe; Version = $v } }
  return $null
}

$dirs = if ($TestDirs) { @($TestDirs) } else { @(Get-SearchDirs) }
foreach ($d in $dirs) {
  if ((Test-Path -LiteralPath (Join-Path $d 'muse.cmd')) -or (Test-Path -LiteralPath (Join-Path $d 'muse.exe'))) {
    $hit = Resolve-FromDir $d
    if ($hit) { Write-Output "FOUND|$($hit.Path)|$($hit.Version)|1"; exit 0 }
  }
}

$defaults = @()
if ($TestDirs) { } elseif ($env:MUSE_INSTALL_DIR) { $defaults += $env:MUSE_INSTALL_DIR }
if (-not $TestDirs -and $env:LOCALAPPDATA) { $defaults += (Join-Path $env:LOCALAPPDATA 'Programs\muse') }
foreach ($d in $defaults) {
  $hit = Resolve-FromDir $d
  if ($hit) { Write-Output "FOUND|$($hit.Path)|$($hit.Version)|0"; exit 0 }
}

$launcherOnly = $false
foreach ($d in ($dirs + $defaults)) { if (Test-Path -LiteralPath (Join-Path $d 'muse.cmd')) { $launcherOnly = $true } }
if ($launcherOnly) { Write-Output 'MISSING|launcher-without-binary'; exit 1 }
Write-Output 'MISSING|not-found'
exit 1
