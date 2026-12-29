import { describe, expect, it } from 'bun:test';
import { partOf, sameNameKey } from './backup-list.ts';

describe('the fixed list of a backup', () => {
  it.each([
    ['items.json', 'items'],
    ['memory/profile.md', 'memory'],
    ['memory/Größe von Kim (2).md', 'memory'],
    ['memory/archive/2026-11/decisions.md', 'memory'],
    ['plugins/tickets.md', 'plugins'],
    ['plugins/falcon.md', 'plugins'],
    [`plugins/${'a'.repeat(197)}.md`, 'plugins'],
    ['plugins-off/tickets.md', 'plugins-off'],
    ['ask-marcel-plan-2026-12-07.md', 'plan'],
    ['people-state.json', 'record'],
    ['glossary-state.json', 'record'],
    ['people-apart.json', 'record'],
  ] as const)('has %s', (path, part) => {
    expect(partOf(path)).toBe(part);
  });

  it.each([
    'state.json',
    'plugins-approved.json',
    'people-lookups.json',
    'memory/people-state.json',
    'store/Mailbox/a.md',
    'context/a.md',
    'plugins/tool.sh',
    'plugins/deep/a.md',
    'memory',
    'memory/',
    'memory/archive/a.md/b.md',
    'memory/archive/2026-11/deep/a.md',
    'memory/archive/2026-11',
    'memory/other/2026-11/a.md',
    'MEMORY/a.md',
    'other/archive/2026-11/a.md',
    'memory/archive/x2026-11/a.md',
    'memory/archive/2026-11x/a.md',
    'x/memory/a.md',
    'x/ask-marcel-plan-2026-12-07.md',
    'ask-marcel-plan-2026-12-07.md/a',
    'xitems.json',
    'items.jsonx',
    '',
  ])('does not have "%s"', (path) => {
    expect(partOf(path)).toBeUndefined();
  });

  it.each([
    'memory/../plugins-approved.md',
    '../memory/a.md',
    'memory/..',
    'memory/..md/a.md',
    'memory/.md',
    'memory/.hidden.md',
    '/memory/a.md',
    '//server/memory/a.md',
    'C:/memory/a.md',
    'C:memory/a.md',
    String.raw`memory\a.md`,
    String.raw`memory/..\..\a.md`,
    String.raw`plugins/C:\a.md`,
    'plugins/a.md:stream.md',
    'plugins/con.md',
    'plugins/LPT1.x.md',
    'plugins/com1.md',
    'plugins/a?.md',
    'plugins/a*.md',
    'plugins/a|b.md',
    'plugins/a"b.md',
    'plugins/<a>.md',
    'plugins/a\0.md',
    'plugins/a\n.md',
    'plugins/a\u{202E}dm.md',
    'plugins/ a.md',
    `plugins/${'a'.repeat(200)}.md`,
  ])('never takes a name that leads to another place, or that Windows cannot write: %j', (path) => {
    expect(partOf(path)).toBeUndefined();
  });

  it('knows two names that are one file on Windows or a Mac', () => {
    expect(sameNameKey('memory/Notes.md')).toBe(sameNameKey('memory/notes.md'));
    expect(sameNameKey('memory/caf\u{E9}.md')).toBe(sameNameKey('memory/cafe\u{301}.md'));
    expect(sameNameKey('memory/a.md')).not.toBe(sameNameKey('memory/b.md'));
  });
});
