# Signs in to SimplySign Desktop on the Windows runner of the release workflow, so that the code-signing certificate
# comes into Cert:\CurrentUser\My. SimplySign Desktop has no command line for this: the script types the user name and
# the one-time code into its login window.
#
#   SIMPLYSIGN_USER             the user name of the SimplySign account (a secret of the environment "release")
#   SIMPLYSIGN_OTPAUTH          the full otpauth text (a secret of the environment "release")
#   AUTO_CHEF_SIGN_THUMBPRINT   the thumbprint of the certificate that must come into the store
#
# Where the secret goes: into this process only. The two secrets leave the environment before SimplySign Desktop
# starts, so no child process gets them. The code is made in this process and is in no command line. The script writes
# no file, takes no screenshot, and prints no secret, no code, no window title and no name of the certificate. It types
# only while a window of SimplySign Desktop is in front. It tries one time: a wrong code again and again can lock the account.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'simplysign: this script is for the release workflow only.' }
. (Join-Path $PSScriptRoot 'otp.ps1')

$user = $env:SIMPLYSIGN_USER
$text = $env:SIMPLYSIGN_OTPAUTH
$thumbprint = ([string]$env:AUTO_CHEF_SIGN_THUMBPRINT -replace '\s', '').ToUpperInvariant()
foreach ($name in 'SIMPLYSIGN_USER', 'SIMPLYSIGN_OTPAUTH') {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "simplysign: the environment has no $name." }
  [Environment]::SetEnvironmentVariable($name, $null)
}
if ($thumbprint -notmatch '^[0-9A-F]{40}$') { throw 'simplysign: AUTO_CHEF_SIGN_THUMBPRINT is not a SHA-1 thumbprint (40 hexadecimal characters).' }
$otp = Read-OtpAuth $text
$text = $null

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

# The first start puts SimplySign Desktop into the tray. The second start shows its login window.
Start-Process -FilePath $program
Start-Sleep -Seconds 5
Start-Process -FilePath $program
$login = $null
for ($second = 0; $second -lt 60 -and $null -eq $login; $second++) {
  Start-Sleep -Seconds 1
  $login = Get-LoginProcess
}
if ($null -eq $login) { throw 'simplysign: no login window in 60 seconds.' }
Write-Output 'simplysign: the login window is open'

Send-Keys $login.Id '^a'
Send-Keys $login.Id (ConvertTo-SendKeys $user)
Send-Keys $login.Id '{TAB}'
Send-Keys $login.Id '^a'
# A code with less than 15 seconds left can end on its way to Certum: wait for the next one.
$left = $otp.Period - ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() % $otp.Period)
if ($left -lt 15) { Start-Sleep -Seconds ($left + 1) }
Send-Keys $login.Id (Get-OtpCode $otp ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()))
Send-Keys $login.Id '{ENTER}'
[Array]::Clear($otp.Key, 0, $otp.Key.Length)
Write-Output 'simplysign: the login is sent'

for ($second = 0; $second -lt 120; $second += 2) {
  if (Test-Path -LiteralPath "Cert:\CurrentUser\My\$thumbprint") {
    Write-Output 'simplysign: the certificate is in the store'
    exit 0
  }
  Start-Sleep -Seconds 2
}
$open = $null -ne (Get-LoginProcess)
throw "simplysign: no certificate with the thumbprint of the environment in 120 seconds (the window is still open: $open)."
