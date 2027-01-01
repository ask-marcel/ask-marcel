import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { withLookBack } from '../src/domain/look-back.ts';

const textOf = (name: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', name), 'utf8');
const sectionOf = (title: string): string => {
  const [, after = ''] = textOf('start-check.md').split(`## ${title}\n`, 2);
  return after.split('\n## ', 1)[0] ?? '';
};

it('the question on damaged open work has three choices, and comes after a look that changes nothing', () => {
  const part = sectionOf('The open work is damaged');
  const order = [
    'items --damaged --workspace <workspace>`. It changes nothing.',
    '"Keep what can be read"',
    '"Put the backup of <day> back"',
    '"Change nothing now"',
    'with `--apply`',
  ];
  const places = order.map((words) => part.indexOf(words));

  expect(places).not.toContain(-1);
  expect(places).toEqual(places.toSorted((one, other) => one - other));
  expect(part).toContain('"Start with an empty list"');
  expect(part).toContain('`advice` names the one that stands first, with "(Recommended)"');
  expect(part).toContain('I never delete the damaged file.');
  expect(part).toContain('[I found no backup in this work folder.]');
  expect(part).toContain('I changed nothing, and I make no plan while the file is damaged.');
});

it('no clear answer, and a run without the owner, change nothing', () => {
  const part = sectionOf('The open work is damaged');

  expect(part).toContain('No clear answer changes nothing');
  expect(part).toContain('In phase 1, and in any run without him, only say that the file is damaged, with the reason. Ask nothing and change nothing.');
});

it('the digest leads to the page on the look at the mail, which compares with the closed items too', () => {
  const digest = withLookBack('# Changes\n\n', { at: '', kept: 'x' });

  expect(digest).toContain('`references/start-check.md`, "The look at the last 14 days"');
  expect(sectionOf('The look at the last 14 days')).toContain('`store-setup.md`, section 4');
  expect(sectionOf('The look at the last 14 days')).toContain('also the closed ones');
  for (const place of ['annex of the last plan', 'open To Do tasks', 'unsent drafts']) expect(sectionOf('The look at the last 14 days')).toContain(place);
  expect(textOf('checks.md')).toContain('`start-check.md`, "The open work is damaged"');
  expect(textOf('commands.md')).toContain('`items --damaged [--apply]`');
});

it('a count that is not sure never stands beside a total', () => {
  const lines = sectionOf('The open work is damaged')
    .split('\n')
    .filter((line) => line.includes('`lostAtLeast: '));

  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain('<readable.all> of <readable.all + lost> items');
  expect(lines[1]).toContain('At least <lost> more are lost.');
  expect(lines[1]).not.toContain(' + lost>');
});
