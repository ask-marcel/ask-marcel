import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { oneExeEntryText } from './one-exe.ts';

// The entry of the program with one small tool that prints the zone that it got.
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-tool-zone-'));
const [work, plain] = [path.join(root, 'work'), path.join(root, 'plain')];
const TOOL = 'ask-marcel-office-read';

const zoneIn = async (cwd: string, given?: string): Promise<string> => {
  const run = Bun.spawn([process.execPath, path.join(root, 'out', 'entry.js'), 'tool', TOOL], { cwd, stdout: 'pipe', env: { ...process.env, ASKMARCEL_TZ: given } });
  const shown = await new Response(run.stdout).text();
  return shown.trim();
};

beforeAll(async () => {
  mkdirSync(path.join(work, '.marcel', 'memory'), { recursive: true });
  mkdirSync(plain);
  writeFileSync(path.join(work, '.marcel', 'memory', 'profile.md'), '- Time zone: Asia/Singapore (Microsoft 365, 2026-12-28)\n');
  const [empty, tool] = [path.join(root, 'empty.ts'), path.join(root, 'tool.ts')];
  writeFileSync(empty, 'export const answerConversion = null;');
  writeFileSync(tool, "console.log(process.env['ASKMARCEL_TZ'] ?? 'none');");
  writeFileSync(path.join(root, 'entry.ts'), oneExeEntryText(empty, empty, [{ tool: TOOL, entry: tool, patches: [] }]));
  const built = await Bun.build({ entrypoints: [path.join(root, 'entry.ts')], outdir: path.join(root, 'out'), target: 'bun' });
  expect(built.success).toBe(true);
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('a tool that the program of the package starts', () => {
  it('gets the zone of the profile in the work folder, a zone that was given wins, and in another folder it gets none', async () => {
    expect(await zoneIn(work)).toBe('Asia/Singapore');
    expect(await zoneIn(work, 'Europe/Paris')).toBe('Europe/Paris');
    expect(await zoneIn(plain)).toBe('none');
  });
});
