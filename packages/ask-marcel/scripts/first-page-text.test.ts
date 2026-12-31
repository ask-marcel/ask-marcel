import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LIMITS, PAGE_WORDS } from '../src/domain/first-page.ts';
import { parsePlanText } from '../src/domain/plan-text.ts';

// The program refuses a first page of the wrong form, and it cannot see a wrong choice or a wrong join. These rules live in the
// text alone, so the tests hold the text.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...parts), 'utf8');
const commands = textOf('references', 'plan-commands.md');
const teams = textOf('references', 'teams-texts.md');

describe('the first page in the text of the plan commands', () => {
  it('gives an example that the program takes', () => {
    const example = /\{ "summary"[\s\S]*?\n```/.exec(commands)?.[0].slice(0, -4) ?? '';
    const parsed = parsePlanText(example);

    expect(parsed).toHaveProperty('value.firstPage.team.0.ids', [51, 52]);
    expect(parsed).toHaveProperty('value.firstPage.decide.0.advice', 'Yes: the margin holds');
  });

  it('names the limits of the program', () => {
    const { now, decide, notes, team } = LIMITS;

    expect(commands).toContain(`one page of ${PAGE_WORDS} words at most`);
    expect(commands).toContain(`At most ${now.rows} rows in \`now\`, ${decide.rows} in \`decide\`, ${notes.rows} in \`notes\`, ${team.rows} in \`team\`.`);
    expect(commands).toContain(`At most ${now.words} words in a row, and ${decide.words} in \`decide\` with the advice.`);
  });

  it('keeps what a short text must not lose, and says what to do when the page is refused', () => {
    expect(commands).toContain('Never shorten away a deadline, a "Check before the send", or "attachment not read".');
    expect(commands).toContain('take the field that it names (`rows`, `cleanUp` or `firstPage`) out of the text file');
    expect(commands).toContain('With no `firstPage`, `plan` chooses the rows by date.');
    expect(commands).toContain('`plan` adds the date of a row that is not due today: do not type it.');
    expect(textOf('references', 'checks.md')).toContain('Choose the rows of `firstPage` again.');
  });
});

describe('the choice of the rows', () => {
  const rule = commands.split('\n').find((line) => line.startsWith('- The most urgent on top:')) ?? '';

  it('is made by the agent in each plan: the program knows a day, and not what is urgent', () => {
    expect(commands).toContain('| `firstPage` | The rows of the first page (below). Give it in each plan. |');
  });

  it('puts the deadlines of today and tomorrow before all else, also when the item itself has another day', () => {
    const order = ['first each deadline of today or tomorrow, also one only in the title.', 'Then what is due today or tomorrow, a customer who waits', 'Then what is late.'];
    const places = order.map((words) => rule.indexOf(words));

    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((one, other) => one - other));
    expect(rule).toContain('each item to do today or tomorrow, must have a row while `decide` and `now` have room.');
  });
});

describe('one open text for each chat', () => {
  it('has each case in which two points never go in one text', () => {
    const list = teams.split('**Never join:**\n', 2)[1]?.split('\n\nWhen you are not sure', 1)[0] ?? '';

    expect(list.trim().split('\n')).toEqual([
      '- Two different chats, or a private and a group chat.',
      '- Topics that need different people to read them.',
      '- A mail reply with anything: it stays in its own thread, with its own people in copy.',
      '- A point about pay, health, a conflict, or the work or behaviour of a person: it gets a text of its own, also in the same chat. An access or a task for a colleague is a normal point.',
      '- A point whose words depend on a decision that the owner did not take yet: write it after the answer. A question that helps him decide does not wait.',
      '- An internal point with a text to a person outside the company.',
    ]);
    expect(teams).toContain('When you are not sure, do not join.');
  });

  it('keeps the words and the wish of the owner in a text of an earlier day', () => {
    expect(teams).toContain('never a second one. Keep the words that the owner changed.');
    expect(teams).toContain('A point that he took out stays open: ask him one time.');
    expect(teams).toContain('The run never posts.');
  });

  it('is read by the run that joins, and a drafter does not join', () => {
    expect(textOf('INSTRUCTIONS.md')).toContain('When they are back, join their Teams texts (`references/teams-texts.md`)');
    expect(textOf('references', 'drafts.md')).toContain('One open text for each chat: `teams-texts.md`.');
    expect(textOf('agents', 'drafter.md')).toContain('The main run joins: do not join two items yourself.');
  });
});
