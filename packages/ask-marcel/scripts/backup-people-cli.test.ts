import { afterAll, describe, expect, it } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Named } from '../src/test-helpers/mail-lines.ts';
import { mail, OWNER } from '../src/test-helpers/mail-lines.ts';

// The program itself, with 150 invented people: a backup, a restore, and the next run of `people`. The program of the look-ups
// is a small stand-in on the PATH, so nothing leaves this computer. On Windows a script is no program, so there it is left out.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 120_000;
const DAY_MS = 86_400_000;
const FULL = 150;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-backup-people-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const dayAgo = (days: number): string => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);
const person = (nr: number): Named => [`Sample ${nr}`, `sample${nr}@northwind.example`];
const KIM: Named = ['Kim Sample', 'kim@contoso.example'];
const LEE: Named = ['Lee Example', 'lee@fabrikam.example'];
const NEW: Named = ['Robin Example', 'robin@fabrikam.example'];
const put = (work: string, file: string, text: string): void => {
  mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
  writeFileSync(path.join(work, file), text);
};
const textOf = (work: string, file: string): string => readFileSync(path.join(work, file), 'utf8');
// Kim and Lee have the most mails, and the last persons the fewest.
const mailsTo = (work: string, ...people: ReadonlyArray<Named>): void => {
  const lines = people.flatMap((one, at) => Array.from({ length: at < 3 ? 4 : 2 }, () => mail({ day: dayAgo(at < 3 ? 1 : 30), from: OWNER, to: [one] })));
  put(work, '.marcel/store/Mailbox/_meta/messages.jsonl', `${lines.join('\n')}\n`);
};

const bin = path.join(root, 'bin');
const titleIs = (title: string): void => {
  const known = { ok: true, data: { id: 'k', displayName: 'Kim Sample', mail: 'kim@contoso.example', jobTitle: title } };
  const file = path.join(bin, 'ask-marcel-office-read');
  mkdirSync(bin, { recursive: true });
  writeFileSync(file, `#!/bin/sh\ncase "$*" in\n*kim@contoso.example*) echo '${JSON.stringify(known)}';;\n*) echo '{"ok":true,"data":{"value":[]}}';;\nesac\n`);
  chmodSync(file, 0o755);
};

const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH' && !name.startsWith('OneDrive'));
const start = async (work: string, ...args: ReadonlyArray<string>): Promise<Readonly<Record<string, unknown>>> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: `${bin}:/usr/bin:/bin`, HOME: path.join(root, 'home'), ASKMARCEL_TOKEN_COMMAND: '/bin/false' };
  const child = Bun.spawn([process.execPath, MAIN, ...args, '--workspace', work], { env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const [out, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if ((await child.exited) !== 0) throw new Error(`${out}${errors}`);
  return JSON.parse(out) as Readonly<Record<string, unknown>>;
};
const LIST = '.marcel/memory/people.md';
const lineOf = (work: string, address: string): string =>
  textOf(work, LIST)
    .split('\n')
    .find((line) => line.includes(address)) ?? '';

// A full list with the title of Kim, from which the owner took out Lee; then a backup of it.
const backedUp = async (work: string): Promise<string> => {
  const people = [KIM, LEE, ...Array.from({ length: FULL - 1 }, (_one, at) => person(at))];
  titleIs('Buyer');
  mailsTo(work, ...people);
  await start(work, 'people');
  const list = textOf(work, LIST).split('\n');
  put(work, LIST, list.filter((line) => !line.includes(LEE[1])).join('\n'));
  await start(work, 'people');
  mailsTo(work, NEW, KIM, LEE, ...people.slice(2));
  const { file, leftOut } = await start(work, 'backup');
  expect(leftOut).toEqual([]);
  return String(file);
};

describe.skipIf(process.platform === 'win32')('a full list of people, put back from a backup', () => {
  it(
    'goes on as before: a new job title and a new person come in, and a person that the owner took out stays out',
    async () => {
      const work = path.join(root, 'old computer');
      const zip = await backedUp(work);
      const list = textOf(work, LIST);
      expect(lineOf(work, KIM[1])).toContain('Buyer');
      expect(lineOf(work, LEE[1])).toBe('');
      expect(lineOf(work, NEW[1])).toBe('');

      // An empty folder on a new computer. Its first run copies the mails again.
      const other = path.join(root, 'new computer');
      mkdirSync(other);
      expect(await start(other, 'backup', 'restore', zip, '--apply')).toMatchObject({ applied: true, archive: null, rowsOfOwner: [] });
      expect(textOf(other, LIST)).toBe(list);
      put(other, '.marcel/store/Mailbox/_meta/messages.jsonl', textOf(work, '.marcel/store/Mailbox/_meta/messages.jsonl'));
      titleIs('Director');

      expect(await start(other, 'people')).toMatchObject({ people: FULL, added: 1, left: 1 });
      expect(lineOf(other, KIM[1])).toContain('Director');
      expect(lineOf(other, NEW[1])).toContain('Robin Example');
      expect(lineOf(other, LEE[1])).toBe('');
    },
    TEST_LIMIT
  );

  it(
    'in the same folder, takes the place of the newer list, whose record goes to the archive with it',
    async () => {
      const work = path.join(root, 'same computer');
      const zip = await backedUp(work);
      const [list, record] = [textOf(work, LIST), textOf(work, '.marcel/people-state.json')];
      await start(work, 'people');
      const newer = textOf(work, '.marcel/people-state.json');
      expect(newer).toContain(NEW[1]);

      const { archive, rowsOfOwner } = await start(work, 'backup', 'restore', zip, '--apply');
      expect(rowsOfOwner).toEqual([]);
      expect([textOf(work, LIST), textOf(work, '.marcel/people-state.json')]).toEqual([list, record]);
      expect(textOf(String(archive), 'old/people-state.json')).toBe(newer);
      expect(existsSync(path.join(work, '.marcel/restore-pending.json'))).toBe(false);

      expect(await start(work, 'people')).toMatchObject({ people: FULL, added: 1, left: 1 });
      expect(lineOf(work, LEE[1])).toBe('');
      expect(lineOf(work, NEW[1])).toContain('Robin Example');
    },
    TEST_LIMIT
  );
});
