import { expect, it } from 'bun:test';
import { taskXml, userIdIn } from './task-xml.ts';

it('the job names the user, each 30 minutes, also on battery, and starts the program through conhost with no window', () => {
  const xml = taskXml({
    userId: 'S-1-5-21-1001',
    conhost: String.raw`C:\Windows\System32\conhost.exe`,
    command: [String.raw`C:\R&D <x>\ask-marcel.exe`, 'background-job'],
    firstStart: '2026-12-07T09:01:00',
  });

  expect(xml.split('\n').map((line) => line.trim())).toEqual([
    '<?xml version="1.0" encoding="UTF-16"?>',
    '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
    '<RegistrationInfo><Description>Ask Marcel keeps your copy of Microsoft 365 up to date. To stop it, say to him: switch off the background update.</Description></RegistrationInfo>',
    '<Triggers>',
    '<TimeTrigger><Repetition><Interval>PT30M</Interval></Repetition><StartBoundary>2026-12-07T09:01:00</StartBoundary></TimeTrigger>',
    '</Triggers>',
    '<Principals>',
    '<Principal id="Author"><UserId>S-1-5-21-1001</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal>',
    '</Principals>',
    '<Settings>',
    '<MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>',
    '<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
    '<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
    '<StartWhenAvailable>true</StartWhenAvailable>',
    '<ExecutionTimeLimit>PT4H</ExecutionTimeLimit>',
    '</Settings>',
    String.raw`<Actions Context="Author"><Exec><Command>C:\Windows\System32\conhost.exe</Command><Arguments>--headless &quot;C:\R&amp;D &lt;x&gt;\ask-marcel.exe&quot; background-job</Arguments></Exec></Actions>`,
    '</Task>',
    '',
  ]);
});

it('finds the id of the user beside a name that another code page damaged', () => {
  expect(userIdIn('"NORTH\\ad\u{FFFD}","S-1-5-21-3623811015-3361044348-30300820-1013"\r\n')).toBe('S-1-5-21-3623811015-3361044348-30300820-1013');
  expect(userIdIn('"x","S-1-12-1-44-55"')).toBe('S-1-12-1-44-55');
  expect(userIdIn('ERROR')).toBeUndefined();
});
