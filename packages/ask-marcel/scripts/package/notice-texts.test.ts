import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';
import type { Pin, Pins, Sources } from './notice-texts.ts';
import { findNotices } from './notice-texts.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-notice-texts-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const pin = (name: string, more: Partial<Pin> = {}): Pin => ({ name, license: 'MIT', url: `https://example.com/${name}`, sha256: '', ...more });
const PINS: Pins = { bun: '1.0.0', runtime: [pin('Bun')], libraries: {}, inside: {} };

const download: Sources['download'] = async ({ url }) => `text of ${url}\r\n`;

// The files of a tool under its node_modules. The program holds each file that ends with .js.
type Files = Readonly<Record<string, string>>;
const find = async (name: string, files: Files, sources: Partial<Sources> = {}): ReturnType<typeof findNotices> => {
  const folder = path.join(root, name);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, 'node_modules', file)), { recursive: true });
    writeFileSync(path.join(folder, 'node_modules', file), text);
  }
  const packed = Object.keys(files).filter((file) => file.endsWith('.js'));
  const inputs = Object.fromEntries(packed.map((file) => [`node_modules/${file}`, { bytesInOutput: 1 }]));
  const known: Sources = { pins: PINS, bun: '1.0.0', prebuilt: {}, syncTexts: path.join(folder, 'node_modules', 'texts'), download };
  return findNotices({ outputs: { program: { inputs } } }, folder, { ...known, ...sources });
};
const manifest = (name: string, version = '1.0.0', license: unknown = 'MIT'): string => JSON.stringify({ name, version, license });
const library = (name: string): Files => ({ [`${name}/package.json`]: manifest(name), [`${name}/LICENSE`]: `Copyright ${name}` });

describe('the text of a library in the program', () => {
  it('comes from its package, and the text of Bun from the pins', async () => {
    const found = await find('plain', { ...library('one'), 'one/a.js': 'x' });

    expect(found.libraries).toEqual([{ name: 'one 1.0.0', license: 'MIT', text: 'Copyright one' }]);
    expect(found.runtime).toEqual([{ name: 'Bun 1.0.0', license: 'MIT', text: 'text of https://example.com/Bun', code: 'https://example.com/Bun' }]);
  });

  it('names for each part of Bun the repository and the commit of its code', async () => {
    const runtime = [pin('part', { url: 'https://raw.githubusercontent.com/some/part/abc123/docs/LICENSE' }), pin('moved', { code: 'https://example.com/code' })];
    const found = await find('code', { ...library('one'), 'one/a.js': 'x' }, { pins: { ...PINS, runtime } });

    expect(found.runtime.map(({ name, code }) => [name, code])).toEqual([
      ['part', 'https://github.com/some/part/tree/abc123'],
      ['moved', 'https://example.com/code'],
    ]);
  });

  it('comes from a pin when the package has none, with the note of the pin, and is empty with no pin', async () => {
    const files = { 'one/package.json': manifest('one'), 'one/a.js': 'x' };
    const pins = { ...PINS, libraries: { 'one@1.0.0': pin('one', { license: 'ISC', note: 'A note.' }) } };
    const [pinned, silent] = [await find('pinned', files, { pins }), await find('silent', files)];

    expect(pinned.libraries).toEqual([{ name: 'one 1.0.0', license: 'ISC', text: 'A note.\n\ntext of https://example.com/one' }]);
    expect(silent.libraries).toEqual([{ name: 'one 1.0.0', license: 'MIT', text: '' }]);
  });

  it('has no license name when the package gives none', async () => {
    const found = await find('unnamed', { ...library('one'), 'one/package.json': manifest('one', '1.0.0', { type: 'MIT' }), 'one/a.js': 'x' });

    expect(found.libraries[0]?.license).toBe('no license name');
  });
});

