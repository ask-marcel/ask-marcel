import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { zipFolder } from './zip.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-zip-'));
const AT = new Date('2026-12-07T10:20:30Z');
// Python starts for the check: on a busy machine that can take more than the 5 seconds of a test.
const TEST_LIMIT = 60_000;

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

type Listed = { readonly name: string; readonly mode: string; readonly made: number; readonly time: ReadonlyArray<number>; readonly text: string };

// Python's zipfile reads the zip: a reader that is not this code. It checks the CRC of each file too.
const listOf = (zip: string): { readonly bad: string | null; readonly entries: ReadonlyArray<Listed> } => {
  const script = [
    'import json, sys, zipfile',
    'z = zipfile.ZipFile(sys.argv[1])',
    'entries = [{"name": i.filename, "mode": oct(i.external_attr >> 16), "made": i.create_system, "time": list(i.date_time), "text": z.read(i).decode("utf-8")} for i in z.infolist()]',
    'print(json.dumps({"bad": z.testzip(), "entries": entries}))',
  ].join('\n');
  const run = Bun.spawnSync(['python3', '-I', '-c', script, zip], { stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return JSON.parse(run.stdout.toString()) as { bad: string | null; entries: Listed[] };
};

describe('the zip of a package', () => {
  it(
    'holds each file of the top folder with its path, its text and its mode: the programs named executable get 0755, the other files 0644',
    () => {
      const parent = path.join(root, 'stage');
      const top = path.join(parent, 'skill');
      mkdirSync(path.join(top, 'bin', 'node_modules', 'pkg'), { recursive: true });
      mkdirSync(path.join(top, 'empty'));
      writeFileSync(path.join(top, 'SKILL.md'), '# Skill\n');
      writeFileSync(path.join(top, 'bin', 'ask-marcel'), 'program');
      writeFileSync(path.join(top, 'bin', 'node_modules', 'pkg', 'index.mjs'), 'export {};\n'.repeat(500));
      writeFileSync(path.join(top, 'café.md'), 'é');
      writeFileSync(path.join(top, 'zero.txt'), '');
      const zip = path.join(root, 'skill.zip');

      expect(zipFolder({ parent, top: 'skill', zip, executables: ['bin/ask-marcel'], at: AT })).toBe(zip);

      const listed = listOf(zip);
      expect(listed.bad).toBeNull();
      expect(listed.entries.map(({ name, mode, text }) => ({ name, mode, length: text.length }))).toEqual([
        { name: 'skill/SKILL.md', mode: '0o100644', length: 8 },
        { name: 'skill/bin/ask-marcel', mode: '0o100755', length: 7 },
        { name: 'skill/bin/node_modules/pkg/index.mjs', mode: '0o100644', length: 5500 },
        { name: 'skill/café.md', mode: '0o100644', length: 1 },
        { name: 'skill/zero.txt', mode: '0o100644', length: 0 },
      ]);
      // Made on Unix (3), so that unzip on Linux and Mac keeps the mode. The time is the build time, in UTC.
      expect(listed.entries.every((entry) => entry.made === 3)).toBe(true);
      expect(listed.entries[0]?.time).toEqual([2026, 12, 7, 10, 20, 30]);
      expect(listed.entries[0]?.text).toBe('# Skill\n');
    },
    TEST_LIMIT
  );

  it('refuses an executable name that is not a file of the folder, so that a renamed program cannot lose its mode', () => {
    const parent = path.join(root, 'stage-missing');
    mkdirSync(path.join(parent, 'skill', 'bin'), { recursive: true });
    writeFileSync(path.join(parent, 'skill', 'bin', 'ask-marcel.exe'), 'program');

    expect(() => zipFolder({ parent, top: 'skill', zip: path.join(root, 'missing.zip'), executables: ['bin/ask-marcel'], at: AT })).toThrow(
      'the zip has no file bin/ask-marcel to mark as a program'
    );
  });
});
