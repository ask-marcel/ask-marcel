# Does a window flash when the task scheduler starts a console program? Runs on one Windows machine of GitHub, never lands.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'task.ps1')
Add-Type -TypeDefinition (Get-Content -Raw (Join-Path $PSScriptRoot 'watch.cs'))
$folder = 'C:\trial'
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$summary = New-Object Collections.Generic.List[string]
function Say([string]$Line) { Write-Host $Line; $summary.Add($Line) }
function Say-Part([string]$Title) { Say ''; Say "## $Title"; Say '' }

# Runs the block while the watcher looks, and says each new window. Gives the count of the windows that a person can see.
function Watch-Windows([scriptblock]$Work) {
  [Watch]::Start()
  try { & $Work | Out-Host } finally { $lines = [Watch]::Stop() }
  foreach ($line in $lines) { Say "- $line" }
  if ($lines.Count -eq 0) { Say '- no new window' }
  Say "- (looked $([Watch]::Looks) times)"
  return @($lines | Where-Object { $_.StartsWith('WINDOW') }).Count
}

function Start-ByClock([string]$Label, [string]$Command, [string]$Arguments) {
  $name = "AskMarcelTrial-$Label"
  $script:session = 'not seen'
  $start = (Get-Date).AddSeconds(8)
  $made = New-TrialTask $name (New-TaskXml $Command $Arguments $start) $folder
  $count = Watch-Windows {
    for ($i = 0; $i -lt 300 -and -not (Test-Path "$folder\$Label.json"); $i++) {
      $process = Get-Process -Name 'probe', 'probe-quiet' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($null -ne $process) { $script:session = $process.SessionId }
      Start-Sleep -Milliseconds 100
    }
    Start-Sleep -Seconds 5
  }
  $info = Get-ScheduledTaskInfo $name
  $seen = if (Test-Path "$folder\$Label.json") { Get-Content -Raw "$folder\$Label.json" } else { 'THE PROGRAM NEVER RAN' }
  Say "- made: $made"
  Say "- the program: $seen, session $script:session"
  Say "- end code $($info.LastTaskResult) (the program ends with 7), next start in $([int]($info.NextRunTime - $start).TotalMinutes) minutes"
  Say "- deleted: $(Remove-TrialTask $name)"
  return $(if (-not (Test-Path "$folder\$Label.json")) { 'never ran' } elseif ($count -gt 0) { 'WINDOW' } else { 'no window' })
}

Say '# Does a window flash when the task scheduler starts a console program?'
Say-Part 'The machine'
Say "- $((Get-CimInstance Win32_OperatingSystem).Caption) $([Environment]::OSVersion.Version), PowerShell $($PSVersionTable.PSVersion)"
Say "- session $((Get-Process -Id $PID).SessionId), a desktop for people: $([Environment]::UserInteractive), battery: $($null -ne (Get-CimInstance Win32_Battery))"
Say "- UAC: $((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System').EnableLUA)"

Say-Part 'Nothing starts for 5 seconds'
$idle = Watch-Windows { Start-Sleep -Seconds 5 }

