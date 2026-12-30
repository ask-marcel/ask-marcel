import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WORDS_OF_AUTH } from '../../src/use-cases/keep-signed-in.ts';
import { checkAuthWords } from './auth-words.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-auth-words-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const sourceWith = (name: string, files: Readonly<Record<string, string>>): string => {
  const source = path.join(root, name);
  mkdirSync(path.join(source, 'infra'), { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(path.join(source, file), text);
  return source;
};

describe('the words of the auth tool', () => {
  it('are the start of one sentence and three codes', () => {
    expect(WORDS_OF_AUTH).toEqual(['The sign-in could not renew itself this time', 'browser_launch_timeout', 'sign_in_needs_person', 'browser_missing']);
  });

  it('can stand in any file of its source', () => {
    const source = sourceWith('good', { 'main.ts': "'one'", 'infra/browser.ts': '`two: ${why}`' });
    expect(() => {
      checkAuthWords(source, ['one', 'two']);
    }).not.toThrow();
  });

  it('stop the build when one is missing, also when only a test has it', () => {
    const source = sourceWith('other', { 'main.ts': "'one'", 'infra/browser.test.ts': "'two'" });
    expect(() => {
      checkAuthWords(source, ['one', 'two']);
    }).toThrow('looks for: "two"');
  });
});
