<#
.SYNOPSIS
Gets the exes of ask-marcel-auto-chef when the skill folder has no bin folder (an install with `npx skills`).

.DESCRIPTION
The version comes from `metadata.version` in SKILL.md, next to this script. The script gets
ask-marcel-auto-chef-<version>-win-x64.zip and its .sha256 file from the release auto-chef-v<version> of
github.com/ask-marcel/ask-marcel, compares the SHA-256 of the zip with the .sha256 file, and checks the
Authenticode signature of the exe against the signer that this script pins ($SignerSubjectSha256 and
$SignerIssuer): the check reads no value of the zip. Then it copies bin and VERSION.json to
%LOCALAPPDATA%\ask-marcel\auto-chef\<version>, outside the skill folder, so that an update of the skill does
not delete the exe.

With no signer pinned, the script downloads nothing from a release. A local folder (-Source) still works,
with no signature check, for tests and for a zip that the user has.

The script asks nothing and starts no program of the zip. It prints each step.
The .sha256 file is a separate file of the release, because the zip holds this script and SKILL.md: a
checksum of the zip cannot be inside the zip.

.PARAMETER Source
The folder or the web address that holds the zip and the .sha256 file. Default: the release of the version.

.PARAMETER Destination
The folder that gets bin and VERSION.json. Default: %LOCALAPPDATA%\ask-marcel\auto-chef\<version>.

.PARAMETER DryRun
Print what the script will do. Get nothing, write nothing.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File get-tools.ps1 -DryRun
#>
param(
  [string]$Source = '',
  [string]$Destination = '',
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# An old Windows offers no TLS 1.2, and GitHub refuses it. This adds TLS 1.2 for this process only. The value 0 is "as
# Windows chooses": it stays, because a value here would take TLS 1.3 away.
if ([int][Net.ServicePointManager]::SecurityProtocol -ne 0) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
}

$skillText = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'SKILL.md')
if ($skillText -notmatch '(?m)^\s+version:\s*"?(\d+\.\d+\.\d+)"?\s*$') { throw 'get-tools: SKILL.md has no metadata version.' }
$version = $Matches[1]
$zipName = "ask-marcel-auto-chef-$version-win-x64.zip"
# The package has one exe: auto-chef.exe also holds decant and the three office tools.
$tools = @('auto-chef')
# The signer of the exe of the releases: the SHA-256 of the subject of its certificate (the DER bytes), and the issuer
# as the certificate names it. The subject can hold the name of a person, so only its SHA-256 is here, and no message
# prints it. Both are set in one commit when the certificate is issued. Empty: this script downloads nothing from a
# release.
$SignerSubjectSha256 = ''
$SignerIssuer = ''
if ($Source -eq '') { $Source = "https://github.com/ask-marcel/ask-marcel/releases/download/auto-chef-v$version" }
if ($Destination -eq '') { $Destination = Join-Path $env:LOCALAPPDATA "ask-marcel\auto-chef\$version" }

Write-Output "get-tools: version $version"
Write-Output "get-tools: source $Source/$zipName"
Write-Output "get-tools: destination $Destination"
if ($Source -match '^https?://' -and $SignerSubjectSha256 -eq '') {
  throw 'get-tools: no signer is pinned in this script, so it downloads nothing from a release. Get the zip from the release page and install it by copy (INSTALL.md).'
}
if ($DryRun) {
  Write-Output 'get-tools: dry run, nothing is downloaded and nothing is written.'
  exit 0
}

# A file of the source: a download for a web address, a copy for a folder. A server that does not answer stops the
# script after 15 minutes: with no limit, Windows PowerShell waits for ever.
function Get-SourceFile([string]$Name, [string]$Target) {
  if ($Source -match '^https://') { Invoke-WebRequest -UseBasicParsing -TimeoutSec 900 -Uri "$Source/$Name" -OutFile $Target }
  else { Copy-Item -LiteralPath (Join-Path $Source $Name) -Destination $Target }
}

$work = Join-Path ([IO.Path]::GetTempPath()) ("auto-chef-tools-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
  $zip = Join-Path $work $zipName
  $sums = "$zip.sha256"
  Get-SourceFile $zipName $zip
  Get-SourceFile "$zipName.sha256" $sums
  $expected = ((Get-Content -Raw -LiteralPath $sums).Trim() -split '\s+')[0].ToLowerInvariant()
  $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLowerInvariant()
  if ($expected -ne $actual) { throw "get-tools: the SHA-256 of $zipName is $actual, the .sha256 file says $expected. Nothing is written." }
  Write-Output "get-tools: SHA-256 ok ($actual)"

  $unzipped = Join-Path $work 'unzipped'
  Expand-Archive -LiteralPath $zip -DestinationPath $unzipped
  $package = Join-Path $unzipped 'ask-marcel-auto-chef'
  $info = Get-Content -Raw -LiteralPath (Join-Path $package 'VERSION.json') | ConvertFrom-Json
  if ($info.version -ne $version) { throw "get-tools: the zip holds version $($info.version), the skill is version $version. Nothing is written." }
  foreach ($tool in $tools) {
    $exe = Join-Path $package "bin\$tool.exe"
    if (-not (Test-Path -LiteralPath $exe)) { throw "get-tools: the zip has no bin\$tool.exe. Nothing is written." }
    if ($SignerSubjectSha256 -ne '') {
      $signature = Get-AuthenticodeSignature -LiteralPath $exe
      $certificate = $signature.SignerCertificate
      $subject = ''
      if ($null -ne $certificate) { $subject = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($certificate.SubjectName.RawData)) -replace '-', '' }
      if ($signature.Status -ne 'Valid' -or $subject -ne $SignerSubjectSha256 -or $certificate.Issuer -ne $SignerIssuer) {
        throw "get-tools: the signature of $tool.exe ($($signature.Status)) is not a valid signature of the pinned signer. Nothing is written."
      }
    }
  }
  if ($SignerSubjectSha256 -ne '') { Write-Output 'get-tools: the exe has a valid signature of the pinned signer' }
  else { Write-Output 'get-tools: warning: no signer is pinned in this script, so the exe of this local source is not checked.' }

  New-Item -ItemType Directory -Force -Path $Destination | Out-Null
  Copy-Item -Recurse -Force -LiteralPath (Join-Path $package 'bin') -Destination $Destination
  Copy-Item -Force -LiteralPath (Join-Path $package 'VERSION.json') -Destination $Destination
  Write-Output "get-tools: done. auto-chef is $(Join-Path $Destination 'bin\auto-chef.exe')"
}
finally {
  Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
