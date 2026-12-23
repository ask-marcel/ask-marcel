# The login window of SimplySign Desktop: how to open it, and how to type into it. Functions only: login.ps1 (a release)
# and rehearse-login.ps1 (a rehearsal with no secret) load this file, so the rehearsal tries the code of the release.
# It types only while a window of SimplySign Desktop is in front, and it prints no window title.
Add-Type -Namespace SimplySign -Name Win32 -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int command);
'@
$shell = New-Object -ComObject WScript.Shell
$program = Join-Path $env:ProgramFiles 'Certum\SimplySign Desktop\SimplySignDesktop.exe'

# The process of SimplySign Desktop that shows a window, or nothing.
function Get-LoginProcess {
  return Get-Process -Name 'SimplySignDesktop' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
}

function Test-InFront([int]$ProcessId) {
  $front = [uint32]0
  [void][SimplySign.Win32]::GetWindowThreadProcessId([SimplySign.Win32]::GetForegroundWindow(), [ref]$front)
  return $front -eq $ProcessId
}

# Puts the login window in front, then types. With another window in front, it types nothing.
function Send-Keys([int]$ProcessId, [string]$Keys) {
  for ($try = 0; $try -lt 10 -and -not (Test-InFront $ProcessId); $try++) {
    $window = (Get-Process -Id $ProcessId).MainWindowHandle
    [void][SimplySign.Win32]::ShowWindow($window, 9)
    [void][SimplySign.Win32]::SetForegroundWindow($window)
    [void]$shell.AppActivate($ProcessId)
    Start-Sleep -Milliseconds 300
  }
  if (-not (Test-InFront $ProcessId)) { throw 'simplysign: the login window is not in front, so nothing more is typed.' }
  $shell.SendKeys($Keys)
  Start-Sleep -Milliseconds 300
}

# The first start puts SimplySign Desktop into the tray. A later start shows its login window, but only when the first one
# is ready: a start that comes too early is lost, and then no wait brings the window. So this starts it again after 10
# seconds with no window. Measured on 12 runners: with the first one ready, the window came 2.1 seconds after a start or
# sooner (84 starts). This only opens the window and types nothing, so the login is still sent one time only. Gives the
# process.
function Open-LoginWindow {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  Start-Process -FilePath $program
  Start-Sleep -Seconds 5
  for ($start = 2; $start -le 7; $start++) {
    Start-Process -FilePath $program
    for ($second = 0; $second -lt 10; $second++) {
      Start-Sleep -Seconds 1
      $login = Get-LoginProcess
      if ($null -ne $login) {
        Write-Host "simplysign: the login window is open (start $start, $([int]$clock.Elapsed.TotalSeconds) seconds)"
        return $login
      }
    }
  }
  throw "simplysign: no login window after 7 starts and $([int]$clock.Elapsed.TotalSeconds) seconds."
}
