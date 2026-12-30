import { describe, expect, it } from 'bun:test';
import { stopWords } from './stop-place.ts';

const STOPPED = 'stopped after 2040 seconds';
const at = (minute: number): string => `2026-11-17T09:0${minute}:04.512Z`;

describe('the reason of a stop', () => {
  it('names the source and the item that the sync tool was at last', () => {
    const output = [`start: ${at(0)} mailbox`, `still: ${at(1)} mailbox 3/40, reading message 37 of 275`, 'warn: a line of something else'].join('\r\n');

    expect(stopWords(STOPPED, output)).toBe('stopped after 2040 seconds, while it read your mail, at 3/40, reading message 37 of 275');
  });

  it.each([
    [`start: ${at(1)} calendar`, 'your calendar'],
    [`still: ${at(1)} chats`, 'your chats'],
    [`wait: ${at(1)} todo 60 s, Microsoft is busy or does not answer`, 'your tasks'],
    [`busy: ${at(1)} sources, Microsoft asks for a wait of 3600 s, too long for this run`, 'your sources'],
    [`start: ${at(1)} notebook`, 'the source notebook'],
  ])('names the source with no item: %s', (line, what) => {
    expect(stopWords(STOPPED, `still: ${at(0)} mailbox 3/40\n${line}`)).toBe(`stopped after 2040 seconds, while it read ${what}`);
  });

  it.each([undefined, '', 'no line of the sync tool', `x still: ${at(0)} mailbox 3/40`, 'start: later mailbox', `start: ${at(0)}`])(
    'is only the time with another output: %s',
    (output) => {
      expect(stopWords(STOPPED, output)).toBe(STOPPED);
    }
  );
});
