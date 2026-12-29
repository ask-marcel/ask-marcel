import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseOptions } from '../src/composition/options.ts';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (file: string): string => readFileSync(path.join(SKILL, file), 'utf8');
const partOf = (text: string, from: string, to: string): string => text.split(from, 2)[1]?.split(to, 1)[0] ?? '';

const [words, run, entry] = [textOf('references/background.md'), textOf('INSTRUCTIONS.md'), textOf('SKILL.md')];
const [when, question, orders, morning] = [partOf(words, '## 1.', '## 2.'), partOf(words, '## 2.', '## 3.'), partOf(words, '## 3.', '## 4.'), partOf(words, '## 4.', '## 5.')];
const ending = partOf(words, '## 5.', '## 6.');
const project = ['background-update.md', 'remove.md'].map((file) => readFileSync(path.join(SKILL, '..', '..', 'docs', file), 'utf8')).join('\n');

describe('the words on the background update', () => {
  it('a run with the owner asks one time, after the offers of the first run, and a scheduled run never does', () => {
    const close = partOf(run, '### 11. Close', '## Two phases');
    expect(close.indexOf('`references/background.md`, section 1')).toBeGreaterThan(close.indexOf('sections 2 and 5'));
    expect(partOf(run, '## Two phases', '## Modes')).not.toContain('background');
    expect(when).toContain('only when `state` is `never-asked` and `job` is not `not-possible`');
    expect(when).toContain('Never ask in phase 1, after one question, or two times in a conversation.');
    expect(textOf('references/update.md')).toContain('Not in a run that asked for the background update.');
  });

  it('the question says what the owner will notice, and a no is kept', () => {
    for (const said of ['every 30 minutes', 'uses no AI', 'changes no mail, no event and no task', 'It should close again by itself.']) expect(question).toContain(said);
    expect(question).toContain('`background off`: it keeps the no, so that nobody asks again.');
    expect(question).toContain('Another reason: say it in one line. Never run `background off`');
    expect(readFileSync(path.join(import.meta.dir, '..', 'src', 'use-cases', 'background.ts'), 'utf8')).toContain('Your company can forbid such a job');
    expect(question).toContain('from one hour before the working hours of `memory/profile.md` until their end');
  });

  it('before the yes, the question warns of the sign-in window and says how to stop', () => {
    const asked = partOf(question, 'Ask, with the hours of the owner:', 'Options:');
    const job = [
      'This is new, and few people have tried it.',
      'a job in the scheduler of your computer',
      'The job stays when your AI app is closed.',
      'while the computer is on and you are signed in to it',
    ];
    const signIn = ['a browser window for the Microsoft sign-in can open by itself', 'It can ask for your password', 'your phone can get a sign-in request'];
    const advice = ['Do not type in a window and do not approve a request that you did not expect.', 'pause the background update', 'switch off the background update'];
    for (const said of [...job, ...signIn, ...advice]) expect(asked).toContain(said);
  });

  it('nothing says that it was tested on each system', () => {
    expect(orders).toContain('nobody has tried the update over a whole day, and Linux and Mac were not tried.');
    expect(project).toContain('Nobody has tried it on a normal computer over a whole day yet');
  });

  it('the owner can say it with no run: the entry of the skill sends to this page', () => {
    expect(entry).toContain('| **The background update**: is it on, switch on, pause, off. Or a plan each morning: start no run. | Read `references/background.md`. |');
    expect(orders).toContain('The order of the owner is the yes');
    expect(orders).toContain('Both: ask "The background update, the morning plan, or both?" None: say that both are off.');
    for (const state of ['running', 'waiting', 'outside-hours', 'paused', 'off', 'never-asked', 'missing', 'not-possible']) expect(orders).toContain(`\`${state}\``);
  });

  it('each command of the page is one that the program takes', () => {
    const commands = Array.from(words.matchAll(/`(background(?: [^`]+)?)`/g), ([, command = '']) =>
      command.replace('<YYYY-MM-DD>', '2026-12-31').replace('<days>', 'mon-fri').replace('<from>', '07:00').replace('<to>', '17:00')
    );

    expect(new Set(commands).size).toBeGreaterThan(5);
    for (const command of commands) expect([command, parseOptions(command.split(' '), 'C:/work').ok]).toEqual([command, true]);
  });
});

describe('the words to sign in and to remove Ask Marcel', () => {
  it('the entry of the skill sends to them', () => {
    expect(entry).toContain('| **To sign in, or remove Ask Marcel.** | Read `references/background.md`, section 5. |');
    expect(textOf('references/update.md')).toContain('**The owner wants to remove Ask Marcel:** `background.md`, section 5.');
  });

  it('an app brings the skill for them: the description has these words', () => {
    const description = entry.split('\n').find((line) => line.startsWith('description:')) ?? '';
    for (const words of ['"Ask Marcel, sign in"', '"remove" or "uninstall Ask Marcel"']) expect(description).toContain(words);
  });

  it('the update is switched off while the program is still there, and the program goes last', () => {
    const steps = ['`background off --workspace <folder>`', 'Look if the job is gone', 'logout', 'Delete the skill folder'].map((step) => ending.indexOf(step));

    expect(steps.every((at) => at > 0)).toBe(true);
    expect(steps).toEqual(steps.toSorted((a, b) => a - b));
  });

  it('a deleted work folder is not made again, and no command waits for an answer that nobody gives', () => {
    expect(ending).toContain('Skip a folder that was deleted');
    expect(ending).toContain('-Confirm:$false');
    expect(ending).not.toContain('schtasks');
  });

  it('a person finds the job of each system by the name that the program gives it', () => {
    const code = ['scheduler-windows.ts', 'scheduler-unix.ts'].map((file) => readFileSync(path.join(import.meta.dir, '..', 'src', 'infra', file), 'utf8')).join('\n');
    for (const name of ['Ask Marcel background update', 'ask-marcel-background', 'com.ask-marcel.background']) {
      expect([name, code.includes(name), project.includes(name), ending.includes(name)]).toEqual([name, true, true, true]);
    }
  });
});

describe('the words on the morning plan', () => {
  it('is offered with its cost and its limits: unsent drafts, and an app that is open', () => {
    for (const said of ['unsent mail drafts', 'sends nothing', 'uses your AI subscription', 'The app must be open and the computer awake.']) expect(morning).toContain(said);
    expect(morning).toContain('Never in phase 1.');
    expect(morning).toContain('make no second one');
    expect(textOf('references/harnesses.md')).toContain('The instruction of the task is "run Ask Marcel phase 1"');
  });

  it('both answers are kept in one line of the profile, and with it nobody asks again', () => {
    expect(morning).toContain('only when this line is not there');
    expect(morning.match(/write "Morning plan: /gi)).toHaveLength(3);
  });

  it('a no stops only the offer: the owner can ask for it, change it and stop it', () => {
    expect(morning).toContain('his order counts, also after a "no" and with no background update');
    for (const said of ['"Make it at 8"', '"Stop the morning plan"']) expect(morning).toContain(`| ${said} |`);
    expect(morning).toContain('also one that is switched off');
    expect(morning).toContain('give it the time that the owner wants, and switch it on');
    expect(morning).toContain('In the same message, give him the two steps of `references/harnesses.md`, section 2');
    expect(textOf('references/harnesses.md')).toContain('only when no run is open in `<workspace>`');
  });
});
