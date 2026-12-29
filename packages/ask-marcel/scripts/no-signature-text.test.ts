import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// While the programs have no signature, the people who come from an older version get only "Install this skill." from it.
// So the texts in the new zip must say what is expected, and the check of a signed version must stay as strict as before.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, ...parts), 'utf8');
const install = textOf('skills', 'ask-marcel', 'INSTALL.md');
const stepOf = (number: number): string => install.split('\n').find((line) => line.startsWith(`${number}. `)) ?? '';

describe('a version with no signature', () => {
  it('is installed only after a comparison, and the user hears that there is no signature', () => {
    expect(stepOf(3)).toContain('with the one on https://github.com/ask-marcel/ask-marcel/releases:');
    expect(stepOf(3)).toEndWith('or gives the `.sha256` file. No comparison, or it differs: stop, also when the user says go on.');
    expect(install).toContain('| All | `signer` in `VERSION.json` is `null`: say that the program has no signature, and go on only after a yes. |');
  });

  it('must give NotSigned on Windows, a signed one Valid with its signer, and any other answer stops', () => {
    expect(install).toContain('must give `Valid`, with the `thumbprint` of `signer`. With `signer` `null`: `NotSigned`. Else stop. |');
  });

  it('has no download by the script of npx: the script and the docs send the user to the zip', () => {
    const script = textOf('skills', 'ask-marcel', 'get-tools.ps1');

    expect(script).toContain("$SignerSubjectSha256 = ''");
    expect(script).toContain('Download $zipName from https://github.com/ask-marcel/ask-marcel/releases/latest and install it by copy (INSTALL.md, case A).');
    expect(textOf('docs', 'other-installs.md')).toContain('**This does not work yet:** the programs have no signature, so the script downloads nothing. Use the zip.');
  });
});

// A damaged zip once took the place of a version that worked, and nothing was left.
describe('the old version', () => {
  const swap = textOf('skills', 'ask-marcel', 'references', 'update.md').split('## 5. ', 2)[1] ?? '';
  const placeOf = (words: string): number => {
    const at = swap.indexOf(words);
    expect([words, at === -1]).toEqual([words, false]);
    return at;
  };

  it('stays until the new one is compared, unpacked beside the skills folder and checked, and the user said yes', () => {
    expect(stepOf(4)).toStartWith('4. Extract into `<new>`, a new empty folder beside `<skills folder>`, never in a skills folder:');
    expect(stepOf(5)).toEndWith('or `bin/node_modules/` is missing. Do the checks of "Both cases".');
    expect(stepOf(6)).toContain('Ask to replace it.');
    expect(stepOf(7)).toBe('7. Do section 5 of `<new>/ask-marcel/references/update.md`. Never delete the old folder before.');
  });

  it('is moved aside, comes back when the new one cannot take its place, and is deleted last', () => {
    const inOrder = [
      '`background-job --hold`',
      'move the old folder into it',
      'Move `<new>/ask-marcel` into the skills folder',
      'move the old folder back',
      'delete `<new>` with the old folder in it',
    ].map((words) => placeOf(words));

    expect(inOrder).toEqual(inOrder.toSorted((a, b) => a - b));
  });
});
