import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { toolCallOf } from '../../src/domain/tool-call.ts';
import { oneExeEntryText } from './one-exe.ts';
import { NAMES, patchPlugin } from './patches.ts';

// A small program made as the one of the package: its tool fills the names of its messages with a `bin-names.ts` that has
// the lines of the one in ask-marcel-office-cli.
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel own $call-'));
const AUTH = 'ask-marcel-office-auth';
const BIN_NAMES = [
  "const ROLES = ['auth', 'read'] as const;",
  'type Names = { readonly bins: Readonly<Record<string, string>> };',
  'export const fillNames = (text: string, names: Names): string =>',
  '  ROLES.reduce((filled, role) => filled.replaceAll(`{${role}-bin}`, names.bins[role]), text);',
].join('\n');
const TOOL = [
  "import { fillNames } from './domain/bin-names.ts';",
  `const names = { bins: { auth: '${AUTH}', read: 'ask-marcel-office-read' } };`,
  "console.log(JSON.stringify({ message: fillNames('Run `{auth-bin} install-browser`, then `{read-bin} next-page`.', names) }));",
].join('\n');

const built = path.join(root, 'out', 'entry.js');

const messageOf = async (file: string, args: ReadonlyArray<string>): Promise<unknown> => {
  const run = Bun.spawn([process.execPath, file, ...args], { stdout: 'pipe', stderr: 'pipe' });
  return (JSON.parse(await new Response(run.stdout).text()) as { readonly message: unknown }).message;
};

beforeAll(async () => {
  mkdirSync(path.join(root, 'domain'));
  writeFileSync(path.join(root, 'domain', 'bin-names.ts'), BIN_NAMES);
  writeFileSync(path.join(root, 'tool.ts'), TOOL);
  writeFileSync(path.join(root, 'empty.ts'), 'export const answerConversion = null;');
  const empty = path.join(root, 'empty.ts');
  writeFileSync(path.join(root, 'entry.ts'), oneExeEntryText(empty, empty, [{ tool: AUTH, entry: path.join(root, 'tool.ts'), patches: [NAMES] }]));
  const applied = new Set<string>();
  const result = await Bun.build({ entrypoints: [path.join(root, 'entry.ts')], outdir: path.join(root, 'out'), target: 'bun', plugins: [patchPlugin([NAMES], applied)] });
  expect({ success: result.success, applied: [...applied] }).toEqual({ success: true, applied: ['names'] });
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('the sign-in command in a message of a tool', () => {
  it('is the whole line for a terminal inside the program of the package, and each other name stays', async () => {
    const call = toolCallOf({ program: realpathSync(process.execPath), tool: AUTH, platform: process.platform });

    expect(await messageOf(built, ['tool', AUTH])).toBe(`Run \`${call} install-browser\`, then \`ask-marcel-office-read next-page\`.`);
  });

  it('stays the short name in a tool outside that program', async () => {
    const alone = await Bun.build({ entrypoints: [path.join(root, 'tool.ts')], outdir: path.join(root, 'alone'), target: 'bun', plugins: [patchPlugin([NAMES], new Set())] });

    expect(alone.success).toBe(true);
    expect(await messageOf(path.join(root, 'alone', 'tool.js'), [])).toBe(`Run \`${AUTH} install-browser\`, then \`ask-marcel-office-read next-page\`.`);
  });

  it('keeps a path with `$&`, which has a meaning in a replacement', async () => {
    writeFileSync(path.join(root, 'odd.ts'), "globalThis.askMarcelToolCall = (tool) => `'/a$&b/x' tool ${tool}`;\nawait import('./tool.ts');");
    const odd = await Bun.build({ entrypoints: [path.join(root, 'odd.ts')], outdir: path.join(root, 'odd'), target: 'bun', plugins: [patchPlugin([NAMES], new Set())] });

    expect(odd.success).toBe(true);
    expect(await messageOf(path.join(root, 'odd', 'odd.js'), [])).toBe(`Run \`'/a$&b/x' tool ${AUTH} install-browser\`, then \`ask-marcel-office-read next-page\`.`);
  });
});
