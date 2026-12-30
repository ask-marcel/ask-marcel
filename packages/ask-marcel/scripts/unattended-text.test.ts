import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', file), 'utf8');

it('the collect of phase 1 says that nobody is there, and the page of the commands says what that changes', () => {
  expect(textOf('INSTRUCTIONS.md')).toContain('in phase 1 with `--unattended`');
  expect(textOf('references/commands.md')).toContain('`--unattended` is for a run with nobody there (phase 1)');
});
