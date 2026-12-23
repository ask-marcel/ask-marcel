import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkShellLineEnds } from './line-ends.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-line-ends-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// A stage folder of a zip, with each file and its exact bytes.
const stageOf = (name: string, files: Readonly<Record<string, string>>): string => {
  const folder = path.join(root, name);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), text);
  }
  return folder;
};

const SCRIPT = '#!/usr/bin/env bash\nset -euo pipefail\necho ok\n';

describe('the line ends of the shell scripts of a zip', () => {
  it('a .sh file with LF line ends passes, and a file that is not .sh may have CRLF', () => {
    const folder = stageOf('lf', { 'get-tools.sh': SCRIPT, 'SKILL.md': '# Skill\r\n', 'get-tools.ps1': 'Write-Output ok\r\n' });

    expect(() => checkShellLineEnds(folder)).not.toThrow();
  });

  it('refuses each .sh file with a CR byte: CRLF, mixed line ends or a lone CR, in each folder, and names each file with how to correct it', () => {
    const folder = stageOf('cr', {
      'get-tools.sh': SCRIPT.replaceAll('\n', '\r\n'),
      'mixed.sh': '#!/usr/bin/env bash\r\necho one\necho two\n',
      'bin/node_modules/pkg/lone.sh': 'echo one\recho two\n',
      'ok.sh': SCRIPT,
    });

    expect(() => checkShellLineEnds(folder)).toThrow(
      [
        'a .sh file with a CR byte (a Windows line end) is in the zip, and bash on Linux and Mac does not run it.',
        'Save each file with LF line ends only (the .gitattributes of the repository asks for LF), then build again:',
        '  - bin/node_modules/pkg/lone.sh',
        '  - get-tools.sh',
        '  - mixed.sh',
      ].join('\n')
    );
  });

  it('changes no file', () => {
    const text = SCRIPT.replaceAll('\n', '\r\n');
    const folder = stageOf('unchanged', { 'get-tools.sh': text });

    expect(() => checkShellLineEnds(folder)).toThrow('get-tools.sh');
    expect(readFileSync(path.join(folder, 'get-tools.sh'), 'utf8')).toBe(text);
  });
});