Say-Part 'Proof: a console window that is really there, for 5 seconds'
$long = Watch-Windows { Start-Process -FilePath "$folder\probe.exe" -ArgumentList $folder, 'proof', '3' -Wait }
Say "- the program: $(Get-Content -Raw "$folder\proof.json")"
Say-Part 'Proof: a console window for one moment'
$short = Watch-Windows { Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\cmd.exe') -ArgumentList '/c', 'exit' -Wait; Start-Sleep -Milliseconds 500 }

Say-Part 'A. The task starts the program directly'
$a = Start-ByClock 'direct' "$folder\probe.exe" "`"$folder`" direct 3"
Say-Part 'B. The task starts it through conhost --headless'
$b = Start-ByClock 'headless' $conhost "--headless `"$folder\probe.exe`" `"$folder`" headless 3"
Say-Part 'C. The task starts a second program file, built with no console'
$c = Start-ByClock 'quiet' "$folder\probe-quiet.exe" "`"$folder`" quiet 3"

Say-Part 'The settings of the task'
$null = New-TrialTask 'AskMarcelTrial-ours' (New-TaskXml $conhost 'x' (Get-Date).AddHours(1)) $folder
$null = cmd /c "schtasks /Create /F /TN AskMarcelTrial-plain /SC MINUTE /MO 30 /TR notepad.exe 2>&1"
foreach ($name in 'ours', 'plain') {
  $set = (Get-ScheduledTask "AskMarcelTrial-$name").Settings
  Say "- ${name}: not started on battery $($set.DisallowStartIfOnBatteries), stopped on battery $($set.StopIfGoingOnBatteries), late start $($set.StartWhenAvailable), two at a time $($set.MultipleInstances)"
  Say "- ${name}: $(Remove-TrialTask "AskMarcelTrial-$name")"
}

Say-Part 'No admin rights: the same user with a small token'
$script = Join-Path $PSScriptRoot 'no-admin.ps1'
$null = cmd /c "runas /trustlevel:0x20000 `"powershell -NoProfile -ExecutionPolicy Bypass -File $script $folder small`" 2>&1"
if (Wait-File "$folder\small.txt" 45) { Get-Content "$folder\small.txt" | ForEach-Object { Say "- $_" } } else { Say '- NO ANSWER' }

Say-Part 'No admin rights: a new plain user, who is not signed in to the desktop'
try {
  # A user of this machine only, which is deleted some minutes later. Nobody sees the password.
  $password = ConvertTo-SecureString "Aa1!$([guid]::NewGuid())" -AsPlainText -Force
  $null = New-LocalUser -Name 'trialuser' -Password $password
  Add-LocalGroupMember -SID 'S-1-5-32-545' -Member 'trialuser'
  $login = New-Object Management.Automation.PSCredential("$env:COMPUTERNAME\trialuser", $password)
  Copy-Item (Join-Path $PSScriptRoot '*.ps1') $folder
  Start-Process -FilePath 'powershell.exe' -Credential $login -WorkingDirectory $folder -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$folder\no-admin.ps1", $folder, 'plain'
  if (Wait-File "$folder\plain.txt" 45) { Get-Content "$folder\plain.txt" | ForEach-Object { Say "- $_" } } else { Say '- NO ANSWER' }
} catch { Say "- could not try: $($_.Exception.Message)" }

Say-Part 'The two lines of the form for a person'
$lines = @(Get-Content (Join-Path $PSScriptRoot 'form.md') | Where-Object { $_ -match '^(\$d=|1\.\.3)' })
Say "- lines found: $($lines.Count) (must be 2)"
Set-Content "$folder\look.ps1" $lines[0]
Set-Content "$folder\remove.ps1" $lines[1]
$person = Watch-Windows { & "$folder\look.ps1" *>&1 | Tee-Object -Variable said }
$said | Select-Object -Last 5 | ForEach-Object { Say "- it says: $_" }
& "$folder\remove.ps1" *>&1 | Out-Host
Say "- windows: $person; left after the second line: $(@(Get-ScheduledTask | Where-Object TaskName -like 'AskMarcelTrial*').Count) tasks, folder $(Test-Path "$env:TEMP\AskMarcelTrial")"

Say-Part 'The answer'
$sees = $idle -eq 0 -and $long -gt 0 -and $short -gt 0 -and $a -eq 'WINDOW'
Say "- The watcher sees windows, and none when nothing starts: $sees (nothing $idle, long $long, short $short)"
Say "- A direct: $a. B conhost: $b. C no console: $c."
if (-not $sees) { Say '- **So this run says NOTHING about B and C.**' }
Add-Content -Path $env:GITHUB_STEP_SUMMARY -Value $summary -Encoding UTF8
if (-not $sees) { exit 1 }
