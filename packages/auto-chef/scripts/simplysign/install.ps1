# Installs SimplySign Desktop of Certum on the Windows runner of the release workflow. The version, the address and
# the SHA-256 come from release-pins.json: an installer with another hash is refused and not started.
# This step runs before the login and gets no secret. It needs an administrator: never run it on a computer in use.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'simplysign: this script is for the release workflow only.' }

$pin = (Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot '..\..\release-pins.json') | ConvertFrom-Json).simplySign
$installer = Join-Path $env:RUNNER_TEMP 'simplysign.msi'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -UseBasicParsing -Uri $pin.url -OutFile $installer -TimeoutSec 600
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash.ToLowerInvariant()
if ($hash -ne $pin.sha256) { throw "simplysign: the SHA-256 of the installer is $hash, not the pinned $($pin.sha256). It is not started." }
Write-Output "simplysign: installer $($pin.version), SHA-256 ok"

$run = Start-Process -FilePath 'msiexec.exe' -ArgumentList '/i', "`"$installer`"", '/qn', '/norestart' -Wait -PassThru
# 3010: installed, and a restart is recommended.
if (0, 3010 -notcontains $run.ExitCode) { throw "simplysign: msiexec gave exit code $($run.ExitCode)." }
Write-Output "simplysign: installed (exit code $($run.ExitCode))"
