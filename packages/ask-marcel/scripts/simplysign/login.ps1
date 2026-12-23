# Signs in to SimplySign Desktop on the Windows runner of the release workflow, so that the code-signing certificate
# comes into Cert:\CurrentUser\My. SimplySign Desktop has no command line for this: the script types the user name and
# the one-time code into its login window.
#
#   SIMPLYSIGN_USER             the user name of the SimplySign account (a secret of the environment "release")
#   SIMPLYSIGN_OTPAUTH          the full otpauth text (a secret of the environment "release")
#   ASK_MARCEL_SIGN_THUMBPRINT   the thumbprint of the certificate that must come into the store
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
$thumbprint = ([string]$env:ASK_MARCEL_SIGN_THUMBPRINT -replace '\s', '').ToUpperInvariant()
foreach ($name in 'SIMPLYSIGN_USER', 'SIMPLYSIGN_OTPAUTH') {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) { throw "simplysign: the environment has no $name." }
  [Environment]::SetEnvironmentVariable($name, $null)
}
if ($thumbprint -notmatch '^[0-9A-F]{40}$') { throw 'simplysign: ASK_MARCEL_SIGN_THUMBPRINT is not a SHA-1 thumbprint (40 hexadecimal characters).' }
$otp = Read-OtpAuth $text
$text = $null

. (Join-Path $PSScriptRoot 'window.ps1')
$login = Open-LoginWindow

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
