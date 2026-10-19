# Opens the installer, screenshots the wizard up to the install-mode page, then
# closes it BEFORE the Install step (nothing is written to the machine before
# that point). Usage:
#   powershell -File scripts\wizard-shots.ps1 -Installer <setup.exe> -OutDir <dir>
param([string]$Installer, [string]$OutDir, [switch]$SimulateMissingCli)
if ($SimulateMissingCli) {
  $empty = Join-Path $env:TEMP 'muse-desktop-no-cli'
  New-Item -ItemType Directory -Force -Path $empty | Out-Null
  $env:MUSE_DESKTOP_TEST_CLI_DIRS = $empty   # inherited by the installer
}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint f);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  public struct RECT { public int L, T, R, B; }
  public static IntPtr Find(uint[] pids) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (Array.IndexOf(pids, pid) >= 0 && IsWindowVisible(h)) {
        var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
        if (sb.ToString().Contains("Muse")) { found = h; return false; }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Get-Pids([int]$root) {
  # The NSIS stub may re-launch itself (UAC helper), so include children.
  $all = @($root)
  Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $root } | ForEach-Object { $all += [int]$_.ProcessId }
  [uint32[]]$all
}

function Get-Window([int]$root) {
  for ($i = 0; $i -lt 60; $i++) {
    $h = [W]::Find((Get-Pids $root))
    if ($h -ne [IntPtr]::Zero) { return $h }
    Start-Sleep -Milliseconds 500
  }
  throw 'installer window not found'
}

function Shot([IntPtr]$h, [string]$name) {
  $r = New-Object W+RECT
  [W]::GetWindowRect($h, [ref]$r) | Out-Null
  $bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $dc = $g.GetHdc()
  [W]::PrintWindow($h, $dc, 2) | Out-Null
  $g.ReleaseHdc($dc); $g.Dispose()
  $bmp.Save((Join-Path $OutDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

# Clicks the wizard's "Next" button (control id 1) without needing focus.
function Next([IntPtr]$h) {
  $btn = [W]::GetDlgItem($h, 1)
  [W]::PostMessage($btn, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null # BM_CLICK
}

$p = Start-Process -FilePath (Resolve-Path $Installer) -PassThru
try {
  $h = Get-Window $p.Id
  Start-Sleep 2
  Shot $h '1-welcome.png'
  Next $h                            # -> Muse Code CLI check page
  Start-Sleep -Milliseconds 500
  Shot $h '2a-cli-checking.png'
  Start-Sleep 12                     # check-muse.ps1 runs
  Shot $h '2-cli-check.png'
  if ($SimulateMissingCli) {
    Next $h                          # "Tiếp" is disabled: must stay on this page
    Start-Sleep 2
    Shot $h '3-still-on-check.png'
  } else {
    Next $h                          # -> directory page
    Start-Sleep 2
    Shot $h '3-directory.png'
  }
} finally {
  # Close before installing anything.
  Get-Pids $p.Id | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}
Write-Output 'done'
