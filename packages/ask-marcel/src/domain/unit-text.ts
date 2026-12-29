// The job of the background update for Linux (two unit files of systemd) and for Mac (one property list of launchd): each 30 minutes, one
// late start after a sleep, for the own user with no admin rights.

// In a unit file, `%` has a meaning of its own, also between quotes. A `$` has none in the path of the program.
const quoted = (word: string): string => `"${word.replaceAll('%', '%%')}"`;
// In each word after the program, systemd also reads a `$`, a quote and a backslash. The package for Bun has paths there.
const quotedAfter = (word: string): string => quoted(word.replaceAll(/["\\]/g, String.raw`\$&`).replaceAll('$', '$$$$'));

// systemd starts no program whose path has one of these signs, and says so only when the timer is due.
export const canServiceStart = (program: string): boolean => !/["'\\]/.test(program);

export const serviceText = (command: ReadonlyArray<string>): string => {
  const [program = '', ...words] = command;
  const line = [quoted(program), ...words.map((word) => quotedAfter(word))].join(' ');
  return `[Unit]
Description=Ask Marcel keeps your copy of Microsoft 365 up to date

[Service]
Type=oneshot
ExecStart=${line}
TimeoutStartSec=4h
`;
};

export const TIMER_TEXT = `[Unit]
Description=Ask Marcel starts the background update. To stop it, say to him: switch off the background update

[Timer]
OnCalendar=*:0/30
Persistent=true

[Install]
WantedBy=timers.target
`;

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const stringOf = (text: string): string => `<string>${text.replaceAll(/[&<>]/g, (sign) => ENTITIES[sign] ?? sign)}</string>`;

export const agentText = (label: string, command: ReadonlyArray<string>): string => {
  const words = command.map((word) => stringOf(word)).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${stringOf(label)}
  <key>ProgramArguments</key><array>${words}</array>
  <key>StartCalendarInterval</key><array><dict><key>Minute</key><integer>0</integer></dict><dict><key>Minute</key><integer>30</integer></dict></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`;
};
