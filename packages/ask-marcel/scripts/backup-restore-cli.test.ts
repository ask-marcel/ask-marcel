import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, on a real disk with invented data: a backup, a loss, and the way back.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-restore-cli-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const bookOf = (title: string): string => {
  const item = { id: 1, kind: 'action', state: 'open', title, due: null, who: 'Kim', keys: {}, links: {}, since: '', updated: '', closed: null, why: null };
  return JSON.stringify({ nextId: 2, items: [item] });
};
const put = (work: string, file: string, text: string): void => {
  mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
  writeFileSync(path.join(work, file), text);
};
const textOf = (work: string, file: string): string => readFileSync(path.join(work, file), 'utf8');
const workFolder = (): string => {
  const work = path.join(mkdtempSync(path.join(root, 'user-')), 'work');
  put(work, '.marcel/items.json', bookOf('Send the Northwind offer: é 漢字'));
  put(work, '.marcel/memory/Größe.md', 'Lee: 漢字\r\n');
  put(work, '.marcel/plugins/rule.md', '---\nkind: rule\nsteps: plan\n---\n## Rules\n- Short.\n');
  put(work, 'ask-marcel-plan-2026-12-07.md', '## Your notes\ncall Lee\n');
  return work;
};
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH' && !name.startsWith('OneDrive'));
type Answer = { readonly code: number; readonly out: Readonly<Record<string, unknown>> };
const start = async (work: string, ...args: ReadonlyArray<string>): Promise<Answer> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', HOME: path.dirname(work), USERPROFILE: path.dirname(work), ASKMARCEL_TOKEN_COMMAND: '/bin/false' };
  const child = Bun.spawn([process.execPath, MAIN, ...args, '--workspace', work], { env, stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' });
  const out = await new Response(child.stdout).text();
  return { code: await child.exited, out: out.startsWith('{') ? (JSON.parse(out) as Answer['out']) : { text: out } };
};

describe('the command backup restore', () => {
  it(
    'shows first, then puts the files back and keeps the ones from before',
    async () => {
      const work = workFolder();
      const { out: made } = await start(work, 'backup');
      const zip = String(made['file']);
      put(work, '.marcel/items.json', bookOf('Another one'));
      put(work, '.marcel/memory/Größe.md', 'changed');
      put(work, '.marcel/memory/new.md', 'new');
      rmSync(path.join(work, '.marcel/plugins/rule.md'));

      expect(await start(work, 'backup', 'restore', zip)).toMatchObject({ code: 0, out: { applied: false, memoryOnlyHere: ['memory/new.md'], pluginsToApprove: ['rule'] } });
      expect(textOf(work, '.marcel/memory/Größe.md')).toBe('changed');

      const { code, out } = await start(work, 'backup', 'restore', zip, '--apply');
      const archive = String(out['archive']);

      expect({ code, out }).toMatchObject({ code: 0, out: { applied: true, pluginsToApprove: ['rule'] } });
      expect(textOf(work, '.marcel/items.json')).toBe(bookOf('Send the Northwind offer: é 漢字'));
      expect(textOf(work, '.marcel/memory/Größe.md')).toBe('Lee: 漢字\r\n');
      expect(existsSync(path.join(work, '.marcel/memory/new.md'))).toBe(false);
      expect(readFileSync(path.join(archive, 'old/memory/new.md'), 'utf8')).toBe('new');
      expect(existsSync(path.join(archive, 'new'))).toBe(false);
      expect(readFileSync(String(out['plan']), 'utf8')).toBe('## Your notes\ncall Lee\n');
      expect(readdirSync(path.join(work, 'backups')).filter((name) => name.endsWith('.zip'))).toHaveLength(2);
      expect(await start(work, 'plugins')).toMatchObject({ out: { waiting: [{ name: 'rule', why: 'new' }] } });
    },
    TEST_LIMIT
  );

  it(
    'that was killed in the middle goes back before the next command reads the items',
    async () => {
      const work = workFolder();
      const base = 'archive/restore-2026-12-08T07-15-00';
      put(work, `.marcel/${base}/old/items.json`, bookOf('The old one'));
      put(work, '.marcel/restore-pending.json', JSON.stringify({ base, swaps: [{ path: 'items.json', was: true, comes: true }] }));

      expect(await start(work, 'items')).toMatchObject({ code: 0, out: { items: [{ title: 'The old one' }] } });
      expect(existsSync(path.join(work, '.marcel/restore-pending.json'))).toBe(false);
    },
    TEST_LIMIT
  );

  it(
    'refuses a changed zip, and changes nothing',
    async () => {
      const work = workFolder();
      const { out: made } = await start(work, 'backup');
      const zip = readFileSync(String(made['file']));
      const bad = path.join(work, 'bad.zip');
      writeFileSync(bad, zip.with(200, (zip[200] ?? 0) ^ 1));

      expect(await start(work, 'backup', 'restore', bad, '--apply')).toMatchObject({ code: 1, out: { text: expect.stringContaining('Nothing is changed') } });
      expect(existsSync(path.join(work, '.marcel/archive'))).toBe(false);
    },
    TEST_LIMIT
  );
});
