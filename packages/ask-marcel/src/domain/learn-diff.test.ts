import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { moveFacts } from '../domain/learn-diff.ts';

const copy = (folder: string, direction: IndexedMessage['direction']): IndexedMessage => ({
  key: '<n1@mail>',
  utc: '2026-12-20T09:00:00Z',
  direction,
  from: 'Ann Example',
  subject: 'Note',
  folder,
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/note.md',
  to: [],
  position: '1/1',
});
const MOVE = { key: '<n1@mail>', subject: 'Note', folder: 'Archive' };
const sent = copy('Sent Items', 'sent');

describe('a proposed move of a mail that also has a copy in Sent Items', () => {
  it('is accepted when one copy is in the proposed folder; if not, the fact names the folder of the received copy', () => {
    expect(moveFacts([MOVE], [sent, copy('Archive', 'received')])).toEqual([]);
    expect(moveFacts([MOVE], [sent, copy('Finance', 'received')])).toEqual([{ kind: 'move-changed', key: MOVE.key, subject: 'Note', proposed: 'Archive', now: 'Finance' }]);
    expect(moveFacts([MOVE], [sent]).map((fact) => fact.now)).toEqual(['Sent Items']);
  });

  it('is accepted also when both copies are sent (a mail to himself) and one of them is in the proposed folder', () => {
    for (const copies of [
      [sent, copy('Archive', 'sent')],
      [copy('Archive', 'sent'), sent],
    ])
      expect(moveFacts([MOVE], copies)).toEqual([]);
  });
});
