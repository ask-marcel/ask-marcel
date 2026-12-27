# The task as the background update would have it: of the own user, with no admin rights, also on battery, one late start after
# sleep, and each 30 minutes. `$Start`: its first start by the clock.
function New-TaskXml([string]$Command, [string]$Arguments, [datetime]$Start) {
  $user = [Security.SecurityElement]::Escape([Security.Principal.WindowsIdentity]::GetCurrent().Name)
  $command = [Security.SecurityElement]::Escape($Command)
  $arguments = [Security.SecurityElement]::Escape($Arguments)
  $at = $Start.ToString('s', [Globalization.CultureInfo]::InvariantCulture)
  return @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <TimeTrigger><Repetition><Interval>PT30M</Interval></Repetition><StartBoundary>$at</StartBoundary></TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author"><UserId>$user</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT1H</ExecutionTimeLimit>
  </Settings>
  <Actions Context="Author"><Exec><Command>$command</Command><Arguments>$arguments</Arguments></Exec></Actions>
</Task>
"@
}

# Makes the task with schtasks, and gives its exit code and its words.
function New-TrialTask([string]$Name, [string]$Xml, [string]$Folder) {
  $file = Join-Path $Folder "$Name.xml"
  [IO.File]::WriteAllText($file, $Xml, [Text.Encoding]::Unicode)
  $words = cmd /c "schtasks /Create /F /TN $Name /XML `"$file`" 2>&1"
  return "exit $LASTEXITCODE, $($words -join ' ')"
}

function Remove-TrialTask([string]$Name) {
  $words = cmd /c "schtasks /Delete /F /TN $Name 2>&1"
  $deleted = "exit $LASTEXITCODE, $($words -join ' ')"
  $null = cmd /c "schtasks /Query /TN $Name 2>&1"
  if ($LASTEXITCODE -eq 0) { return "STILL THERE after: $deleted" }
  return "gone ($deleted)"
}

function Wait-File([string]$Path, [int]$Seconds) {
  for ($i = 0; $i -lt $Seconds * 10 -and -not (Test-Path $Path); $i++) { Start-Sleep -Milliseconds 100 }
  return Test-Path $Path
}
