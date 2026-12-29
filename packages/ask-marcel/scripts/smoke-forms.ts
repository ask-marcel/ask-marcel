#!/usr/bin/env bun
/*
 * The change between the two forms of Ask Marcel in one skills folder: from the zip with the program to the zip for Bun, and
 * back, the way references/update.md of the skill tells an agent. After each change, the background job must start the new form,
 * the sign-in helper that auth wrote down must work, and nothing of the other form may be left.
 *
 * The scheduler is a small script that keeps no job (systemctl on Linux), so no real job comes on this computer. For Linux.
 *
 * Usage: bun --no-install scripts/smoke-forms.ts dist/ask-marcel-bun.zip dist/ask-marcel-linux-x64.zip
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [bunZip, programZip] = process.argv.slice(2).map((file) => path.resolve(file));
if (bunZip === undefined || programZip === undefined) throw new Error('usage: smoke-forms.ts <zip for Bun> <zip with the program>');
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel forms '));
const [home, work, skills, tools] = ['home', 'work', 'skills', 'tools'].map((name) => path.join(root, name)) as [string, string, string, string];
for (const folder of [home, work, skills, tools]) mkdirSync(folder);
symlinkSync(process.execPath, path.join(tools, 'bun'));
// It answers that each timer is there and that each change worked.
writeFileSync(path.join(tools, 'systemctl'), '#!/bin/sh\nexit 0\n');
chmodSync(path.join(tools, 'systemctl'), 0o755);
const env = { PATH: `${tools}:/usr/bin:/bin`, HOME: home, ASKMARCEL_UPDATE_CHECK: 'off' };
// The job and the update get no sign-in at all.
const noSignIn = { ASKMARCEL_TOKEN_COMMAND: '/bin/false' };

const results: boolean[] = [];
const report = (name: string, isGood: boolean, output: string): void => {
  results.push(isGood);
  console.log(`== ${name}: ${isGood ? 'ok' : 'FAILED'}`);
  if (!isGood) console.log(output);
};
const run = (command: ReadonlyArray<string>, more: Readonly<Record<string, string>> = {}): string => {
  const done = Bun.spawnSync([...command], { cwd: work, env: { ...env, ...more }, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  return `${done.stdout.toString()}${done.stderr.toString()}`.trim();
};
const jsonIn = (file: string): Readonly<Record<string, unknown>> => JSON.parse(readFileSync(file, 'utf8')) as Readonly<Record<string, unknown>>;

const skill = path.join(skills, 'ask-marcel');
const program = path.join(skill, 'bin', 'ask-marcel');
const [state, service] = [path.join(home, '.local/share/ask-marcel/background-job.json'), path.join(home, '.config/systemd/user/ask-marcel-background.service')];
const helper = path.join(home, '.ask-marcel', 'token-helper.json');

// The steps of section 5 of update.md.
const change = (zip: string): string => {
  const next = mkdtempSync(path.join(root, 'new-'));
  const held = existsSync(skill) ? run([program, 'background-job', '--hold']) : '';
  run(['unzip', '-q', zip, '-d', next]);
  if (existsSync(skill)) renameSync(skill, path.join(next, 'old'));
  renameSync(path.join(next, 'ask-marcel'), skill);
  rmSync(next, { recursive: true });
  return held;
};
const isBunNow = (): boolean => jsonIn(path.join(skill, 'VERSION.json'))['platform'] === 'bun';

const look = (name: string): void => {
  // Another program can start the helper of the last form before Ask Marcel ran again.
  const old = existsSync(helper) ? jsonIn(helper) : undefined;
  const paths = run([program, 'paths']);
  const first = JSON.stringify([isBunNow() ? path.join(tools, 'bun') : program]).slice(1, -1);
  report(`${name}: paths starts the tools of this form`, paths.includes(`"command": [\n        ${first}`), paths);
  const command = jsonIn(state)['command'] as ReadonlyArray<string>;
  const isRight = JSON.stringify(command).startsWith(`[${first}`) && command.at(-1) === 'background-job' && jsonIn(state)['isHeld'] === false;
  report(`${name}: the job starts this form`, isRight && readFileSync(service, 'utf8').includes(`ExecStart=${first}`), JSON.stringify(jsonIn(state)));
  const job = run(command, noSignIn);
  report(`${name}: the words of the job work`, job.includes('"folders": 1'), job);
  const read = run([program, 'tool', 'ask-marcel-office-read', 'get-current-user', '--output', 'json']);
  report(`${name}: a tool runs, and starts the token helper`, read.includes('not_authenticated'), read);
  const { execPath, entry } = jsonIn(helper) as { readonly execPath: string; readonly entry?: string };
  const token = run([execPath, entry === undefined ? 'token' : entry, '--tier', 'basic']);
  report(`${name}: the written token helper works for another program`, token.includes('not_authenticated'), `${JSON.stringify({ old, execPath, entry })} ${token}`);
};

change(programZip);
// Three days from now: no update is due in this test.
const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][(new Date().getUTCDay() + 3) % 7] ?? '';
const on = run([program, 'background', 'on', '--workspace', work, '--days', day, '--from', '07:00', '--to', '17:00'], noSignIn);
report('the background update is on', existsSync(state), on);
look('with the program');
for (const [zip, name] of [
  [bunZip, 'from the program to Bun'],
  [programZip, 'from Bun to the program'],
] as const) {
  report(`${name}: the old form gives its job away first`, change(zip).includes('"held"'), '');
  report(`${name}: nothing of the other form is left`, existsSync(path.join(skill, 'bin', 'ask-marcel.js')) === isBunNow(), '');
  look(name);
}
rmSync(root, { recursive: true, force: true });
const passed = results.every(Boolean);
console.log(`smoke of the two forms: ${passed ? 'ok' : 'FAILED'}`);
process.exit(passed ? 0 : 1);
