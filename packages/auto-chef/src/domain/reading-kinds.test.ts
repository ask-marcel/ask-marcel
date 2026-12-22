import { describe, expect, it } from 'bun:test';
import { isReadingKind, kindOfNote } from './reading-kinds.ts';

describe('the kind of a note of the store', () => {
  it('comes from the top folder of its path', () => {
    const paths = [
      'Group inboxes/Sales/threads/2026-12-18-0a1b2c3d4e-offer/offer.md',
      'Chats/Project team/2026-12-18.md',
      'Teams/Team A/General/2026-12-18 08-00 Post.md',
      'Calendar/2026-12-18/Weekly.md',
      'To Do/Tasks/Call back.md',
      'Planner/Plan A/Card.md',
      'SharePoint sites/Site A/Documents/Offer.md',
      'Loop workspaces/Space/Page.md',
      'OneDrive/Documents/Budget.md',
      'OneNote/Notebook/Section/Page.md',
      'SharePoint lists/Site A/List/Row.md',
      'People/Someone.md',
      'Note.md',
    ];

    expect(paths.map((path) => kindOfNote(path))).toEqual([
      'group-mail',
      'chat',
      'channel',
      'calendar',
      'task',
      'task',
      'document',
      'document',
      'document',
      'document',
      'document',
      'other',
      'other',
    ]);
  });

  it('knows only its own kind names', () => {
    expect(['mail', 'document', 'other', 'mails', ''].map((name) => isReadingKind(name))).toEqual([true, true, true, false, false]);
  });
});