describe('a library with the code of others in its file', () => {
  const files = { ...library('one'), 'one/a.js': 'function getDefaultExportFromCjs(x) {}' };

  it('stops the build when no list says whose code it is', async () => {
    await expect(find('unknown', files)).rejects.toThrow('one 1.0.0 has a file with the code of others');
  });

  it('brings the texts of the libraries inside it, from the pins', async () => {
    const found = await find('inside', files, { pins: { ...PINS, inside: { 'one@1.0.0': [pin('inner')] } } });

    expect(found.libraries.map(({ name, inside }) => [name, inside])).toEqual([
      ['one 1.0.0', undefined],
      ['inner', 'one'],
    ]);
  });

  it('brings the installed libraries that the office CLI names, each from its nearest place', async () => {
    const near = { 'two/node_modules/three/package.json': manifest('three', '3.0.0'), 'two/node_modules/three/LICENSE': 'near' };
    const prebuilt = { 'node_modules/one': [['two'], ['two', 'three']] };
    const found = await find('prebuilt', { ...files, ...library('two'), ...library('three'), ...near }, { prebuilt });

    expect(found.libraries.map(({ name, text }) => `${name}: ${text}`)).toEqual(['one 1.0.0: Copyright one', 'two 1.0.0: Copyright two', 'three 3.0.0: near']);
  });

  it('stops the build when a library that the office CLI names is not installed', async () => {
    await expect(find('absent', files, { prebuilt: { 'node_modules/one': [['gone']] } })).rejects.toThrow('gone is in a file of another library, and it is not installed');
  });
});

const withLine = (line: string): Files => ({ ...library('one'), 'one/a.js': `x;\n${line}\nx;` });

describe('a library with a copyright line of others in its file', () => {
  it.each([
    ' * Copyright (c) 2014 Ada Writer <ada@example.com>',
    '// (C) 2010-2012 Ada Writer',
    '/* tool.js © 2011 Ada Writer */',
    '# Copyright Ada Writer. All rights reserved.',
    '// Copyright 2014 (the author) https://example.com/ada Ada Writer',
    '//(c)2014 Ada Writer',
  ])('stops the build at "%s" when no text names the holder', async (line) => {
    await expect(find(`holder-${Bun.hash(line)}`, withLine(line))).rejects.toThrow('one 1.0.0 holds code of ada writer, and no text names them');
  });

  it('takes the line when a text of the library names the holder, with other years', async () => {
    const line = '// Copyright 2014 Ada Writer';
    const own = await find('holder-own', { ...withLine(line), 'one/LICENSE': 'Copyright (c) 2010-2020\nAda Writer' });
    const inside = { 'one@1.0.0': [pin('copied', { note: '(C) 2014 Ada Writer' })] };
    const pinned = await find('holder-pin', withLine(line), { pins: { ...PINS, inside } });

    expect([own.libraries.length, pinned.libraries.length]).toEqual([1, 2]);
  });

  it('names each holder that is missing', async () => {
    await expect(find('holder-two', withLine('// Copyright 2014 Ada Writer\n// Copyright 2015 Bo Coder'))).rejects.toThrow('holds code of ada writer, bo coder, and');
  });

  it('does not find a short name inside a longer word', async () => {
    const files = { ...withLine('// Copyright 2011 W3C'), 'one/LICENSE': 'the law3cases' };

    await expect(find('holder-short', files)).rejects.toThrow('holds code of w3c');
  });

  it('does not read code or the words of a license as a copyright line', async () => {
    const found = await find('holder-none', withLine('list.map((c) => c.id);\n// copyright notice, this list\n// The above copyright notice\nx = "Copyright";'));

    expect(found.libraries).toHaveLength(1);
  });
});

const withSpelling = (name: string, holder = 'contoso inc', reason = 'the license leaves out the legal form'): Pins => ({ ...PINS, spellings: { [name]: [{ holder, reason }] } });

