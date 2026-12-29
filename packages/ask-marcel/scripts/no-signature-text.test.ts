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
  it('is compared with the release page, and the user hears it and says yes before the old folder goes', () => {
    expect(stepOf(4)).toContain('with the one on https://github.com/ask-marcel/ask-marcel/releases:');
    expect(stepOf(4)).toContain('ask the user to compare. Stop if it differs.');
    expect(stepOf(4)).toEndWith("If `signer` in the zip's `VERSION.json` is `null`, tell the user that the program has no signature, and go on only after a yes.");
    expect(stepOf(5)).toContain('remove it');
  });

  it('must give NotSigned on Windows, a signed one Valid with its signer, and any other answer stops', () => {
    expect(install).toContain('must give `Valid`, with the `thumbprint` of `signer`. With `signer` `null`, it must give `NotSigned`. Else stop. |');
  });

  it('has no download by the script of npx: script and README send the user to the zip', () => {
    const script = textOf('skills', 'ask-marcel', 'get-tools.ps1');

    expect(script).toContain("$SignerSubjectSha256 = ''");
    expect(script).toContain('Download $zipName from https://github.com/ask-marcel/ask-marcel/releases/latest and install it by copy (INSTALL.md, case A).');
    expect(textOf('README.md')).toContain('**This does not work yet:** the programs have no signature, so the script downloads nothing. Use the zip.');
  });
});
