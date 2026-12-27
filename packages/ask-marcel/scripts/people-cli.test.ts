import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parsePeopleOps } from '../src/domain/people-ops.ts';
import { mail, OWNER } from '../src/test-helpers/mail-lines.ts';

// The program itself: `people` reads the mail index of the store and writes the list. PATH is empty, so the program of the look-ups is not there.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-people-cli-'));
const INDEX = path.join(root, '.marcel', 'store', 'Mailbox', '_meta', 'messages.jsonl');
const LIST = path.join(root, '.marcel', 'memory', 'people.md');
const LOCK = path.join(root, '.marcel', 'people.lock');
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const people = async (): Promise<{ readonly code: number; readonly out: string; readonly errors: string }> => {
  const child = Bun.spawn([process.execPath, MAIN, 'people', '--workspace', root], {
    env: { ...Object.fromEntries(OTHERS), PATH: '' },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { code: await child.exited, out, errors };
};

const text = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', ...parts), 'utf8');

describe('the command people', () => {
  it(
    'writes the list, keeps a change of the owner, and refuses a table that it does not know',
    async () => {
      mkdirSync(path.dirname(INDEX), { recursive: true });
      writeFileSync(INDEX, `${mail({ day: new Date().toISOString().slice(0, 10), from: OWNER, to: [['Kim Sample', 'kim@contoso.example']] })}\n`);
      writeFileSync(LOCK, JSON.stringify({ pid: 2_147_483_000, at: '2026-12-01T08:00:00.000Z' }));

      const first = await people();
      expect(JSON.parse(first.out)).toMatchObject({ people: 1, added: 1, left: 0, counted: true, lookedUp: 1 });
      expect(first.out + first.errors).not.toContain('Kim');
      expect(existsSync(LOCK)).toBe(false);

      const changed = readFileSync(LIST, 'utf8').replace('Kim Sample', 'Kim B. Sample');
      writeFileSync(LIST, changed);
      expect(await people()).toMatchObject({ code: 0 });
      expect(readFileSync(LIST, 'utf8')).toBe(changed.replace('| yes |', '| you |'));

      const broken = changed.replace('| Name |', '| Person |');
      writeFileSync(LIST, broken);
      const refused = await people();
      expect(refused.code).toBe(1);
      expect(refused.out + refused.errors).toContain('no table has all of these columns');
      expect(readFileSync(LIST, 'utf8')).toBe(broken);
    },
    TEST_LIMIT
  );

  it('is in the run, after the change gate, and the run never writes in the list itself', () => {
    const [, gate = ''] = text('INSTRUCTIONS.md').split('### 3. Change gate', 2);

    expect(gate.split('### 4.', 1)[0]).toContain('6. Run `people`.');
    expect(text('INSTRUCTIONS.md')).toContain('Exit 1: write its message in "Need to know", and go on.');
    expect(text('references', 'memory.md')).toContain('The command `people` keeps it, and the skill never writes in it. Never read it in full');
  });
});

describe('the pages of the skill use the list', () => {
  it.each([['triage'], ['researcher'], ['drafter']])('the brief %s greps it, and a guess is no fact', (brief) => {
    const page = text('agents', `${brief}.md`);

    expect(page).toContain('`memory/people.md`');
    expect(page).toContain('"(guess)"');
  });

  it('a question about a person looks there first', () => {
    expect(text('references', 'question-routes.md').split('## 5. People\n\n', 2)[1]).toStartWith('- First search the name in `memory/people.md`');
  });
});

describe('the page of the operations on persons', () => {
  const page = text('references', 'people.md');

  it('gives an example that the program takes', () => {
    const [, example = ''] = page.split('```json\n', 2);

    expect(parsePeopleOps(example.split('```', 1)[0] ?? '')).toMatchObject({ ok: true });
  });

  it('always asks the owner about a new address of a known person', () => {
    expect(page).toContain('from an address that the list does not have: always ask the owner first');
    expect(text('agents', 'triage.md')).toContain('never treat it as that person');
  });

  it('is named where the run needs it', () => {
    expect(text('INSTRUCTIONS.md')).toContain('Give the facts about persons to `people --input`.');
    expect(text('references', 'memory.md')).toContain('`people --input` (`people.md`)');
  });
});
