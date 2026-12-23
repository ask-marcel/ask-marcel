import { describe, expect, it } from 'bun:test';
import { agendaRowsOf, isShown, meetingType } from './agenda.ts';

const LINE =
  '{"event_id":"E1","series_id":null,"start":"2026-12-08T08:00:00Z","end":"2026-12-08T08:30:00Z","subject":"Weekly review","my_response":"accepted","cancelled":false,"note":null}';

describe('the agenda of the store', () => {
  it('reads each occurrence; a line that is not one is counted, not used', () => {
    const { rows, badLines } = agendaRowsOf(
      `${LINE}\r\n\nnot json\n{"event_id":"E2","start":"soon","end":"2026-12-08T09:00:00Z"}\n{"event_id":"","start":"2026-12-08T08:00:00Z","end":"2026-12-08T09:00:00Z"}\n{"event_id":"E3","start":"2026-12-08T08:00:00Z","end":"2026-12-08T09:00:00Z"}\n{"event_id":"E4","start":"2026-12-08T10:00:00Z","end":"2026-12-08T11:00:00Z","sensitivity":"private","show_as":"busy"}\n{"event_id":"E5","start":"2026-12-08T10:00:00Z","end":"2026-12-08T11:00:00Z","sensitivity":null,"show_as":null}\n`
    );

    expect(rows).toEqual([
      { eventId: 'E1', start: '2026-12-08T08:00:00Z', end: '2026-12-08T08:30:00Z', subject: 'Weekly review', response: 'accepted', cancelled: false, sensitivity: '' },
      { eventId: 'E3', start: '2026-12-08T08:00:00Z', end: '2026-12-08T09:00:00Z', subject: '', response: '', cancelled: false, sensitivity: '' },
      { eventId: 'E4', start: '2026-12-08T10:00:00Z', end: '2026-12-08T11:00:00Z', subject: '', response: '', cancelled: false, sensitivity: 'private' },
      { eventId: 'E5', start: '2026-12-08T10:00:00Z', end: '2026-12-08T11:00:00Z', subject: '', response: '', cancelled: false, sensitivity: '' },
    ]);
    expect(badLines).toBe(3);
  });

  it('a cancelled meeting or one that the owner declined is not shown', () => {
    const row = agendaRowsOf(LINE).rows.at(0);
    if (row === undefined) throw new Error('no row');

    expect(isShown(row)).toBe(true);
    expect(isShown({ ...row, cancelled: true })).toBe(false);
    expect(isShown({ ...row, response: 'declined' })).toBe(false);
    expect(isShown({ ...row, response: 'tentativelyAccepted' })).toBe(true);
  });

  it('a draft of the run has the prefix "[DRAFT] " with its space; another subject is a meeting', () => {
    const row = agendaRowsOf(LINE).rows.at(0);
    if (row === undefined) throw new Error('no row');

    expect(meetingType({ ...row, subject: '[DRAFT] Prep review' })).toBe('Draft');
    expect(meetingType({ ...row, subject: '[DRAFT]Prep review' })).toBe('Meeting');
    expect(meetingType({ ...row, subject: 'Review of the [DRAFT] ' })).toBe('Meeting');
    expect(meetingType(row)).toBe('Meeting');
  });
});
