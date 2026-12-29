import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// After a question, the agent reads one of these pages and not INSTRUCTIONS.md. So the page itself says what the two
// names in its commands mean, before the first command.
const REFERENCES = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references');
const page = (name: string): string => readFileSync(path.join(REFERENCES, name), 'utf8');

describe('a page on plugins that the agent reads alone', () => {
  it('says where the program is, also for the Bun zip on Windows, and what the workspace is', () => {
    for (const name of ['offer.md', 'catalog.md']) {
      const top = page(name).split('\n## 1.', 1)[0] ?? '';
      expect(top).toContain('`<ask-marcel>` is the program: `bin/ask-marcel.exe` (Windows) or `bin/ask-marcel` (Linux, Mac), first in the folder of this skill');
      expect(top).toContain('then in the per-user folder of this version (`INSTALL.md`), then on the PATH.');
      expect(top).toContain('Windows, with only `bin/ask-marcel.js`: the whole command of `bun.md`.');
      expect(top).toContain('`<workspace>` is the folder that has `.marcel/`.');
    }
  });

  it('gives the full form of a read command before the first one', () => {
    const intro = page('question-routes.md').split('\n## 1.', 1)[0] ?? '';
    expect(intro).toContain('always run `<ask-marcel> tool ask-marcel-office-read <command>`');
    expect(intro).toContain('With the zip for Bun on Windows, `<ask-marcel>` is the whole command of `bun.md`.');
  });

  it('names the fingerprint that the yes takes when the text comes from the catalogue', () => {
    expect(page('catalog.md')).toContain(
      'Use the `fingerprint` that `--catalog <name>` gave you. After a change to the copy (his rows, his wishes), run `plugins --draft <name>` and use the new one.'
    );
  });

  it('shows the name of each plugin of the catalogue in the list, because the owner must type it', () => {
    expect(page('catalog.md')).toContain('always with its `name`, because the owner must type it: "**week-ahead** (Week ahead): <`gets`>"');
  });
});
