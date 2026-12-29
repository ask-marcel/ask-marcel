import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The store files each item under a day of the owner's zone, so the zone must be known before the first sync.
const REFERENCES = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references');
const textOf = (file: string): string => readFileSync(path.join(REFERENCES, file), 'utf8');

describe('the text on the time zone of the owner', () => {
  it('the first start makes the profile before it starts the first sync', () => {
    const first = textOf('store-setup.md').split('\n## 1. ', 2)[1]?.split('\n## ', 1)[0] ?? '';
    const [profile, sync] = [first.indexOf('make the whole file now, before the sync'), first.indexOf('store-setup --workspace')];

    expect(profile).toBeGreaterThan(-1);
    expect(sync).toBeGreaterThan(profile);
  });

  it('both texts ask the folder roles during the first sync', () => {
    expect(textOf('store-setup.md')).toContain('Ask the folder roles and the other missing files during the sync, not before it.');
    expect(textOf('../INSTRUCTIONS.md')).toContain('**Folder roles first** (first start: during the sync):');
  });

  it('a trip does not change the zone, and a profile with no zone name is corrected in the run', () => {
    expect(textOf('store-setup.md')).toContain('On a trip, change nothing.');
    expect(textOf('plan-commands.md')).toContain('When the header quotes the line, or the profile has no such line, correct the profile in this run');
  });

  it('each helper that writes a time for the owner knows which times are UTC, and which are not', () => {
    const lines = ['researcher.md', 'drafter.md', 'document-builder.md'].map((brief) =>
      textOf(`../agents/${brief}`)
        .split('\n')
        .find((line) => line.startsWith('**Times:**'))
    );

    for (const line of lines) {
      expect(line).toContain('a time with `Z`, and the `when` of a change row, is UTC.');
      expect(line).toContain('The heading of a message in a store note says when it came. This time, and `start` and `end` in the front matter of an event note,');
      expect(line).toContain("are in the owner's zone already: do not convert them.");
      expect(line).toContain('A time that names its zone is in that zone.');
      expect(line).toContain("A time that a person typed is in the zone of that person. That is the owner's zone, when nothing shows another one.");
      expect(line).toContain('Name a doubt about a zone in your result, not in the text.');
      expect(line).toContain("Give each time and its day in the owner's zone (`memory/profile.md`).");
    }
  });
});
