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
# exit 0 + "DOCKER|<state>|<container>|<docker.exe>" when there is no CLI on
#   the machine but Docker Desktop is installed (state: running,
#   container-stopped, container-missing, engine-down),
# exit 1 + "MISSING|<reason>" otherwise.
#
# Testing only: MUSE_DESKTOP_TEST_NO_DOCKER=1 skips the Docker check.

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

# --- Muse CLI on Docker Desktop ------------------------------------------------
# No CLI on this machine, but Docker Desktop is installed: Muse Desktop can run
# the CLI in a container (the "Docker" runtime), so the install may go on.
# Read-only queries only (`docker version`, `docker inspect`); each one is
# bounded so a Docker Desktop that is still starting cannot hang the wizard.

function Find-DockerExe {
  if ($env:MUSE_DESKTOP_TEST_NO_DOCKER -eq '1') { return $null }
  foreach ($d in @(Get-SearchDirs)) {
    $p = Join-Path $d 'docker.exe'
    if (Test-Path -LiteralPath $p -PathType Leaf) { return $p }
  }
  $pf = if ($env:ProgramFiles) { $env:ProgramFiles } else { 'C:\Program Files' }
  $fallbacks = @(Join-Path $pf 'Docker\Docker\resources\bin\docker.exe')
  # Per-user Docker Desktop install (no admin rights).
  if ($env:LOCALAPPDATA) { $fallbacks += Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe' }
  foreach ($p in $fallbacks) { if (Test-Path -LiteralPath $p -PathType Leaf) { return $p } }
  return $null
}

function Invoke-Docker([string]$Exe, [string[]]$DockerArgs, [int]$TimeoutMs = 15000) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $Exe
  $psi.Arguments = ($DockerArgs | ForEach-Object { '"' + $_ + '"' }) -join ' '
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $proc = [Diagnostics.Process]::Start($psi)
  if (-not $proc) { return $null }
  $out = $proc.StandardOutput.ReadToEndAsync()
  [void]$proc.StandardError.ReadToEndAsync()
  if (-not $proc.WaitForExit($TimeoutMs)) {
    try { $proc.Kill() } catch { }
    return $null
  }
  if ($proc.ExitCode -ne 0) { return $null }
  return $out.Result.Trim()
}

# Container name from Muse Desktop's own settings (a reinstall keeps them), else the default.
function Get-ContainerName {
  $file = Join-Path $env:USERPROFILE '.config\muse-desktop\userSettings.json'
  try {
    $c = (Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json).docker.container
    if ($c -is [string] -and $c -match '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$') { return $c }
  } catch { }
  return 'muse-cli'
}

$docker = Find-DockerExe
if ($docker) {
  $container = Get-ContainerName
  $server = Invoke-Docker $docker @('version', '--format', '{{.Server.Version}}') 20000
  if (-not $server) {
    $state = 'engine-down'
  } else {
    $running = Invoke-Docker $docker @('inspect', '-f', '{{.State.Running}}', $container)
    $state = if ($running -eq 'true') { 'running' } elseif ($running) { 'container-stopped' } else { 'container-missing' }
  }
  Write-Output "DOCKER|$state|$container|$docker"
  exit 0
}

if ($launcherOnly) { Write-Output 'MISSING|launcher-without-binary'; exit 1 }
Write-Output 'MISSING|not-found'
exit 1
