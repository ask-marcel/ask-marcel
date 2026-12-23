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
});
