import { expect, it } from 'bun:test';
import { agentText, canServiceStart, serviceText, TIMER_TEXT } from './unit-text.ts';

it('the service of Linux starts the program once, with each sign of its path as it is', () => {
  expect(serviceText(['/home/ada/50% new $x/ask-marcel', 'background-job'])).toBe(
    [
      '[Unit]',
      'Description=Ask Marcel keeps your copy of Microsoft 365 up to date',
      '',
      '[Service]',
      'Type=oneshot',
      'ExecStart="/home/ada/50%% new $x/ask-marcel" "background-job"',
      'TimeoutStartSec=4h',
      '',
    ].join('\n')
  );
});

it('systemd refuses a path with a quote or a backslash', () => {
  const answers = ['/home/ada/50% new $x', '/a"b', "/a'b", String.raw`/a\b`].map((program) => canServiceStart(program));
  expect(answers).toEqual([true, false, false, false]);
});

it('the timer of Linux starts it each 30 minutes, and once after a time when the computer was off', () => {
  expect(TIMER_TEXT.split('\n')).toEqual([
    '[Unit]',
    'Description=Ask Marcel starts the background update. To stop it, say to him: switch off the background update',
    '',
    '[Timer]',
    'OnCalendar=*:0/30',
    'Persistent=true',
    '',
    '[Install]',
    'WantedBy=timers.target',
    '',
  ]);
});

it('the agent of Mac starts the program at each full and half hour, and when it is loaded', () => {
  const lines = agentText('com.x', ['/Users/ada/R&D <x>/ask-marcel', 'background-job']).split('\n');

  expect(lines.map((line) => line.trim())).toEqual([
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "https://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '<key>Label</key><string>com.x</string>',
    '<key>ProgramArguments</key><array><string>/Users/ada/R&amp;D &lt;x&gt;/ask-marcel</string><string>background-job</string></array>',
    '<key>StartCalendarInterval</key><array><dict><key>Minute</key><integer>0</integer></dict><dict><key>Minute</key><integer>30</integer></dict></array>',
    '<key>RunAtLoad</key><true/>',
    '</dict>',
    '</plist>',
    '',
  ]);
});
