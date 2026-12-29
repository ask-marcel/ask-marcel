import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Patch } from './patches.ts';
import { CHILD, LOCATOR, LOCATOR_BUNDLE } from './patches.ts';

// Each patch in a small file with the line of the tool that it changes. The file runs as in the compiled program, and as in the
// zip for Bun, where the words after Bun must be there too: without them, Bun takes the settings of the folder where it starts.
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel-patches-'));
const root = realpathSync.native(made);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const AUTH = 'ask-marcel-office-auth';
const WORDS = ['--config=/a b/bunfig.toml', '--tsconfig-override=/a b/tsconfig.json', '/a b/ask-marcel.js'];
const BUN_FORM = `globalThis.askMarcelBun = { command: ['/other/bun', ...${JSON.stringify(WORDS)}] };`;

const answerOf = (patch: Patch, name: string, before: string, text: string): unknown => {
  expect(text.split(patch.from)).toHaveLength(2);
  const file = path.join(root, name);
  writeFileSync(file, `${before}\n${text.replace(patch.from, () => patch.to)}`);
  return JSON.parse(Bun.spawnSync([process.execPath, file], { stdout: 'pipe' }).stdout.toString());
};

const CHILD_TEXT = `const CHILD_SCRIPT = 'convert-child.ts';
const options = { spawn: (words: ReadonlyArray<string>, _how: object): void => console.log(JSON.stringify(words.slice(1))) };
${CHILD.from} {});
`;
// The line of read and write gives the program and its words. `ok` is there in the source and not in the built file.
const locatorText = (line: string): string => `const ok = (value: unknown) => ({ ok: true, value });
const [deps, paths, fromLocatorFile] = [{ execPath: '/own' }, [], async (..._all: ReadonlyArray<unknown>) => 'the file'];
const find = async () => {
  ${line}
  return recorded;
};
console.log(JSON.stringify(await find()));
export {};
`;
const inside = `globalThis.askMarcelInsideTools = ['${AUTH}'];`;

describe('the words that start Ask Marcel again from inside a tool', () => {
  it('start the conversion child: only its flag in the compiled program, and our settings before it in the zip for Bun', () => {
    expect(answerOf(CHILD, 'child-exe.ts', '', CHILD_TEXT)).toEqual(['--sync-convert-child']);
    expect(answerOf(CHILD, 'child-bun.ts', BUN_FORM, CHILD_TEXT)).toEqual([...WORDS, '--sync-convert-child']);
  });

  it.each([
    ['read and write', LOCATOR],
    ['the copy of them in the sync tool', LOCATOR_BUNDLE],
  ])('start the token helper in %s, and outside of the package the locator file counts', (_name, patch) => {
    const text = locatorText(patch.from);
    const helper = ['tool', AUTH, 'token'];

    expect(answerOf(patch, `${patch.name}-exe.ts`, inside, text)).toEqual({ ok: true, value: { command: '/own', args: helper } });
    expect(answerOf(patch, `${patch.name}-bun.ts`, `${inside}\n${BUN_FORM}`, text)).toEqual({ ok: true, value: { command: '/own', args: [...WORDS, ...helper] } });
    expect(answerOf(patch, `${patch.name}-none.ts`, '', text)).toBe('the file');
  });
});
