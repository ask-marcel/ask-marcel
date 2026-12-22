import { describe, expect, it } from 'bun:test';
import { versionAt } from './version-at.ts';

const CURSOR = Date.parse('2026-12-17T08:10:00Z');
const NOTE = 'Chats/Project team/2026-12-17.md';

describe('the version of a note at the cursor', () => {
  it('is the note itself when it did not change after the cursor', () => {
    expect(versionAt(NOTE, [{ path: NOTE, modifiedAt: '2026-12-17T08:10:00Z' }], CURSOR)).toEqual({ kind: 'note' });
  });

  it('is the newest archived copy at or before the cursor, in any day folder of the archive', () => {
    const files = [
      { path: NOTE, modifiedAt: '2026-12-18T07:00:00Z' },
      { path: `_archive/2026-12-17/${NOTE}`, modifiedAt: '2026-12-17T06:00:00Z' },
      { path: `_archive/2026-12-17-2/${NOTE}`, modifiedAt: '2026-12-17T08:00:00Z' },
      { path: `_archive/2026-12-18/${NOTE}`, modifiedAt: '2026-12-17T12:00:00Z' },
      { path: '_archive/2026-12-17/Chats/Other/2026-12-17.md', modifiedAt: '2026-12-17T08:05:00Z' },
    ];

    expect(versionAt(NOTE, files, CURSOR)).toEqual({ kind: 'archive', path: `_archive/2026-12-17-2/${NOTE}` });
  });

  it('is none for a new note, or when each archived copy is newer than the cursor', () => {
    expect(versionAt(NOTE, [{ path: NOTE, modifiedAt: '2026-12-18T07:00:00Z' }], CURSOR)).toEqual({ kind: 'none' });
    expect(versionAt(NOTE, [{ path: `_archive/2026-12-18/${NOTE}`, modifiedAt: '2026-12-17T09:00:00Z' }], CURSOR)).toEqual({ kind: 'none' });
    expect(versionAt(NOTE, [{ path: `_archive/notaday/${NOTE}`, modifiedAt: '2026-12-17T07:00:00Z' }], CURSOR)).toEqual({ kind: 'none' });
  });
});

describe('the archived copies of a note', () => {
  it('count a copy of the cursor time, and a day folder with a number of two digits', () => {
    const files = [
      { path: NOTE, modifiedAt: '2026-12-18T07:00:00Z' },
      { path: `_archive/2026-12-17-12/${NOTE}`, modifiedAt: '2026-12-17T08:10:00Z' },
    ];

    expect(versionAt(NOTE, files, CURSOR)).toEqual({ kind: 'archive', path: `_archive/2026-12-17-12/${NOTE}` });
  });

  it('are only in the archive folder at the top of the store', () => {
    expect(versionAt(NOTE, [{ path: `Old/_archive/2026-12-17/${NOTE}`, modifiedAt: '2026-12-17T07:00:00Z' }], CURSOR)).toEqual({ kind: 'none' });
  });
});
