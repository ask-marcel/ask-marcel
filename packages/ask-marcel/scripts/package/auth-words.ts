import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The program tells the ends of a sign-in apart by words of ask-marcel-office-auth. With other words there, it would count no window that
// brought nothing, and a new one would open each time. So a package with such a tool is not built.
export const checkAuthWords = (source: string, words: ReadonlyArray<string>): void => {
  const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'));
  const texts = files.map((name) => readFileSync(path.join(source, name), 'utf8'));
  const missing = words.filter((word) => texts.every((text) => !text.includes(word))).map((word) => `"${word}"`);
  if (missing.length > 0) throw new Error(`ask-marcel-office-auth does not have the words that keep-signed-in.ts looks for: ${missing.join(', ')}`);
};
