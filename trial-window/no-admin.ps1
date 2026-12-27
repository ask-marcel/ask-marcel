# Runs as somebody with no admin rights: makes the task, starts it, looks if the program ran, and deletes the task.
param([string]$Folder, [string]$Label)
. (Join-Path $PSScriptRoot 'task.ps1')
$name = "AskMarcelTrial-$Label"
$who = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
$lines = @("admin rights: $($who.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))")
$xml = New-TaskXml (Join-Path $env:SystemRoot 'System32\conhost.exe') "--headless `"$Folder\probe.exe`" `"$Folder`" $Label 1" (Get-Date).AddHours(1)
$lines += "make: $(New-TrialTask $name $xml $Folder)"
$words = cmd /c "schtasks /Run /TN $name 2>&1"
$lines += "start: exit $LASTEXITCODE, $($words -join ' ')"
$lines += "the program ran: $(Wait-File "$Folder\$Label.json" 20)"
Start-Sleep -Seconds 2
$lines += "delete: $(Remove-TrialTask $name)"
[IO.File]::WriteAllLines("$Folder\$Label.part", $lines)
Move-Item "$Folder\$Label.part" "$Folder\$Label.txt"
