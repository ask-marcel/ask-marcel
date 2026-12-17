import { describe, expect, it } from 'bun:test';
import { parsePlanText } from './plan-text.ts';

const EMPTY = { summary: '', needToKnow: [], doneSinceLastPlan: [], learned: [], fyi: [], rows: [], meetingNotes: {}, sections: [], noAccessNew: null, cleanUp: null };

describe('the text of the agent for the plan', () => {
  it('a missing field is empty; a given field comes back as it was', () => {
    const text = {
      summary: 'A day of reviews.',
      needToKnow: ['A deadline'],
      rows: [
        { start: '2026-12-08T07:30:00Z', type: 'Prep', text: 'read the figures' },
        { start: '2026-12-08T09:00:00+08:00', end: null, type: 'Focus', text: 'the report' },
      ],
      meetingNotes: { E1: 'organizer: Sender One' },
      sections: [{ title: 'Clean-up', body: 'Nothing to move.' }],
      noAccessNew: 0,
    };

    expect(parsePlanText('{}')).toEqual({ ok: true, value: EMPTY });
    const rows = [{ ...text.rows[0], end: null }, text.rows[1]];
    expect(parsePlanText(JSON.stringify(text)) as unknown).toEqual({ ok: true, value: { ...EMPTY, ...text, rows } });
  });

  it('one field of the wrong form refuses the whole file and names the field', () => {
    const refused = (fields: Record<string, unknown>): unknown => parsePlanText(JSON.stringify(fields));

    expect(parsePlanText('[1]')).toEqual({ ok: false, error: { message: 'the text file is not a JSON object' } });
    expect(parsePlanText('not json')).toEqual({ ok: false, error: { message: 'the text file is not a JSON object' } });
    expect(refused({ summary: 3 })).toEqual({ ok: false, error: { message: 'summary must be a text' } });
    expect(refused({ learned: ['a', 2] })).toEqual({ ok: false, error: { message: 'learned must be a list of texts' } });
    expect(refused({ rows: [{ start: 'soon', type: 'Prep', text: 'x' }] })).toEqual({
      ok: false,
      error: { message: 'rows must be a list of rows with start, type and text (end is optional)' },
    });
    expect(refused({ rows: [{ start: '2026-12-08T07:30:00Z', end: 'later', type: 'Prep', text: 'x' }] })).toEqual({
      ok: false,
      error: { message: 'rows must be a list of rows with start, type and text (end is optional)' },
    });
    expect(refused({ rows: ['a row'] })).toEqual({ ok: false, error: { message: 'rows must be a list of rows with start, type and text (end is optional)' } });
    expect(refused({ meetingNotes: { E1: 3 } })).toEqual({ ok: false, error: { message: 'meetingNotes must be an object of texts by event id' } });
    expect(refused({ meetingNotes: ['a'] })).toEqual({ ok: false, error: { message: 'meetingNotes must be an object of texts by event id' } });
    expect(refused({ sections: [{ title: ' ', body: 'x' }] })).toEqual({ ok: false, error: { message: 'sections must be a list of sections with title and body' } });
    expect(refused({ noAccessNew: -1 })).toEqual({ ok: false, error: { message: 'noAccessNew must be a whole number or null' } });
    const rowRule = 'rows must be a list of rows with start, type and text (end is optional)';
    const good = { start: '2026-12-08T07:30:00Z', type: 'Prep', text: 'x' };
    for (const rows of [[{ ...good, start: 0 }], [good, { ...good, type: 3 }], [{ ...good, text: undefined }], [{ ...good, end: 5 }], [null]]) {
      expect([rows, refused({ rows })]).toEqual([rows, { ok: false, error: { message: rowRule } }]);
    }
    for (const sections of [[{ title: 3, body: 'x' }], [{ title: 'A', body: 'x' }, { title: 'B' }], ['a section']]) {
      expect([sections, refused({ sections })]).toEqual([sections, { ok: false, error: { message: 'sections must be a list of sections with title and body' } }]);
    }
    for (const name of ['needToKnow', 'doneSinceLastPlan', 'fyi'])
      expect(refused({ [name]: 'a text' })).toEqual({ ok: false, error: { message: `${name} must be a list of texts` } });
    expect(refused({ meetingNotes: null })).toEqual({ ok: false, error: { message: 'meetingNotes must be an object of texts by event id' } });
    expect(refused({ meetingNotes: 'notes' })).toEqual({ ok: false, error: { message: 'meetingNotes must be an object of texts by event id' } });
    expect(refused({ noAccessNew: '1' })).toEqual({ ok: false, error: { message: 'noAccessNew must be a whole number or null' } });
    expect(parsePlanText('{"noAccessNew": null, "summary": "x"}')).toEqual({ ok: true, value: { ...EMPTY, summary: 'x' } });
    expect(refused({ noAccessNew: 1.5 })).toEqual({ ok: false, error: { message: 'noAccessNew must be a whole number or null' } });
  });

  it('the clean-up counts come back with each list; null or no field gives null; a wrong form refuses', () => {
    const cleanUp = {
      moves: [{ thread: 'Mailbox/a.md', folder: 'Waiting', rule: null, summary: 'The supplier must answer.' }],
      stay: [{ reason: 'not sure', threads: ['Mailbox/b.md'] }],
    };

    expect(parsePlanText(JSON.stringify({ cleanUp }))).toEqual({ ok: true, value: { ...EMPTY, cleanUp: { ...cleanUp, otherMoves: [] } } });
    expect(parsePlanText('{"cleanUp": null}')).toEqual({ ok: true, value: EMPTY });
    expect(parsePlanText(JSON.stringify({ cleanUp: { inbox: 2, moves: [{ folder: 'Waiting', count: 2 }] } }))).toEqual({
      ok: false,
      error: { message: 'cleanUp must be an object with moves, stay and otherMoves that name each thread, with no count (plan-commands.md)' },
    });
  });
});
