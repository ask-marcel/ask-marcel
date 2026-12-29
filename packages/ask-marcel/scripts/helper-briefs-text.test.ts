import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// In a trial, three of four researchers did not find `memory/profile.md`: a helper knows only its brief and its prompt.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const briefs = readdirSync(path.join(SKILL, 'agents')).map((name) => ({ name, text: textOf('agents', name) }));
const FULL_PLACE = '`<workspace>/.marcel/';
const SHORT_MEMORY = '`memory/';
const PAGE_WITH_NO_FOLDER = /`(?:references|agents)\/[a-z-]+\.md`/;

describe('the brief of a helper', () => {
  it.each(briefs)('$name gives the full place of the memory before each short one', ({ text }) => {
    const short = text.indexOf(SHORT_MEMORY);

    if (short !== -1) expect(text.slice(0, short)).toContain(FULL_PLACE);
  });

  it.each(briefs)('$name names each page of the skill with its folder', ({ text }) => {
    expect(text).not.toMatch(PAGE_WITH_NO_FOLDER);
  });

  it('gets the three folders from the main run', () => {
    expect(textOf('INSTRUCTIONS.md')).toContain('Give each helper the absolute `<workspace>`, `<run>` and `<package>`.');
  });
});

describe('a draft that the owner answered already', () => {
  it('needs an answer after the message, in the brief of the drafter and of the researcher', () => {
    expect(textOf('agents', 'drafter.md')).toContain('the owner did not answer after the message that your draft answers');
    expect(textOf('agents', 'drafter.md')).toContain('an earlier mail of the owner is no answer to it');
    expect(textOf('agents', 'researcher.md')).toContain('Check if the owner answered after the message with the ask');
  });
});

describe('the decisions of the helpers', () => {
  it('have the same columns in each file', () => {
    expect(textOf('references', 'decisions.md')).toContain('always these: `thread`, `context`, `question`, `options`, `recommended`, `why`, `risks`, `deadline`, `draft`.');
    for (const brief of ['researcher.md', 'drafter.md']) expect(textOf('agents', brief)).toContain('`<package>/references/decisions.md`, section 3)');
  });
});

it('the install looks at Bun before it does anything else with the unpacked zip for Bun', () => {
  expect(textOf('INSTALL.md')).toContain('\n5. **Bun zip: first run `bun --version` (`references/bun.md`).**');
});
