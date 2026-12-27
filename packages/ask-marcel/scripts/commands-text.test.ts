import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// INSTRUCTIONS.md has one short row for each command. The rows with many flags, fields and exit codes stand on a page of their
// own, so a run that does not read that page would not know them.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const main = readFileSync(path.join(SKILL, 'INSTRUCTIONS.md'), 'utf8');
const page = readFileSync(path.join(SKILL, 'references', 'commands.md'), 'utf8');
const namesIn = (text: string): ReadonlyArray<string> => Array.from(text.matchAll(/^\| `(?!<|references|agents)([a-z-]+)/gm), ([, name = '']) => name);
const rowOf = (name: string): string => main.split('\n').find((line) => line.startsWith(`| \`${name}`)) ?? '';

describe('the commands in the main text', () => {
  it('send the run to the page with their fields before the first one', () => {
    expect(main).toContain('**Before the first command of a run, read `references/commands.md`**');
  });

  it('each command of the page has its short row too', () => {
    expect(namesIn(page)).toEqual(['plugins', 'check', 'store-setup', 'store-prune', 'collect', 'changes', 'tidy', 'items', 'people', 'plan', 'done', 'snapshot', 'diff']);
    expect(namesIn(page).filter((name) => !namesIn(main).includes(name))).toEqual([]);
  });

  it('a short row still says what deletes, and when the bookmark of the plan stays', () => {
    expect(rowOf('store-prune')).toContain(
      "With no `--apply`, a dry run. `--apply` deletes old notes from the copy: only after the owner's yes (`references/store-setup.md`, section 5)."
    );
    expect(rowOf('done --collect')).toContain('Exit 1 = refused: the cursor stays. `moved: false` = the cursor stays too.');
    expect(rowOf('collect')).toContain('`storeBusy: true`: go on with the store as it is.');
  });

  it('the page names each field of the change gate and each refusal of a close', () => {
    for (const field of ['baseline', 'nothingNew', 'extensionBaseline', 'noAccessFile', 'inboxFile', 'pluginsChanged', 'alwaysDue']) expect(page).toContain(`\`${field}\``);
    expect(page).toContain('Exit 1 = refused (a collect with `ok: false`, older than the cursor, or a wrong plugin receipt');
  });
});