describe('a holder in another spelling', () => {
  const files = withLine('// Copyright 2020 Contoso, Inc.');

  it('is accepted for the library that the entry names', async () => {
    const found = await find('spelling-own', files, { pins: withSpelling('one') });

    expect(found.libraries.map(({ name }) => name)).toEqual(['one 1.0.0']);
  });

  it('stops the build when the entry is for another library or another holder, and the message gives both ways out', async () => {
    const message = /holds code of contoso inc, and no text names them\. .*"inside" of notice-pins\.json\. .*"spellings", with the reason/;

    await expect(find('spelling-other', { ...files, ...library('two'), 'two/a.js': 'x' }, { pins: withSpelling('two') })).rejects.toThrow(message);
    await expect(find('spelling-holder', files, { pins: withSpelling('one', 'fabrikam') })).rejects.toThrow(message);
  });

  it('stops the build when an entry has no reason, for any library', async () => {
    await expect(find('spelling-silent', { ...library('one'), 'one/a.js': 'x' }, { pins: withSpelling('two', 'contoso inc', ' ') })).rejects.toThrow(
      'gives no reason for contoso inc of two'
    );
  });

  it('is not looked for in a library with no text: the check of the texts names that library', async () => {
    const found = await find('spelling-no-text', { 'one/package.json': manifest('one'), 'one/a.js': '// Copyright 2020 Contoso' });

    expect(found.libraries).toEqual([{ name: 'one 1.0.0', license: 'MIT', text: '' }]);
  });
});

describe('a pin for another version', () => {
  const files = { ...library('one'), 'one/a.js': 'x' };

  it('does not matter when it is the pin of another library', async () => {
    const pins = { ...PINS, inside: { 'one-more@0.9.0': [pin('inner')], 'two@1.0.0': [pin('inner')] } };
    const found = await find('other-pin', files, { pins });

    expect(found.libraries.map(({ name }) => name)).toEqual(['one 1.0.0']);
  });

  it('stops the build: nobody looked at the new version', async () => {
    const pins = { ...PINS, inside: { 'one@0.9.0': [pin('inner')] } };

    await expect(find('old-inside', files, { pins })).rejects.toThrow('has one@0.9.0, and the program holds 1.0.0');
    await expect(find('old-bun', files, { bun: '1.0.1' })).rejects.toThrow('the texts for Bun 1.0.0, and this is Bun 1.0.1');
  });
});

describe('an office package inside ask-marcel-office-sync', () => {
  const OFFICE = '@ask-marcel/office-read';
  const code = '// ../node_modules/one/lib/a.js\nx\n// ../node_modules/one/lib/b.js\n// ../node_modules/@x/two/a.js\n';
  const files = { [`${OFFICE}/package.json`]: manifest(OFFICE), [`${OFFICE}/LICENSE`]: 'ours', [`${OFFICE}/dist/index.js`]: code };

  it('brings the texts that this repository has for the libraries in it, with their licenses', async () => {
    const found = await find('office', { ...files, 'texts/one.txt': 'BSD 3-Clause License\n\nCopyright one\n', 'texts/@x-two.txt': 'My own terms' });

    expect(found.libraries).toEqual([
      { name: `${OFFICE} 1.0.0`, license: 'MIT', text: 'ours' },
      { name: `one, in ${OFFICE}`, license: 'BSD-3-Clause', text: 'BSD 3-Clause License\n\nCopyright one' },
      { name: `@x/two, in ${OFFICE}`, license: 'no license name', text: 'My own terms' },
    ]);
  });

  it.each([
    ['MIT License', 'MIT'],
    ['ISC License', 'ISC'],
    ['BSD 2-Clause License', 'BSD-2-Clause'],
  ])('knows a text with the title "%s" as %s', async (title, license) => {
    const found = await find(`office-${license}`, { ...files, 'texts/one.txt': `${title}\n\nCopyright one`, 'texts/@x-two.txt': 'MIT License\n' });

    expect(found.libraries[1]).toEqual({ name: `one, in ${OFFICE}`, license, text: `${title}\n\nCopyright one` });
  });

  it('reads the names only from the comment lines that the bundler wrote', async () => {
    const bundle = '\t// ../node_modules/one/a.js\nx = "see // ../node_modules/fake/a.js";\n';
    const found = await find('office-lines', { ...files, [`${OFFICE}/dist/index.js`]: bundle, 'texts/one.txt': 'MIT License\n' });

    expect(found.libraries.map(({ name }) => name)).toEqual([`${OFFICE} 1.0.0`, `one, in ${OFFICE}`]);
  });

  it('stops the build when that repository has no text for one of them', async () => {
    await expect(find('office-gap', { ...files, 'texts/one.txt': 'MIT License\n' })).rejects.toThrow(`${OFFICE} holds @x/two`);
  });
});
