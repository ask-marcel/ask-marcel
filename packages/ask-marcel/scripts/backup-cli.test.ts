import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, on a real disk with invented data.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-backup-cli-'));
const SECRET = 'Sunflower7!';
const ITEM = {
  id: 1,
  kind: 'action',
  state: 'open',
  title: 'Send the Northwind offer: é 漢字',
  due: null,
  who: 'Kim',
  keys: {},
  links: {},
  since: '',
  updated: '',
  closed: null,
  why: null,
};
const FILES: Readonly<Record<string, string>> = {
  '.marcel/items.json': JSON.stringify({ nextId: 2, items: [ITEM] }),
  '.marcel/memory/profile.md': 'Time zone: UTC\r\n',
  '.marcel/memory/Größe.md': 'Lee: 漢字\n',
  '.marcel/memory/wifi.md': `Password: ${SECRET}\n`,
  '.marcel/memory/archive/2026-11/decisions.md': '| a | b |\n',
  '.marcel/plugins/orders.md': '---\nkind: script\nrun: python tools/orders.py\n---\n',
  '.marcel/plugins-approved.json': '{"plugins":[]}',
  '.marcel/store/Mailbox/a.md': 'a mail',
  'tools/orders.py': 'print()',
  'ask-marcel-plan-2026-12-07.md': '## Your notes\ncall Lee\n',
};
const NAMES = ['ask-marcel-plan-2026-12-07.md', 'backup.json', 'items.json', 'memory/Größe.md', 'memory/archive/2026-11/decisions.md', 'memory/profile.md', 'plugins/orders.md'];

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// A work folder and a user folder with keys of a sign-in, all invented.
const workFolder = (name = 'work'): string => {
  const user = mkdtempSync(path.join(root, 'user-'));
  const work = path.join(user, name);
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    writeFileSync(path.join(work, file), text);
  }
  mkdirSync(path.join(user, '.ask-marcel'));
  writeFileSync(path.join(user, '.ask-marcel', 'token-cache.json'), 'the sign-in');
  return work;
};
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH' && !name.startsWith('OneDrive'));
const start = async (work: string, ...args: ReadonlyArray<string>): Promise<{ readonly code: number; readonly out: string }> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', HOME: path.dirname(work), USERPROFILE: path.dirname(work), ASKMARCEL_TOKEN_COMMAND: '/bin/false' };
  const child = Bun.spawn([process.execPath, MAIN, 'backup', ...args, '--workspace', work], { env, stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' });
  const out = await new Response(child.stdout).text();
  return { code: await child.exited, out };
};
const madeOf = (out: string): { readonly file: string; readonly [field: string]: unknown } => JSON.parse(out) as { readonly file: string };
// Python's zipfile reads the zip: a reader that is not this code. It checks the CRC of each file too.
const namesIn = (zip: string): ReadonlyArray<string> => {
  const script = 'import sys, zipfile, json\nz = zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps(z.namelist()))';
  const run = Bun.spawnSync(['python3', '-I', '-c', script, zip], { stdout: 'pipe', stderr: 'inherit' });
  return JSON.parse(run.stdout.toString()) as ReadonlyArray<string>;
};

describe('the command backup', () => {
  it(
    'makes one zip that another program reads, and changes nothing else',
    async () => {
      const work = workFolder();
      symlinkSync(path.join(path.dirname(work), '.ask-marcel'), path.join(work, '.marcel', 'memory', 'keys'), 'junction');

      const { code, out } = await start(work);
      const made = madeOf(out);

      expect({ code, ...made }).toMatchObject({
        code: 0,
        made: true,
        items: { all: 1, open: 1 },
        memoryFiles: 3,
        plugins: 1,
        pluginsOff: 0,
        plan: 'ask-marcel-plan-2026-12-07.md',
        leftOut: [
          { path: 'memory/keys', why: 'link' },
          { path: 'memory/wifi.md', why: 'key', line: 1 },
        ],
        programs: [{ plugin: 'orders', files: ['tools/orders.py'] }],
      });
      expect(out).not.toContain(SECRET);
      expect(path.basename(made.file)).toMatch(/^ask-marcel-backup-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
      expect(new Set(namesIn(made.file))).toEqual(new Set(NAMES));
      expect(readdirSync(path.join(work, 'backups'))).toEqual([path.basename(made.file)]);
      for (const [file, text] of Object.entries(FILES)) expect(readFileSync(path.join(work, file), 'utf8')).toBe(text);
    },
    TEST_LIMIT
  );

  it(
    'writes nothing into a cloud folder before the yes',
    async () => {
      const work = workFolder('OneDrive - Contoso');

      expect(await start(work)).toMatchObject({ code: 3, out: expect.stringContaining('"cloud": "OneDrive"') });
      expect(existsSync(path.join(work, 'backups'))).toBe(false);
      expect(await start(work, '--cloud-ok')).toMatchObject({ code: 0, out: expect.stringContaining('"cloud": "OneDrive"') });
    },
    TEST_LIMIT
  );

  it(
    'makes two files for two starts at the same time',
    async () => {
      const work = workFolder();
      const made = await Promise.all([start(work), start(work), start(work)]);

      expect(made.map(({ code }) => code)).toEqual([0, 0, 0]);
      expect(new Set(made.map(({ out }) => madeOf(out).file)).size).toBe(3);
      expect(readdirSync(path.join(work, 'backups'))).toHaveLength(3);
    },
    TEST_LIMIT
  );
});
