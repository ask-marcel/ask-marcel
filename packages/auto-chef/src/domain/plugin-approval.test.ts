import { describe, expect, it } from 'bun:test';
import { candidatesOf, parseApprovals, warningOf } from './plugin-approval.ts';

const FILE = { path: '.auto-chef/plugins/tickets.md', hash: 'aa' };
const VALID = { name: 'tickets', at: '2026-12-22T08:00:00.000Z', files: [FILE] };

describe('the paths that a command can name', () => {
  it('are each word, the value of a flag, and each word in a folder that another word names, each one time', () => {
    const paths = candidatesOf('bun --cwd=C:/collectors sync.ts');

    expect(paths).toEqual(expect.arrayContaining(['bun', 'C:/collectors', 'sync.ts', 'C:/collectors/sync.ts']));
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.filter((path) => path.includes('sync.ts.'))).toEqual([]);
  });

  it('are also the program with its extension, a module, the package file of a folder, and the words of a quoted command', () => {
    const named: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
      ['bun tools/sync', ['tools/sync.ts', 'tools/sync.js']],
      ['tools/ledger --out data', ['tools/ledger.exe', 'tools/ledger.cmd']],
      ['./sync.v2/run', ['./sync.v2/run.sh']],
      ['bun --cwd pkg start', ['pkg/package.json', 'package.json']],
      ['npm run sync', ['package.json']],
      ['python3 -m tools.sync', ['tools/sync.py', 'tools/sync/__main__.py']],
      ['sh -c "sh ./tools/x.sh --all"', ['./tools/x.sh']],
    ];

    for (const [command, paths] of named) expect([command, candidatesOf(command)]).toEqual([command, expect.arrayContaining([...paths])]);
    expect(candidatesOf('python3 tools.sync')).not.toContain('tools/sync.py');
  });

  it('are none for a flag with an empty value, and a word with = that is no flag stays whole', () => {
    expect(candidatesOf('--out=')).toEqual(['package.json']);
    expect(candidatesOf('a=b')).toContain('a=b');
  });
});

describe('the warning for a program that the yes cannot follow', () => {
  const PLUGIN = '.auto-chef/plugins/tickets.md';

  it('comes when no file of the command is a program: only a data file, or no file', () => {
    for (const files of [[PLUGIN], [PLUGIN, 'settings.json'], [PLUGIN, 'data/list.csv']])
      expect(warningOf('ledger --config settings.json', files)).toBe('no program file of this command was found: a later change of the program asks for no new yes');
  });

  it('does not come for a program with a known extension or with none, for a package file, or for a plugin with no command', () => {
    for (const file of ['tools/x.ts', 'C:/tools/X.EXE', 'tools/run', './sync.v2/run', 'pkg/package.json']) expect(warningOf('x', [PLUGIN, file])).toBeUndefined();
    expect(warningOf(null, [PLUGIN])).toBeUndefined();
  });
});

describe('reading the approvals of the owner', () => {
  it('takes an approval with a name, a time and one file or more with its hash', () => {
    expect(parseApprovals(JSON.stringify({ version: 1, plugins: [VALID] }))).toEqual([VALID]);
  });

  it('leaves out each approval with a part that is missing or of another type, and keeps the others', () => {
    const wrong = [
      { ...VALID, name: 5 },
      { ...VALID, at: undefined },
      { ...VALID, files: 'all' },
      { ...VALID, files: [] },
      { ...VALID, files: [FILE, { path: 'sync.ts' }] },
      { ...VALID, files: [FILE, { hash: 'bb' }] },
      null,
    ];

    for (const one of wrong) expect(parseApprovals(JSON.stringify({ plugins: [one, VALID] }))).toEqual([VALID]);
  });

  it('gives no approval for a text with no list of plugins', () => {
    for (const text of ['', 'not json', '[]', '{"plugins":{}}']) expect(parseApprovals(text)).toEqual([]);
  });
});
