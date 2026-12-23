import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The skill text names commands of the office tools. A command that the pinned version does not have stops an answer in
// the middle, so each command and option of the question mode must be in the list of that version.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef', 'references');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(...file), 'utf8').replaceAll('\r\n', '\n');
const [commit = '', ...lines] = textOf(import.meta.dir, 'office-commands.txt')
  .trim()
  .split('\n');
const commands = new Map(lines.map((line) => line.split(' ')).map(([tool = '', name = '', ...options]) => [name, { tool, options }]));

// The options that each command takes (USAGE.md of the office tools).
const OF_ALL = new Set(['--help', '--output-path', '--output-dir']);
// Words with a hyphen in the two files that are no office command.
const OTHER = new Set(['store-setup', 'start-of-week', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write']);
// The options of the sign-in tool.
const OF_AUTH = new Set(['--force', '--renew']);

const spansOf = (file: string): ReadonlyArray<ReadonlyArray<string>> =>
  textOf(SKILL, file)
    .matchAll(/`([^`\n]+)`/g)
    .map(([, span = '']) => span.split(' '))
    .toArray();
const isCommand = (word: string): boolean => /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(word) && !OTHER.has(word);
const optionsIn = (span: ReadonlyArray<string>): ReadonlyArray<string> => span.filter((word) => word.startsWith('--') && !OF_ALL.has(word) && !OF_AUTH.has(word));
const namesIn = (file: string): ReadonlyArray<string> => spansOf(file).flatMap(([word = '']) => (isCommand(word) ? [word] : []));

describe('the list of the office commands', () => {
  it('is made from the commit of the office pin: run scripts/office-commands.ts after a change of the pin', () => {
    const pins = JSON.parse(textOf(import.meta.dir, '..', 'release-pins.json')) as { readonly office: { readonly commit: string } };

    expect(commit).toBe(pins.office.commit);
    expect(commands.size).toBeGreaterThan(200);
  });
});

describe.each(['one-question.md', 'question-routes.md'])('the commands of %s', (file) => {
  it('are all in the pinned version of the office tools', () => {
    expect(namesIn(file).length).toBeGreaterThan(5);
    expect(namesIn(file).filter((name) => !commands.has(name))).toEqual([]);
  });

  it('have only options that the command has', () => {
    const wrong = spansOf(file)
      .filter(([word = '']) => isCommand(word))
      .flatMap((span) =>
        optionsIn(span)
          .filter((option) => !commands.get(span[0] ?? '')?.options.includes(option))
          .map((option) => `${span[0]} ${option}`)
      );

    expect(wrong).toEqual([]);
  });

  it('name no option alone that no command has', () => {
    const known = new Set(commands.values().flatMap(({ options }) => options));

    expect(
      spansOf(file)
        .flatMap((span) => optionsIn(span))
        .filter((option) => !known.has(option))
    ).toEqual([]);
  });
});

describe('the question mode', () => {
  it('writes only with the commands that make a draft, change it, or attach a file to it', () => {
    const writes = ['one-question.md', 'question-routes.md'].flatMap((file) => namesIn(file)).filter((name) => commands.get(name)?.tool === 'write');

    expect(new Set(writes)).toEqual(new Set(['add-mail-draft-attachment', 'create-forward-draft', 'create-mail-draft', 'create-reply-draft', 'update-mail-draft']));
  });
});
