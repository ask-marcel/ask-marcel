import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runStamp } from '../src/domain/run-stamp.ts';

// The program itself: src/main.ts gives each command its lock. Without the lock, a command works, and two at the same moment
// lose or double something. A killed start left its lock here: a command that takes the lock clears it away at its end, and a
// command that was given no lock leaves it.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-locks-cli-'));
const LEFT = JSON.stringify({ pid: 2_147_483_000, at: '2026-12-01T08:00:00.000Z' });
// The program refuses a batch older than 30 days with another answer, so the name is a time of now.
const BATCH = runStamp(new Date());
const RUN = 'runs/2026-12-17T08-00-00Z';
const DAY = '2026-12-17T08:00:00.000Z';

const MOVE = {
  thread: 'Mailbox/a.md',
  subject: 'Subject',
  from: 'Inbox',
  to: 'Deleted Items',
  rule: null,
  summary: 'They must answer.',
  last: DAY,
  messages: [{ id: 'AAMk-a', key: '<a@mail>' }],
};
const TASK = { kind: 'task', state: 'open', title: 'Call Robin', due: '2026-12-23', who: null, keys: { task: 't1' }, links: {}, since: DAY, updated: DAY, closed: null, why: null };
const MOVED = { source_kind: 'todo', key: 't1', kind: 'moved', what: [], path: 'To Do/Tasks/2026-12-24/Call.md', previous_path: 'To Do/Tasks/2026-12-23/Call.md' };
const FILES: Readonly<Record<string, unknown>> = {
  [`${RUN}/collect.json`]: { ok: true, startedAt: DAY, endedAt: DAY, storeBusy: false },
  [`${RUN}/moves.json`]: { version: 1, at: DAY, moves: [MOVE] },
  [`${RUN}/input.json`]: { operations: [{ op: 'add', kind: 'task', title: 'One' }] },
  'items.json': { nextId: 2, items: [{ id: 1, ...TASK }] },
  'state.json': { cursor: '2026-12-16T08:00:00.000Z', snapshot: 'state/messages-2026-12-16T08-00-00Z.jsonl' },
  'store/_runs/2026-12-17T07-00-00.000Z/changes.jsonl': MOVED,
};

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const homeWith = (lock: string): string => {
  const home = path.join(mkdtempSync(path.join(root, 'work-')), '.marcel');
  const texts = Object.entries(FILES).map(([name, value]): readonly [string, string] => [name, JSON.stringify(value)]);
  const empty = ['state/messages-2026-12-16T08-00-00Z.jsonl', 'store/Mailbox/_meta/messages.jsonl'].map((name) => [name, ''] as const);
  for (const [name, text] of [...texts, ...empty, [lock, LEFT] as const]) {
    mkdirSync(path.dirname(path.join(home, name)), { recursive: true });
    writeFileSync(path.join(home, name), text);
  }
  return home;
};
// With no PATH, the command finds no other program: no tool of Microsoft 365 starts. Windows can call it `Path`.
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');
const ENV = { ...Object.fromEntries(OTHERS), PATH: '' };
const start = async (home: string, args: ReadonlyArray<string>): Promise<string> => {
  const command = [process.execPath, MAIN, ...args.map((arg) => arg.replace('<run>', () => path.join(home, RUN))), '--workspace', path.dirname(home)];
  const child = Bun.spawn(command, { env: ENV, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const [out, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  await child.exited;
  return out + errors;
};

describe('the program gives each command its lock', () => {
  it.each([
    ['items --input', 'items.lock', ['items', '--input', '<run>/input.json'], '"created"'],
    ['changes, when it corrects a due day', 'items.lock', ['changes', '--collect', '<run>/collect.json'], '2026-12-24'],
    ['write plan', 'write-plan.lock', ['write', 'plan', '--collect', '<run>/collect.json'], 'a batch never moves mail to Deleted Items'],
    ['write apply', 'writes.lock', ['write', 'apply', '--batch', BATCH], `no batch ${BATCH}`],
    ['write undo --apply', 'writes.lock', ['write', 'undo', '--batch', BATCH, '--apply', '--all'], `no batch ${BATCH}`],
  ])(
    '%s',
    async (_name, lock, args, answer) => {
      const home = homeWith(lock);

      const text = await start(home, args);

      // What shows that the command did its work, in its answer or in the item file.
      expect(text + readFileSync(path.join(home, 'items.json'), 'utf8')).toContain(answer);
      expect(existsSync(path.join(home, lock))).toBe(false);
    },
    TEST_LIMIT
  );
});
