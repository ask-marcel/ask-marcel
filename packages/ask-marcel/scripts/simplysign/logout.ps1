# Ends the SimplySign session on the Windows runner of the release workflow: it stops SimplySign Desktop and takes the
# certificate out of the store. It runs after each login, also after a failure. It prints no name of the certificate.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'simplysign: this script is for the release workflow only.' }

Get-Process -Name 'SimplySign*' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
$thumbprint = ([string]$env:ASK_MARCEL_SIGN_THUMBPRINT -replace '\s', '').ToUpperInvariant()
$certificate = "Cert:\CurrentUser\My\$thumbprint"
if ($thumbprint -ne '' -and (Test-Path -LiteralPath $certificate)) { Remove-Item -LiteralPath $certificate -Force }

if ($null -ne (Get-Process -Name 'SimplySign*' -ErrorAction SilentlyContinue)) { throw 'simplysign: SimplySign Desktop still runs after the logout.' }
if ($thumbprint -ne '' -and (Test-Path -LiteralPath $certificate)) { throw 'simplysign: the certificate is still in the store after the logout.' }
Write-Output 'simplysign: the session is closed'
