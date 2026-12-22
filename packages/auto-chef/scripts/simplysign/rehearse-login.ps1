# A rehearsal of the login of the release, with no secret: it opens the login window of SimplySign Desktop on the
# Windows runner and types an invented text into its two fields, with the functions that login.ps1 uses (window.ps1).
# Then it clears the fields. It never presses Enter, so it sends no login to Certum.
# It copies the first field back to prove that the keys arrive there. That is safe here only, because the text is invented.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'simplysign: this script is for the release workflow only.' }
foreach ($name in 'SIMPLYSIGN_USER', 'SIMPLYSIGN_OTPAUTH') {
  if (-not [string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($name))) { throw "simplysign: a rehearsal gets no secret, and the environment has $name." }
}
. (Join-Path $PSScriptRoot 'otp.ps1')
. (Join-Path $PSScriptRoot 'window.ps1')

$invented = 'rehearsal+user@example.com'
$login = Open-LoginWindow
Set-Clipboard -Value 'nothing copied'
Send-Keys $login.Id '^a'
Send-Keys $login.Id (ConvertTo-SendKeys $invented)
Send-Keys $login.Id '^a'
Send-Keys $login.Id '^c'
$copied = [string](Get-Clipboard -Raw)
if ($copied.Trim() -ne $invented) { throw "simplysign: the first field of the login window does not hold the text that was typed ($($copied.Trim().Length) characters came back, not $($invented.Length))." }
Write-Output 'simplysign: the first field holds the text that was typed'

Send-Keys $login.Id '{TAB}'
Send-Keys $login.Id '^a'
Send-Keys $login.Id '000000'
Send-Keys $login.Id '^a'
Send-Keys $login.Id '{DEL}'
if ($null -eq (Get-LoginProcess)) { throw 'simplysign: the login window closed during the rehearsal.' }
Write-Output 'simplysign: the rehearsal is done. No login was sent.'
