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
    expect(found.runtime).toEqual([{ name: 'Bun', license: 'MIT', text: 'text of https://example.com/Bun' }]);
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

    expect(found.libraries.map(({ name }) => name)).toEqual(['one 1.0.0', 'inner']);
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

describe('a pin for another version', () => {
  const files = { ...library('one'), 'one/a.js': 'x' };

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

  it('stops the build when that repository has no text for one of them', async () => {
    await expect(find('office-gap', { ...files, 'texts/one.txt': 'MIT License\n' })).rejects.toThrow(`${OFFICE} holds @x/two`);
  });
});
