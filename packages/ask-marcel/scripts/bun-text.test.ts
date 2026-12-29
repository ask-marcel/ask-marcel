import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The zip for Bun is safe only with the whole start command. So each text that an agent reads first must lead to it.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const skill = (...file: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, 'skills', 'ask-marcel', ...file), 'utf8');
const [page, install, doc] = [skill('references', 'bun.md'), skill('INSTALL.md'), readFileSync(path.join(ROOT, 'docs', 'run-with-bun.md'), 'utf8')];
const pins = JSON.parse(readFileSync(path.join(import.meta.dir, '..', 'release-pins.json'), 'utf8')) as { readonly bun: string };

describe('the texts on the zip for Bun', () => {
  it('lead from the install, the run and one question to the page', () => {
    expect(install).toContain('or `bun`: read `references/bun.md` too)');
    expect(skill('INSTRUCTIONS.md')).toContain('`<ask-marcel>` is the whole command of `references/bun.md`: never shorten it.');
    expect(skill('references', 'one-question.md')).toContain('Windows, with only `bin/ask-marcel.js`: `bun.md`.');
  });

  it('give the whole command, and say why it is never shorter', () => {
    for (const word of [String.raw`--config=<package>\bin\bunfig.toml`, String.raw`--tsconfig-override=<package>\bin\tsconfig.json`, String.raw`<package>\bin\ask-marcel.js`])
      expect(page).toContain(`"${word}"`);
    expect(page).toContain('**Always use the whole command, also in a brief for a helper agent, in a scheduled run and in a line for the owner.**');
    expect(page).toContain('Bun can run code from the folder where you start it');
    expect(doc).toContain('Use only the full command that it gives, never `bun <file>`:');
  });

  it('look at Bun before the old version goes, and never install it', () => {
    expect(page).toContain('Before step 6, run `bun --version`. It must be the `needsBun` of `VERSION.json` or newer.');
    expect(page).toContain('Never install or update Bun yourself.');
  });

  it('promise no more safety than there is, and name the Bun of the build', () => {
    expect(page).toContain('only the comparison of its fingerprint shows that it is the zip of the release page.');
    expect(doc).toContain('**It is not safer by itself.**');
    expect(doc).toContain(`Bun ${pins.bun} or newer`);
  });
});
