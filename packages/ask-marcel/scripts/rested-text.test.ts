import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { restedNotice } from '../src/domain/unused.ts';

const guide = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'background.md'), 'utf8');

it('the notice of paths leads to the question, which stands in the section that it names', () => {
  const [, title = 'none'] = /section 3, "(.+)"\.$/.exec(restedNotice('2026-12-15')) ?? [];
  const section = guide.slice(guide.indexOf('## 3.'), guide.indexOf('## 4.'));
  expect(section).toContain(`**${title}.**`);
  expect(section).toContain('first run `background off`');
});
