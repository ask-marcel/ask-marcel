import { expect, it } from 'bun:test';
import { lookBackOf, lookBackText, withLookBack } from './look-back.ts';

const MARK = { at: '2026-12-01T06:30:00.000Z', kept: 'a.json' };
const NO_NAME = 'its name starts with `items-damaged`';

it('the mark comes back as it was written, and a broken one has no time and no name', () => {
  expect(lookBackOf(lookBackText(MARK))).toEqual(MARK);
  for (const text of ['', '{}', '{"at":1,"kept":2}']) expect(lookBackOf(text)).toEqual({ at: '', kept: NO_NAME });
});

it('the section stands between the title and the rest of the digest, which stays as it was', () => {
  const lines = withLookBack('# Changes\n\n## News\n\n- one\n', MARK).split('\n');

  expect([...lines.slice(0, 4), ...lines.slice(5)]).toEqual(['# Changes', '', '## Look at the last 14 days of mail again', '', '', '## News', '', '- one', '']);
  expect(lines[4]).toContain('The damaged file: a.json. Look at the last 14 days of mail again');
});

it('an empty digest gets the section alone', () => {
  const lines = withLookBack('', MARK).split('\n');

  expect([lines[0], lines.length]).toEqual(['', 6]);
});
