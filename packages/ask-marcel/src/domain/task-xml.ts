// The job of the Windows task scheduler that starts the background update: for the own user with no admin rights, each 30 minutes, also on
// battery, and one late start after a sleep. Tried on Windows Server 2025 on 27 Dec 2026: with `conhost --headless` no window comes,
// and a console program that the scheduler starts by itself opens one that takes the keyboard.

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escaped = (text: string): string => text.replaceAll(/[&<>"]/g, (sign) => ENTITIES[sign] ?? sign);

// The words are our own program and its command: a path of Windows has no quote in it, and none of them ends with a backslash.
const quoted = (word: string): string => (word.includes(' ') ? `"${word}"` : word);

// The id of the user in the answer of `whoami /user /fo csv /nh`: his name there can have signs that another code page shows wrong.
export const userIdIn = (text: string): string | undefined => /S-1-\d+(?:-\d+)+/.exec(text)?.[0];

export type TaskPlan = { readonly userId: string; readonly conhost: string; readonly command: ReadonlyArray<string>; readonly firstStart: string };

// `firstStart`: a local time with no zone, so that the scheduler counts in the clock of the computer.
export const taskXml = ({ userId, conhost, command, firstStart }: TaskPlan): string => `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Ask Marcel keeps your copy of Microsoft 365 up to date. To stop it, say to him: switch off the background update.</Description></RegistrationInfo>
  <Triggers>
    <TimeTrigger><Repetition><Interval>PT30M</Interval></Repetition><StartBoundary>${escaped(firstStart)}</StartBoundary></TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author"><UserId>${escaped(userId)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT4H</ExecutionTimeLimit>
  </Settings>
  <Actions Context="Author"><Exec><Command>${escaped(conhost)}</Command><Arguments>${escaped(['--headless', ...command].map((word) => quoted(word)).join(' '))}</Arguments></Exec></Actions>
</Task>
`;
