import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseWordOps } from '../src/domain/word-ops.ts';

// The program itself: `words` reads real notes of a store and writes the glossary.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-words-cli-'));
const NOTES = path.join(root, '.marcel', 'store', 'Mailbox', 'Reviews');
const INPUT = path.join(root, 'words.json');

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const words = async (...flags: ReadonlyArray<string>): Promise<{ readonly code: number; readonly out: string }> => {
  const child = Bun.spawn([process.execPath, MAIN, 'words', '--workspace', root, ...flags], { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
  const out = await new Response(child.stdout).text();
  return { code: await child.exited, out };
};

const PAGE = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'glossary.md');

describe('the command words', () => {
  it(
    'finds a word in the notes, writes its meaning, and refuses a file that is not in order',
    async () => {
      mkdirSync(NOTES, { recursive: true });
      for (const name of ['a', 'b', 'c']) writeFileSync(path.join(NOTES, `${name}.md`), 'The Technical File Review (TFR) is late.\n');
      const first = await words();
      const { found } = JSON.parse(first.out) as { readonly found: ReadonlyArray<{ readonly note: string }> };
      expect(found).toMatchObject([{ word: 'TFR', notes: 3, meaning: 'Technical File Review' }]);

      writeFileSync(INPUT, JSON.stringify({ operations: [{ op: 'meaning', word: 'TFR', meaning: 'Technical File Review', note: found[0]?.note }] }));
      const written = await words('--input', INPUT);
      expect(JSON.parse(written.out)).toMatchObject({ words: 1, done: 1, refused: [] });
      expect(readFileSync(path.join(root, '.marcel', 'memory', 'glossary.md'), 'utf8')).toContain('| 1 | TFR | Technical File Review | Mailbox, seen ');

      writeFileSync(INPUT, '{}');
      expect(await words('--input', INPUT)).toMatchObject({ code: 1 });
    },
    TEST_LIMIT
  );

  it('takes the operations that the page of the skill shows', () => {
    const [, example = ''] = /```json\n([\s\S]*?)\n```/.exec(readFileSync(PAGE, 'utf8')) ?? [];

    expect(parseWordOps(example)).toMatchObject({ ok: true, value: [{ op: 'meaning' }, { op: 'confirm' }, { op: 'ignore' }, { op: 'asked' }] });
  });
});
