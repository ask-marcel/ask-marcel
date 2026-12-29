import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Helper agents work at the same time. Two that write one file lose the rows of each other: a decision of the owner was lost
// like this in a trial. So each file of the run that such a helper writes has its number or its group in the path.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const filesOfTheRun = (text: string): ReadonlyArray<string> =>
  text
    .matchAll(/`(<run>\/[^`]*)`/g)
    .map((found) => found[1] ?? '')
    .toArray();
const lineOf = (text: string, start: string): string => text.split('\n').find((line) => line.startsWith(start)) ?? '';
const stepOf = (title: string): string => main.split('\n### ').find((step) => step.startsWith(title)) ?? '';
const everyText = ['.', 'agents', 'references'].flatMap((folder) =>
  readdirSync(path.join(SKILL, folder))
    .filter((name) => name.endsWith('.md'))
    .map((name) => ({ name, text: textOf(folder, name) }))
);
const main = textOf('INSTRUCTIONS.md');
const researcher = textOf('agents', 'researcher.md');
const drafter = textOf('agents', 'drafter.md');

describe('helpers that work at the same time', () => {
  it('never share a file: each researcher writes with its number', () => {
    const files = filesOfTheRun(researcher);

    expect(files).toContain('<run>/research/decisions-<N>.tsv');
    expect(files.filter((file) => !file.includes('<N>'))).toEqual([]);
  });

  it('never share a file: each drafter writes in the folder of its group, and only reads the signature', () => {
    const files = filesOfTheRun(drafter);

    expect(files).toContain('<run>/writes/<group>/decisions.tsv');
    expect(files).toContain('<run>/writes/<group>/teams-texts.md');
    expect(files).toContain('<run>/writes/<group>/slots.tsv');
    expect(files.filter((file) => !file.includes('/<group>/'))).toEqual(['<run>/sig.html']);
    expect(drafter).not.toContain('teams-texts-<date>');
  });

  it('find the old shared files in no text', () => {
    const shared = everyText.filter(({ text }) => text.includes('decisions-needed') || text.includes('<run>/slots.tsv'));

    expect(shared.map(({ name }) => name)).toEqual([]);
  });

  it('leave the Teams file of the owner to the main run', () => {
    expect(textOf('references', 'drafts.md')).toContain('Only the main run writes `<workspace>/teams-texts-<date>.md`: it joins these files, and keeps the texts that are there.');
    expect(textOf('references', 'access.md')).not.toContain('teams-texts-');
  });
});

describe('the main run', () => {
  it('reads the decisions of each helper', () => {
    expect(stepOf('6. Research')).toContain('Read each `summary-<N>.md` and `decisions-<N>.tsv`.');
    expect(stepOf('9. Write agents')).toContain('do step 7 for each `decisions.tsv`');
    expect(lineOf(textOf('references', 'decisions.md'), '- **Helper agents cannot ask.**')).toContain('The main run reads each of these files and asks.');
  });

  it('knows what to open in a result file, and that nothing else is needed', () => {
    const step = stepOf('6. Research');

    expect(step).toContain('read only the fields "People", "Findings" and "No access"');
    expect(step).toContain('the full section of an item that a question or a plan section needs');
  });

  it('joins the Teams texts and looks for two blocks at one time', () => {
    expect(stepOf('9. Write agents')).toContain('When they are back, join their Teams texts');
    expect(stepOf('9. Write agents')).toContain('move a block when two took the same time');
  });

  it('reads the decisions of a researcher in a refresh too', () => {
    const refresh = textOf('references', 'checks.md');

    expect(refresh).toContain('Read its files as step 6 of `INSTRUCTIONS.md` says.');
    expect(refresh).not.toContain('Read only its summary file');
  });

  it('saves the signature that each drafter reads, before it starts the drafters', () => {
    const step = stepOf('9. Write agents');
    const saved = step.indexOf('First save the signature one time: `get-mail-signature --output-path <run>/sig.html`.');

    expect(saved).toBeGreaterThan(-1);
    expect(step.indexOf('Start one drafter for each topic group')).toBeGreaterThan(saved);
    expect(drafter).toContain('When this file is not there or is empty, write the draft with no signature, and say so in your result.');
  });
});

describe('a helper that starts later in the same run', () => {
  it('writes over no file of an earlier one', () => {
    expect(drafter).toContain('when a file is there already, keep its entries and add yours.');
    expect(textOf('agents', 'triage.md')).toContain('`<run>/research/batch-<N>.md`, with the next number that is free');
    expect(textOf('references', 'checks.md')).toContain('with these rows as its batch, with the next number that is free.');
    expect(textOf('agents', 'document-reader.md')).toContain('with the name of your output file at the start of its name.');
  });
});
