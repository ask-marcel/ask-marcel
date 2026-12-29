import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, on two days in one folder: the first day closes with a plan, and on the second the owner wants none.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const HOUR = 3_600_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-no-plan-'));
const home = path.join(root, '.marcel');
const [collectFile, textFile, index] = [path.join(home, 'collect.json'), path.join(home, 'text.json'), path.join(home, 'store', 'Mailbox', '_meta', 'messages.jsonl')];
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');

afterAll(() => rmSync(root, { recursive: true, force: true }));

type Answer = { readonly code: number; readonly out: string };
const run = (...args: ReadonlyArray<string>): Answer => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', HOME: root, USERPROFILE: root };
  const { stdout, stderr, exitCode } = Bun.spawnSync([process.execPath, MAIN, ...args, '--workspace', root], { env, stdin: 'ignore' });
  return { code: exitCode, out: `${stdout.toString()}${stderr.toString()}` };
};
const ofRun = (command: string, ...args: ReadonlyArray<string>): Answer => run(command, '--collect', collectFile, ...args);

const day = (hoursAgo: number, mails: ReadonlyArray<string>): void => {
  const at = Date.now() - hoursAgo * HOUR;
  const [startedAt, endedAt] = [new Date(at).toISOString(), new Date(at + HOUR / 10).toISOString()];
  const same = { date: startedAt.slice(0, 10), utc: startedAt, direction: 'received', from: 'Sam Lee', flag: '', categories: [], importance: 'normal', position: '1/1' };
  const lines = mails.map((key) => ({ ...same, internet_message_id: key, message_id: key, subject: key, folder: 'Inbox', to_emails: [], note: `Mailbox/threads/${key}.md` }));
  mkdirSync(path.dirname(index), { recursive: true });
  writeFileSync(index, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  writeFileSync(collectFile, JSON.stringify({ ok: true, startedAt, endedAt, sources: [], agentPlugins: [] }));
};
// The two days can be in two weeks: the last file is the one of now.
const planText = (): string => {
  const name =
    readdirSync(root)
      .filter((one) => one.startsWith('ask-marcel-plan-'))
      .toSorted((one, other) => one.localeCompare(other))
      .at(-1) ?? '';
  return readFileSync(path.join(root, name), 'utf8');
};

describe('done with news and no plan, by the program', () => {
  it(
    'is refused on the second day, closes with the word of the owner, and the next plan gives it',
    () => {
      day(26, ['a']);
      writeFileSync(textFile, '{}');
      expect(ofRun('changes')).toMatchObject({ code: 0 });
      expect(ofRun('plan', '--text', textFile)).toMatchObject({ code: 0 });
      expect(ofRun('done')).toMatchObject({ code: 0 });

      day(2, ['a', 'b']);
      expect(ofRun('changes')).toMatchObject({ code: 0 });
      const refused = ofRun('done');
      expect(refused.code).toBe(1);
      expect(refused.out).toContain('made no plan');
      expect(ofRun('done', '--no-plan', 'I am on holiday')).toMatchObject({ code: 0 });

      day(1, ['a', 'b', 'c']);
      expect(ofRun('changes')).toMatchObject({ code: 0 });
      expect(ofRun('plan', '--text', textFile)).toMatchObject({ code: 0 });
      expect(planText()).toContain('closed with no plan, as you wanted: I am on holiday');
      expect(ofRun('done')).toMatchObject({ code: 0 });
    },
    TEST_LIMIT
  );
});
