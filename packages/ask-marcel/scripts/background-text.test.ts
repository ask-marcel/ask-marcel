import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseOptions } from '../src/composition/options.ts';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (file: string): string => readFileSync(path.join(SKILL, file), 'utf8');
const partOf = (text: string, from: string, to: string): string => text.split(from, 2)[1]?.split(to, 1)[0] ?? '';

const [words, run, entry] = [textOf('references/background.md'), textOf('INSTRUCTIONS.md'), textOf('SKILL.md')];
const [when, question, orders, morning] = [partOf(words, '## 1.', '## 2.'), partOf(words, '## 2.', '## 3.'), partOf(words, '## 3.', '## 4.'), partOf(words, '## 4.', '## 5.')];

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
    for (const said of ['every 30 minutes', 'uses no AI', 'changes nothing in Microsoft 365', 'It should close again by itself.']) expect(question).toContain(said);
    expect(question).toContain('`background off`: it keeps the no, so that nobody asks again.');
    expect(question).toContain('Another reason: say it in one line. Never run `background off`');
    expect(readFileSync(path.join(import.meta.dir, '..', 'src', 'use-cases', 'background.ts'), 'utf8')).toContain('Your company can forbid such a job');
    expect(question).toContain('from one hour before the working hours of `memory/profile.md` until their end');
  });

  it('before the yes, the question warns of the sign-in window and says how to stop', () => {
    const asked = partOf(question, 'Ask, with the hours of the owner:', 'Options:');
    for (const said of [
      'a browser window for the Microsoft sign-in can open by itself',
      'Do not type in a window that you did not expect.',
      'pause the background update',
      'switch off the background update',
    ])
      expect(asked).toContain(said);
  });

  it('nothing says that it was tested on each system', () => {
    expect(orders).toContain('Nobody has watched the window that opens by itself on a real desktop yet, and Linux and Mac were not tried.');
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
