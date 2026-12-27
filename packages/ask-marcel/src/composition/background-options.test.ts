import { describe, expect, it } from 'bun:test';
import { parseOptions } from './options.ts';

const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(['background', ...argv], 'C:/here');
  if (!parsed.ok) return parsed.error.message.split('\n', 1)[0];
  return parsed.value.command === 'background' ? parsed.value.order : parsed.value;
};

describe('the background command', () => {
  it('gives the state, and works in the workspace like each other command', () => {
    const place = { workspace: 'C:/work', home: 'C:/work/.marcel', store: 'C:/work/.marcel/store', marker: 'C:/work/.marcel/store-sync.json' };

    expect(parseOptions(['background', '--workspace', 'C:/work'], 'C:/here')).toEqual({ ok: true, value: { command: 'background', ...place, order: { kind: 'status' } } });
    expect(read('--tick')).toEqual({ kind: 'tick' });
    expect(read('off')).toEqual({ kind: 'off' });
  });

  it('on takes the three words on the hours, or none', () => {
    expect(read('on', '--days', 'mon-tue', '--from', '07:00', '--to', '17:00')).toEqual({ kind: 'on', hours: { days: ['mon', 'tue'], from: '07:00', to: '17:00' } });
    expect(read('on')).toEqual({ kind: 'on', hours: null });
    expect(read('on', '--days', 'mon-fri')).toBe('background on takes --days, --from and --to together');
    expect(read('on', '--days', 'work', '--from', '07:00', '--to', '17:00')).toBe('background on --days needs days such as mon-fri or mon,wed,fri');
    const wrong = 'background on needs --from and --to as times of one day, such as 07:00 and 17:00';
    for (const [from, to] of [
      ['7:00', '17:00'],
      ['07:00', '17'],
      ['17:00', '07:00'],
      ['07:00', '07:00'],
    ] as const)
      expect(read('on', '--days', 'mon', '--from', from, '--to', to)).toBe(wrong);
  });

  it('pause needs a day', () => {
    expect(read('pause', '--until', '2026-12-14')).toEqual({ kind: 'pause', until: '2026-12-14' });
    const needs = 'background pause needs --until <YYYY-MM-DD>, the day on which it goes on';
    expect([read('pause'), read('pause', '--until', 'monday')]).toEqual([needs, needs]);
  });

  it('refuses a flag of another word, and a word that it does not know', () => {
    expect(read('off', '--until', '2026-12-14')).toBe('background off does not know "--until"');
    expect(read('on', '--tick')).toBe('background on does not know "--tick"');
    expect(read('--days', 'mon')).toBe('background does not know "--days"');
    expect(read('resume')).toBe('background does not know "resume"');
  });
});
