import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, on a workspace with the old folder name: the wiring of src/main.ts moves it before a command reads it.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-move-cli-'));
const PLUGIN = (output: string): string => `---\nkind: script\nrun: tickets.exe export\noutput: ${output}\n---\n## Rules\n- One.\n`;
const RULE = '---\nkind: rule\nsteps: write\n---\n## Rules\n- Hand over.\n';

const yesFor = (name: string, text: string): unknown => ({
  name,
  at: '2026-12-22T08:00:00.000Z',
  files: [{ path: `.auto-chef/plugins/${name}.md`, hash: new Bun.CryptoHasher('sha256').update(text).digest('hex') }],
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const workspaceAt = (name: string): string => {
  const plugins = path.join(root, name, '.auto-chef', 'plugins');
  mkdirSync(plugins, { recursive: true });
  writeFileSync(path.join(plugins, 'tickets.md'), PLUGIN('.auto-chef/data/tickets'));
  writeFileSync(path.join(plugins, 'delegate.md'), RULE);
  return path.join(root, name);
};
const start = async (workspace: string, ...args: ReadonlyArray<string>): Promise<{ readonly code: number; readonly text: string }> => {
  const child = Bun.spawn([process.execPath, MAIN, ...args, '--workspace', workspace], { env: process.env, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
  const text = await new Response(child.stdout).text();
  return { code: await child.exited, text };
};

describe('the program on a workspace with the old folder name', () => {
  it(
    'two starts at the same time move it one time, and both give their answer',
    async () => {
      const workspace = workspaceAt('two-starts');

      const both = await Promise.all([start(workspace, 'plugins'), start(workspace, 'plugins')]);

      for (const { code, text } of both) {
        expect(code).toBe(0);
        // The order is the one of the disk.
        const { waiting } = JSON.parse(text) as { readonly waiting: ReadonlyArray<{ readonly name: string }> };
        expect(new Set(waiting.map(({ name }) => name))).toEqual(new Set(['delegate', 'tickets']));
      }
      expect(readdirSync(workspace).toSorted((a, b) => a.localeCompare(b))).toEqual(['.auto-chef', '.marcel']);
      expect(statSync(path.join(workspace, '.auto-chef')).isFile()).toBe(true);
      expect(readFileSync(path.join(workspace, '.marcel', 'plugins', 'tickets.md'), 'utf8')).toBe(PLUGIN('.marcel/data/tickets'));
      const [move = ''] = readdirSync(path.join(workspace, '.marcel', 'archive'));
      expect(move).toMatch(/^rename-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/);
      expect(readFileSync(path.join(workspace, '.marcel', 'archive', move, 'plugins', 'tickets.md'), 'utf8')).toBe(PLUGIN('.auto-chef/data/tickets'));
    },
    TEST_LIMIT
  );

  it(
    'a plugin that did not change keeps its yes, and one that named the old folder waits for a new yes',
    async () => {
      const workspace = workspaceAt('yes');
      const plugins = [yesFor('delegate', RULE), yesFor('tickets', PLUGIN('.auto-chef/data/tickets'))];
      writeFileSync(path.join(workspace, '.auto-chef', 'plugins-approved.json'), JSON.stringify({ version: 1, plugins }));

      const { text } = await start(workspace, 'plugins');

      expect(JSON.parse(text)).toMatchObject({ plugins: [{ name: 'delegate' }], waiting: [{ name: 'tickets', why: 'changed', files: ['.marcel/plugins/tickets.md'] }] });
    },
    TEST_LIMIT
  );

  it(
    'check tells the news of the move until its file is deleted, also when another command moved; version and paths look at no workspace',
    async () => {
      const workspace = workspaceAt('moved');
      writeFileSync(path.join(workspace, '.auto-chef', 'plugins', 'copy.md'), PLUGIN('D:/backup/.auto-chef/x'));

      await start(workspace, 'plugins');
      const first = await start(workspace, 'check');
      const { moved } = JSON.parse(first.text) as { readonly moved: { readonly page: string; readonly look: ReadonlyArray<string> } };

      expect(moved.look).toEqual(['plugins/copy.md']);
      expect(readFileSync(moved.page, 'utf8')).toContain('- plugins/copy.md');
      rmSync(path.join(workspace, '.marcel', 'moved.json'));
      const second = await start(workspace, 'check');
      expect(JSON.parse(second.text)).not.toHaveProperty('moved');

      const other = workspaceAt('no-command');
      const child = Bun.spawn([process.execPath, MAIN, 'paths'], { cwd: other, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
      await child.exited;
      expect(readdirSync(other)).toEqual(['.auto-chef']);
    },
    TEST_LIMIT
  );

  it(
    'with both folders there, check names the old one and is not ready, and no other command answers from a half of the data',
    async () => {
      const workspace = workspaceAt('both');
      mkdirSync(path.join(workspace, '.marcel'));

      const checked = await start(workspace, 'check');
      const others = await Promise.all([start(workspace, 'plugins'), start(workspace, 'items'), start(workspace, 'tidy')]);

      expect(checked.code).not.toBe(0);
      expect(JSON.parse(checked.text)).toMatchObject({ ready: false, oldWorkspace: `${workspace}/.auto-chef` });
      for (const { code, text } of others) {
        expect(code).toBe(1);
        expect(text).toContain(`${workspace}/.auto-chef is there beside .marcel`);
      }
      expect(readdirSync(path.join(workspace, '.marcel'))).toEqual([]);
    },
    TEST_LIMIT
  );
});
