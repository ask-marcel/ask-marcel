import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// A release page is short and sends the reader here. So each limit that a person must know stands in the docs.
const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'docs', file), 'utf8');

describe('the limits that a release page leaves to the docs', () => {
  it.each([
    ['a deadline can be missed', 'guide.md', 'he can miss one or read it wrong'],
    ['a real sign-in on a Mac has no report', 'guide.md', 'We have no report of a real sign-in yet'],
    ['a real sign-in with the zip for Bun has no report', 'run-with-bun.md', 'We have no report of a real sign-in with this zip yet.'],
    ['the first look names nothing as new', 'guide.md', 'His first look names nothing as new'],
    ['a double task with other words is not seen', 'guide.md', 'With other words or another date, he does not see it'],
    ['what the copy lacks is in Outlook', 'guide.md', '| Your plan says "Not in your copy yet" | Look in Outlook and Teams yourself'],
    ['a damaged file is not repaired', 'guide.md', 'does not repair the file'],
    ['older mail can be missed after a restore', 'your-data.md', 'the plan can miss older mail that came after it'],
    ['a look into the backup comes first', 'your-data.md', 'Open the zip and look, before you count on it.'],
    ['a cloud folder asks each time', 'your-data.md', 'he asks each time: for a backup, and before he puts one back.'],
    ['a window can close early', 'background-update.md', 'closes after about 90 seconds'],
    ['with no sign-in, new mail stops', 'background-update.md', 'Your copy then gets no new mail when the old sign-in ends, mostly within 2 hours.'],
    ['the day on Linux was with one version', 'background-update.md', 'on Linux, with a real account. That was version 1.0.0.'],
    ['an old version is silent in a scheduled run', 'new-versions.md', 'Version 1.2.1 and older say nothing in a scheduled run'],
    ['test-1 is not safe', 'new-versions.md', 'it could run code from a prepared file in the folder where you start it'],
    ['a resting plugin has older data', 'plugins.md', 'A plugin that rests shows older data.'],
    ['two plugins of one website wait for each other', 'plugins.md', 'must not run side by side'],
    ['the first page can leave out a plugin', 'plugins.md', 'what a plugin adds can stand only in the full plan'],
  ])('%s', (_limit, file, words) => {
    expect(textOf(file)).toContain(words);
  });

  it.each(['| Any agent | Mac | A real sign-in | No report yet |', '| Any agent | All | A real sign-in with the zip for Bun | No report yet |'])(
    'the agent can read it too: %s',
    (row) => {
      expect(textOf('../skills/ask-marcel/references/harnesses.md')).toContain(row);
    }
  );
});
