import { afterAll, expect, it } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself: a collect that another program stops leaves the check of the sign-in and the sync tool to come to their own end.
// The two are stand-ins, on a PATH of one folder, in an empty home: nothing signs in.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-collect-tools-'));
const [store, tools, calls] = [path.join(root, '.marcel', 'store'), path.join(root, 'tools'), path.join(root, 'calls.txt')];
const OTHERS = Object.entries(process.env).filter(([name]) => name !== 'HOME');
const ENV = { ...Object.fromEntries(OTHERS), PATH: tools, HOME: root, ASKMARCEL_TOKEN_COMMAND: '/bin/false' };
const [AUTH, SYNC] = ['ask-marcel-office-auth', 'ask-marcel-office-sync'];

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// A stand-in says that it starts, works, prints as the true one does (nobody reads it any more), and says that it ends.
const standIn = (tool: string, workMs: number): void => {
  const script = path.join(root, `${tool}.ts`);
  const text = `import { appendFileSync } from 'node:fs';
const say = (word: string) => appendFileSync(${JSON.stringify(calls)}, \`${tool} \${word}\\n\`);
say('starts');
await Bun.sleep(${workMs});
process.stderr.write('a line\\n'.repeat(500));
process.stdout.write('{"ok":true}\\n'.repeat(500));
await Bun.sleep(50);
say('ends');`;
  writeFileSync(script, text);
  writeFileSync(path.join(tools, tool), `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`);
  chmodSync(path.join(tools, tool), 0o755);
};
const said = (): ReadonlyArray<string> => (existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n') : []);
const until = async (line: string): Promise<void> => {
  while (!said().includes(line)) await Bun.sleep(20);
};

// What the tools say when the collect is stopped while this tool works.
const stoppedIn = async (tool: string): Promise<ReadonlyArray<string>> => {
  rmSync(calls, { force: true });
  for (const one of [AUTH, SYNC]) standIn(one, one === tool ? 1500 : 0);
  const collect = Bun.spawn([process.execPath, MAIN, 'collect', '--workspace', root], { env: ENV, stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
  await until(`${tool} starts`);
  collect.kill('SIGTERM');
  await collect.exited;
  expect([collect.signalCode, said().at(-1)]).toEqual(['SIGTERM', `${tool} starts`]);
  await until(`${tool} ends`);
  await Bun.sleep(500);
  return said();
};

it.skipIf(process.platform === 'win32')(
  'a collect that is stopped cuts no sign-in and no sync, ends at once, and starts nothing new',
  async () => {
    for (const folder of [tools, path.join(store, 'Mailbox', '_meta')]) mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(store, 'Mailbox', '_meta', 'messages.jsonl'), '');

    expect(await stoppedIn(AUTH)).toEqual([`${AUTH} starts`, `${AUTH} ends`]);
    expect(await stoppedIn(SYNC)).toEqual([`${AUTH} starts`, `${AUTH} ends`, `${SYNC} starts`, `${SYNC} ends`]);
  },
  TEST_LIMIT
);
