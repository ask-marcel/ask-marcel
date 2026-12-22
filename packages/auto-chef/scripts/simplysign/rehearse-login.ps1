# A rehearsal of the login of the release, with no secret: it opens the login window of SimplySign Desktop on the
# Windows runner and types an invented text into its two fields, with the functions that login.ps1 uses (window.ps1).
# Then it clears the two fields. It never presses Enter, so it sends no login to Certum.
# It copies the first field back two times: to prove that the keys arrive there, and that TAB goes to the second field.
# That is safe here only, because the text is invented.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'simplysign: this script is for the release workflow only.' }
foreach ($name in 'SIMPLYSIGN_USER', 'SIMPLYSIGN_OTPAUTH') {
  if (-not [string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($name))) { throw "simplysign: a rehearsal gets no secret, and the environment has $name." }
}
. (Join-Path $PSScriptRoot 'otp.ps1')
. (Join-Path $PSScriptRoot 'window.ps1')

$invented = 'rehearsal+user@example.com'

# Selects the text of the field with the focus and copies it. The clipboard first gets a text of its own, so a copy that
# does not work never gives the text of an earlier copy.
function Copy-Field([int]$ProcessId) {
  Set-Clipboard -Value 'nothing copied'
  Send-Keys $ProcessId '^a'
  Send-Keys $ProcessId '^c'
  return ([string](Get-Clipboard -Raw)).Trim()
}

# What is on the screen when no login window comes: the processes of SimplySign Desktop, and each process with a window.
# It prints no window title, as the other scripts here.
function Show-Screen {
  foreach ($process in Get-Process) {
    $has = $process.MainWindowHandle -ne [IntPtr]::Zero
    if ($has -or $process.ProcessName -like 'SimplySign*') {
      Write-Host "simplysign: process $($process.ProcessName), responding $($process.Responding), window $has"
    }
  }
}

try { $login = Open-LoginWindow } catch { Show-Screen; throw }
Send-Keys $login.Id '^a'
Send-Keys $login.Id (ConvertTo-SendKeys $invented)
$copied = Copy-Field $login.Id
if ($copied -ne $invented) { throw "simplysign: the first field of the login window does not hold the text that was typed ($($copied.Length) characters came back, not $($invented.Length))." }
Write-Output 'simplysign: the first field holds the text that was typed'

# With the focus still in the first field, the code would replace the user name: the first field shows it.
Send-Keys $login.Id '{TAB}'
Send-Keys $login.Id '^a'
Send-Keys $login.Id '000000'
Send-Keys $login.Id '+{TAB}'
$copied = Copy-Field $login.Id
if ($copied -ne $invented) { throw "simplysign: after TAB and the code, the first field does not hold the user name any more ($($copied.Length) characters came back, not $($invented.Length))." }
Write-Output 'simplysign: TAB goes to the second field, and the first field keeps its text'

# The text of the first field is still selected.
Send-Keys $login.Id '{DEL}'
Send-Keys $login.Id '{TAB}'
Send-Keys $login.Id '^a'
Send-Keys $login.Id '{DEL}'
if ($null -eq (Get-LoginProcess)) { throw 'simplysign: the login window closed during the rehearsal.' }
Write-Output 'simplysign: the rehearsal is done. No login was sent.'
