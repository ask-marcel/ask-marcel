# Does a black window flash? A look of three minutes

For a person with Windows 11. You need no Ask Marcel, no Microsoft sign-in and no admin rights. The line makes three small tasks on your computer that only call your own computer (`ping`). It sends nothing and changes nothing else.

1. **Laptop: pull out the power cable.** Then close what you don't need, and open **Windows PowerShell** from the Start menu (not "as administrator", and not "PowerShell 7").
2. Copy this line into it and press Enter:

```powershell
$d="$env:TEMP\AskMarcelTrial";$s="$env:SystemRoot\System32";$null=mkdir $d -Force;Add-Type -OutputType WindowsApplication -OutputAssembly "$d\quiet.exe" -TypeDefinition 'using System.Diagnostics;class P{static void Main(){var s=new ProcessStartInfo("ping","-n 4 127.0.0.1"){UseShellExecute=false,CreateNoWindow=true};Process.Start(s).WaitForExit();}}';$u=[Security.SecurityElement]::Escape([Security.Principal.WindowsIdentity]::GetCurrent().Name);$n=0;foreach($c in @("$s\ping.exe",'-n 4 127.0.0.1'),@("$s\conhost.exe","--headless $s\ping.exe -n 4 127.0.0.1"),@("$d\quiet.exe",'')){$n++;[IO.File]::WriteAllText("$d\$n.xml",@('<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Principals><Principal id="A"><UserId>{0}</UserId><LogonType>InteractiveToken</LogonType></Principal></Principals><Settings><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries></Settings><Actions Context="A"><Exec><Command>{1}</Command><Arguments>{2}</Arguments></Exec></Actions></Task>' -f $u,$c[0],$c[1])[0],[Text.Encoding]::Unicode);$null=schtasks /Create /F /TN "AskMarcelTrial$n" /XML "$d\$n.xml";"Start $n comes in 5 seconds. Look at the screen and go on typing.";Start-Sleep 5;$null=schtasks /Run /TN "AskMarcelTrial$n";Start-Sleep 8};1..3|ForEach-Object{$i=Get-ScheduledTaskInfo "AskMarcelTrial$_";"Start ${_}: $($i.LastRunTime), code $($i.LastTaskResult)"};"On battery: $((Get-CimInstance Win32_Battery).BatteryStatus -contains 1)";"The end. Which starts showed a window: 1, 2, 3?"
```

3. At once, click into Notepad and **type any words without a stop for 45 seconds**. Look at the screen. Three starts come, one after the other. The window says their numbers; look at them at the end.
4. Answer:

| Question | Start 1 | Start 2 | Start 3 |
|:---|:---|:---|:---|
| Did a window come, also for one moment only? | yes / no | yes / no | yes / no |
| Did a letter of your typing get lost? | yes / no | yes / no | yes / no |

5. Send the answers with the last five lines of the PowerShell window. They have times and codes, no names.
6. Remove everything with this line:

```powershell
1..3|ForEach-Object{schtasks /Delete /F /TN "AskMarcelTrial$_"};Remove-Item "$env:TEMP\AskMarcelTrial" -Recurse -Force
```

**How to read it.** Start 1 must show a window: it proves that you would see one. If it doesn't, the look says nothing. Code 0 means that the start ran.
