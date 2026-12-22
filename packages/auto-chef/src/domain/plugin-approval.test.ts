import { describe, expect, it } from 'bun:test';
import { candidatesOf, parseApprovals } from './plugin-approval.ts';

const FILE = { path: '.auto-chef/plugins/tickets.md', hash: 'aa' };
const VALID = { name: 'tickets', at: '2026-12-22T08:00:00.000Z', files: [FILE] };

describe('the paths that a command can name', () => {
  it('are each word, the value of a flag, and each word in a folder that another word names, each one time', () => {
    expect(candidatesOf('bun --cwd=C:/collectors sync.ts')).toEqual([
      'bun',
      'C:/collectors',
      'sync.ts',
      'bun/bun',
      'bun/sync.ts',
      'C:/collectors/bun',
      'C:/collectors/sync.ts',
      'sync.ts/bun',
      'sync.ts/sync.ts',
    ]);
  });

  it('are none for a flag with an empty value, and a word with = that is no flag stays whole', () => {
    expect(candidatesOf('--out=')).toEqual([]);
    expect(candidatesOf('a=b')).toContain('a=b');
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
