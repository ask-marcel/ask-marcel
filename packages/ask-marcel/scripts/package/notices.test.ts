import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';
import { checkStage } from './finish.ts';
import { NOTICES, noticesText, packedLibraries, publishedText } from './notices.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-notices-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const put = (file: string, text: string): void => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), text);
};

const ONE = { name: 'one 1.0.0', license: 'MIT', text: 'Copyright one' };
const BUN = { name: 'Bun', license: 'MIT', text: 'Copyright Bun' };

describe('the libraries in the program', () => {
  it('are the folders of the files whose code the bundler packed, for each place of a library', () => {
    const inputs = {
      '../tool/node_modules/one/a.js': { bytesInOutput: 5 },
      '../tool/node_modules/one/lib/b.js': { bytesInOutput: 1 },
      '../tool/node_modules/one/node_modules/@x/two/c.js': { bytesInOutput: 2 },
      '../tool/node_modules/unused/a.js': { bytesInOutput: 0 },
      'src/main.ts': { bytesInOutput: 9 },
    };

    expect([...packedLibraries({ outputs: { program: { inputs } } }, '/work/build')]).toEqual([
      ['/work/tool/node_modules/one', ['/work/tool/node_modules/one/a.js', '/work/tool/node_modules/one/lib/b.js']],
      ['/work/tool/node_modules/one/node_modules/@x/two', ['/work/tool/node_modules/one/node_modules/@x/two/c.js']],
    ]);
  });
});

describe('the text of a package', () => {
  it('is each of its license files, and nothing from a package that has none', () => {
    put('published/LICENCE.md', 'the license\r\nline two\r\n');
    put('published/NOTICE', 'the notice');
    put('published/README.md', 'license: MIT');
    put('published/licenses/a.txt', 'in a folder');
    put('silent/README.md', 'license: MIT');

    expect(publishedText(path.join(root, 'published'))).toBe('the license\nline two\n\nthe notice');
    expect(publishedText(path.join(root, 'silent'))).toBe('');
  });
});

describe('the notices file', () => {
  it('has each library one time, by name, with its text, then Bun', () => {
    const text = noticesText([{ ...ONE, name: 'two 2.0.0', license: '(MIT OR GPL-3.0-or-later)', text: 'Copyright two' }, ONE, ONE], [BUN]);
    const heads = text.split('\n').filter((line) => /^\S.* \(.*\)$/.test(line));

    expect(heads).toEqual(['one 1.0.0 (MIT)', 'two 2.0.0 (MIT OR GPL-3.0-or-later)', 'Bun (MIT)']);
    expect(text).toContain(`one 1.0.0 (MIT)\n${'-'.repeat(80)}\n\nCopyright one\n`);
  });

  it('gives the address of the code under the name of a part of Bun', () => {
    expect(noticesText([ONE], [{ ...BUN, code: 'https://example.com/bun' }])).toContain(`Bun (MIT)\n${'-'.repeat(80)}\n\nIts code: https://example.com/bun\n\nCopyright Bun`);
  });

  it.each(['MIT', 'ISC', '(MIT AND Zlib)', 'GPL-3.0-only OR Apache-2.0'])('takes a library under %s', (license) => {
    expect(noticesText([{ ...ONE, license }], [BUN])).toContain('Copyright one');
  });

  it.each(['GPL-3.0-only', 'LGPL-2.1-or-later', 'MIT AND GPL-3.0-only', '(ISC OR MIT OR Zlib) AND GPL-3.0-only', 'no license name', ''])(
    'stops the build at a library under "%s"',
    (license) => {
      expect(() => noticesText([{ ...ONE, license }], [BUN])).toThrow('the license of one 1.0.0 is not on the list');
    }
  );

  it('takes the W3C Document License only for the code inside domino', () => {
    const w3c = { ...ONE, license: 'W3C-Document' };

    expect(noticesText([{ ...w3c, inside: '@mixmark-io/domino' }], [BUN])).toContain('Copyright one');
    expect(() => noticesText([{ ...w3c, inside: 'another' }], [BUN])).toThrow('is not on the list: W3C-Document');
    expect(() => noticesText([w3c], [BUN])).toThrow('is not on the list: W3C-Document');
    expect(() => noticesText([{ ...ONE, license: 'GPL-3.0-only', inside: '@mixmark-io/domino' }], [BUN])).toThrow('is not on the list: GPL-3.0-only');
  });

  it('takes the LGPL only for a part of Bun, and no other license there', () => {
    expect(noticesText([ONE], [{ ...BUN, license: 'LGPL-2.1-or-later' }])).toContain('Copyright Bun');
    expect(() => noticesText([ONE], [{ ...BUN, license: 'GPL-3.0-only' }])).toThrow('the license of Bun is not on the list');
  });

  it('stops the build when a text is missing, or when nothing was found', () => {
    expect(() => noticesText([{ ...ONE, text: '' }], [BUN])).toThrow('no license text of one 1.0.0');
    expect(() => noticesText([ONE], [{ ...BUN, text: '' }])).toThrow('no license text of Bun');
    expect(() => noticesText([], [BUN])).toThrow('no library');
    expect(() => noticesText([ONE], [])).toThrow('no text of Bun');
  });
});

describe('the folder of a package', () => {
  const PLAYWRIGHT = ['playwright', 'playwright-core'].flatMap((name) => ['LICENSE', 'NOTICE', 'ThirdPartyNotices.txt'].map((file) => `bin/node_modules/${name}/${file}`));
  const FILES = ['LICENSE', NOTICES, ...PLAYWRIGHT];
  const stageWith = (name: string, texts: Readonly<Record<string, string>>): string => {
    put(path.join(name, 'SKILL.md'), 'text');
    for (const [file, text] of Object.entries(texts)) put(path.join(name, file), text);
    return path.join(root, name);
  };
  const whole = Object.fromEntries(FILES.map((file) => [file, 'text']));

  it('goes into a zip when it has its license, the notices and the files of Playwright', () => {
    expect(() => checkStage(stageWith('whole', whole))).not.toThrow();
  });

  it.each(FILES)('gives no zip without %s, or when it is empty', (file) => {
    const name = file.replaceAll('/', '-');
    const without = Object.fromEntries(Object.entries(whole).filter(([one]) => one !== file));
    const [missing, empty] = [stageWith(`no-${name}`, without), stageWith(`empty-${name}`, { ...whole, [file]: '\n' })];

    expect(() => checkStage(missing)).toThrow(`the package has no ${file}`);
    expect(() => checkStage(empty)).toThrow(`the package has no ${file}`);
  });
});
