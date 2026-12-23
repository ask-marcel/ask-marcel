import { describe, expect, it } from 'bun:test';
import { goBackText, namesOldHome, withNewHome } from './old-names.ts';

const WORK = 'C:/Users/ana/work';

describe('a path into the workspace folder that moved', () => {
  it.each([
    ['output: .auto-chef/data/tickets', 'output: .marcel/data/tickets'],
    ['run: tool --out=.auto-chef/data ".auto-chef/x"', 'run: tool --out=.marcel/data ".marcel/x"'],
    ['Two: `.auto-chef/a` and `./.auto-chef/b`.', 'Two: `.marcel/a` and `./.marcel/b`.'],
    [String.raw`output: .auto-chef\data`, String.raw`output: .marcel\data`],
    ['{"run":"C:/Users/ana/work/.auto-chef/runs/1"}', '{"run":"C:/Users/ana/work/.marcel/runs/1"}'],
    [String.raw`{"run":"C:\\Users\\ana\\work\\.auto-chef\\runs"}`, String.raw`{"run":"C:\\Users\\ana\\work\\.marcel\\runs"}`],
    [String.raw`run: bun c:\users\Ana\work\.auto-chef\tool.ts`, String.raw`run: bun c:\users\Ana\work\.marcel\tool.ts`],
    ['run: bash /c/Users/ana/work/.auto-chef/tool.sh', 'run: bash /c/Users/ana/work/.marcel/tool.sh'],
    ['The folder is C:/Users/ana/work/.auto-chef.', 'The folder is C:/Users/ana/work/.marcel.'],
  ])('gets the new name: %s', (text, renamed) => {
    expect(withNewHome(text, WORK)).toBe(renamed);
  });

  it('is found by the full path on Linux and Mac too, where a capital letter makes another folder', () => {
    expect(withNewHome('/home/ana/my work+/.auto-chef/x', '/home/ana/my work+')).toBe('/home/ana/my work+/.marcel/x');
    expect(withNewHome('/home/Ana/w/.auto-chef/x and /mnt/home/ana/w/.auto-chef/x', '/home/ana/w')).toBe('/home/Ana/w/.auto-chef/x and /mnt/home/ana/w/.auto-chef/x');
  });
});

describe('the name in a text of a workspace on a share', () => {
  it('is found with one or two backslashes', () => {
    expect(withNewHome(String.raw`\\\\pc\\team\\.auto-chef\\x and \\pc\team\.auto-chef\x`, String.raw`\\pc\team`)).toBe(
      String.raw`\\\\pc\\team\\.marcel\\x and \\pc\team\.marcel\x`
    );
  });
});

describe('another text with the old name', () => {
  it.each([
    'The old data is in D:/old-pc/.auto-chef/memory.',
    String.raw`Backup: \\server\share\.auto-chef\memory`,
    'See https://example.com/docs/.auto-chef/setup',
    'Copy each draft to D:/backup/.auto-chef/x.',
    'Never write ".auto-chef" in a mail to a client.',
    'Never write .auto-chef in a mail.',
    '~/other/.auto-chef/x, ~/.auto-chef/x and $HOME/.auto-chef/x',
    'D:/C:/Users/ana/work/.auto-chef/x',
    'C:/Users/ana/work/.auto-chef-old/x',
    'C:/Users/ana/work/.auto-chef.zip',
    'my.auto-chef/x',
    'auto-chef-plan-2026-12-21.md',
  ])('stays as it is: %s', (text) => {
    expect(withNewHome(text, WORK)).toBe(text);
  });

  it.each([
    ['D:/old-pc/.auto-chef/memory', true],
    ['Never write ".auto-chef" in a mail.', true],
    ['.marcel/data', false],
    ['auto-chef-plan-2026-12-21.md, .auto-chef-old/x, x-.auto-chef/x and .auto-chef.zip', false],
  ])('is one for the owner to look at, when it names the folder: %s', (text, names) => {
    expect(namesOldHome(text)).toBe(names);
  });
});

describe('the page with the way back', () => {
  it('lists the texts of the owner that changed, and those to look at, and no empty list', () => {
    const page = goBackText({ changed: ['memory/a.md', 'plugins/b.md'], look: ['tools/c.ts'] });

    expect(page).toContain('at the same path\n\n- memory/a.md\n- plugins/b.md\n');
    expect(page).toContain('could not read them\n\n- tools/c.ts\n');
    expect(goBackText({ changed: [], look: [] }).match(/^## .*$/gm)).toEqual(['## The way back to a version with the old name']);
  });

  it('says to copy no old text back, to keep the state of the writes, and where the notes are', () => {
    const page = goBackText({ changed: [], look: [] });

    expect(page).toContain('Do not copy the files of this folder back.');
    expect(page).toContain('`writes` says which changes are done, and an older text could do them a second time');
    expect(page).toContain('Copy them to `auto-chef-plan-<day>.md`.');
  });

  it('gives the settings of the store their old name back, in place of the notice, and says what comes back with it', () => {
    const page = goBackText({ changed: [], look: [] });

    expect(page).toContain('delete `store/.decant.json` (only a notice), and rename `store/.sync-settings.json` to `.decant.json`');
    expect(page).toContain('back on the wrong day, and shows these tasks as news one time');
    expect(page.match(/^\d\./gm)).toEqual(['1.', '2.', '3.', '4.', '5.', '6.']);
  });
});
