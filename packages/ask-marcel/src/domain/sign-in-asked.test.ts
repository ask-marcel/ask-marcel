import { describe, expect, it } from 'bun:test';
import { endOfStatus, isSignedInSince, parseSignInAsked, signInAskedText } from './sign-in-asked.ts';

const [AT, END, NEXT] = ['2026-12-07T09:00:00.000Z', '2026-12-07T10:00:00.000Z', '2026-12-08T09:30:00.000Z'];

describe('the note that Microsoft asked for the person', () => {
  it('comes back as it was written, also with an end that is not known', () => {
    for (const asked of [
      { at: AT, endsAt: END },
      { at: AT, endsAt: null },
    ])
      expect(parseSignInAsked(signInAskedText(asked))).toEqual(asked);
    expect(signInAskedText({ at: AT, endsAt: null })).toEndWith('}\n');
  });

  it('that is damaged is no note, and a damaged end is not known', () => {
    expect(parseSignInAsked('{"at":')).toBeUndefined();
    expect(parseSignInAsked('{"at":"soon"}')).toBeUndefined();
    expect(parseSignInAsked(JSON.stringify({ at: AT, endsAt: 'soon' }))).toEqual({ at: AT, endsAt: null });
  });

  it('ends with a sign-in that has another end, and with nothing else', () => {
    expect(isSignedInSince({ at: AT, endsAt: END }, NEXT)).toBe(true);
    expect(isSignedInSince({ at: AT, endsAt: null }, NEXT)).toBe(true);
    expect(isSignedInSince({ at: AT, endsAt: END }, END)).toBe(false);
    expect(isSignedInSince({ at: AT, endsAt: END }, null)).toBe(false);
  });
});

it('the end of the sign-in is in the status of the auth tool, or it is not known', () => {
  expect(endOfStatus(JSON.stringify({ ok: true, data: { session: { endsAt: END, endsInSeconds: 3600 } } }))).toBe(END);
  expect(endOfStatus(JSON.stringify({ ok: true, data: { session: { reason: 'not known' } } }))).toBeNull();
  expect(endOfStatus(JSON.stringify({ ok: false, errorCode: 'not_authenticated' }))).toBeNull();
  expect(endOfStatus('a crash')).toBeNull();
});
