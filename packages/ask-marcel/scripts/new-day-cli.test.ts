import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, on a Friday and a Monday with no mail between them: the second day makes its own plan, one time.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const DAY = 86_400_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-new-day-'));
const home = path.join(root, '.marcel');
const [collectFile, inputFile, index] = [path.join(home, 'collect.json'), path.join(home, 'input.json'), path.join(home, 'store', 'Mailbox', '_meta', 'messages.jsonl')];
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');

afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (...args: ReadonlyArray<string>): Readonly<Record<string, unknown>> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', HOME: root, USERPROFILE: root };
  const { stdout, stderr, exitCode } = Bun.spawnSync([process.execPath, MAIN, ...args, '--workspace', root], { env, stdin: 'ignore' });
  return exitCode === 0 ? JSON.parse(stdout.toString()) : { refused: `${stdout.toString()}${stderr.toString()}` };
};
const ofRun = (command: string, ...args: ReadonlyArray<string>): Readonly<Record<string, unknown>> => run(command, '--collect', collectFile, ...args);
const collectAt = (time: number): void => {
  writeFileSync(collectFile, JSON.stringify({ ok: true, startedAt: new Date(time - 60_000).toISOString(), endedAt: new Date(time).toISOString(), sources: [], agentPlugins: [] }));
};

it(
  'nothing new on a new day: the work that is due is named, the close waits for the plan, and the next run is short',
  () => {
    const now = Date.now();
    // A zone where it is about noon now: no midnight can come between two runs of this test.
    const shift = 12 - new Date(now).getUTCHours();
    const zone = `Etc/GMT${shift > 0 ? '-' : '+'}${String(Math.abs(shift))}`;
    mkdirSync(path.dirname(index), { recursive: true });
    mkdirSync(path.join(home, 'memory'), { recursive: true });
    writeFileSync(index, '');
    writeFileSync(path.join(home, 'memory', 'profile.md'), `- Time zone: ${zone}\n`);
    const due = new Date(now + shift * 3_600_000).toISOString().slice(0, 10);
    writeFileSync(inputFile, JSON.stringify({ operations: [{ op: 'add', kind: 'action', title: 'Send the offer', due }] }));
    run('items', '--input', inputFile);
    expect(run('items')).toMatchObject({ noDeadlineYet: [1] });

    const write = (summary: string): void => writeFileSync(inputFile, JSON.stringify({ summary }));
    write('The offer is due today.');
    collectAt(now - 3 * DAY);
    expect(ofRun('changes')).toMatchObject({ baseline: true });
    expect(ofRun('plan', '--text', inputFile)).not.toHaveProperty('refused');
    const [first = ''] = readdirSync(path.join(home, 'runs'));
    writeFileSync(path.join(home, 'runs', first, 'plan-text.json'), readFileSync(inputFile));
    expect(ofRun('done')).toMatchObject({ moved: true });

    collectAt(now - 1_800_000);
    const second = ofRun('changes');
    expect(second).toMatchObject({ nothingNew: false, news: 0, owner: 0, dueItems: [1] });
    expect(readFileSync(String(second['digestFile']), 'utf8')).toContain(`- #1 Send the offer (due ${due})`);
    expect(ofRun('done')['refused']).toContain('made no plan');
    expect(ofRun('plan', '--text', inputFile)['refused']).toContain('summary: ');
    // One time only: a sentence can be true again, and the plan must come.
    expect(ofRun('plan', '--text', inputFile)).toMatchObject({ oldWords: ['summary: "The offer is due today"'] });
    write('One item is due, nothing else is open.');
    expect(ofRun('plan', '--text', inputFile)).not.toHaveProperty('oldWords');
    expect(ofRun('done')).toMatchObject({ moved: true });
    const plans = readdirSync(root).filter((name) => name.startsWith('ask-marcel-plan-'));
    expect(plans.map((name) => readFileSync(path.join(root, name), 'utf8')).join('\n')).toContain('Send the offer');

    // `tidy` deletes the run of the earlier day. An answer of the owner after the close still gives a new plan, with the check or without it.
    writeFileSync(inputFile, JSON.stringify({ summary: 'The offer is due today.' }));
    expect(ofRun('plan', '--text', inputFile)).toHaveProperty('oldWords');
    expect(run('tidy')['deleted']).toContain(`runs/${first}`);
    expect(ofRun('plan', '--text', inputFile)).not.toHaveProperty('oldWords');
    expect(ofRun('done')).not.toHaveProperty('refused');

    collectAt(now);
    const third = ofRun('changes');
    expect(third).toMatchObject({ nothingNew: true });
    expect(third).not.toHaveProperty('dueItems');
    expect(ofRun('done')).toMatchObject({ moved: true });
  },
  TEST_LIMIT
);
