import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const section = textOf('references', 'folder-roles.md').split('\n## 3. Mail that an update did not read\n', 2)[1] ?? '';

// An update can end before it read all folders (`waiting-mail.ts`). The agent then looks live, and must not say more than he saw.
describe('the live look into the mail that an update did not read', () => {
  it('takes 7 days and not only the time since the last run', () => {
    expect(section).toContain('`<from>` is 7 days ago, or `since` of `changes` when that is earlier. Never take a later time');
    expect(section.match(/receivedDateTime ge [^"]*/g)).toEqual(['receivedDateTime ge <from>']);
    expect(section).not.toContain('<since>');
  });

  it('says that all was looked at only when it is true, and from which day', () => {
    expect(section).toContain('5. **Say it in "Need to know", as its first line,**');
    expect(section).toContain('"I looked live at all mail folders, for the mail since <from>", only when that is true.');
    expect(section).toContain('A folder whose command failed, or that came on no page, is one of them: give the reason.');
    expect(section).toContain('If steps 1 to 3 or the sign-in failed, write that you looked at none.');
  });

  it('has a limit in each step for a mailbox with very many folders', () => {
    expect(section).toContain('`next-page --url <url> --top 100`, at most 10 times');
    expect(section).toContain('`next-page`, at most 4 times');
    expect(section).toContain('At most 20 folders in one run');
    expect(section).toContain('the newest 50 at most');
  });

  it('only reads, and gives the new mail to the triage in a file', () => {
    expect(section).toContain('Only read: move nothing, and mark nothing as read.');
    expect(section).toContain('`<run>/live-mail.json`');
    expect(textOf('agents', 'triage.md')).toContain('`<run>/live-mail.json`, when the prompt gives it: new mail that the store does not have yet.');
  });
});
