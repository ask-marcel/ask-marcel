import { describe, expect, it } from 'bun:test';
import { chooseZone, localOf, spanOf, weekStartOf, zoneLine } from './zone-time.ts';

// The real form of the line in a profile: a Windows name, a city and an offset, which is not a zone name.
const WINDOWS_LINE = '- Time zone: Singapore Standard Time, Singapore, UTC+8 (owner, 2026-12-03). Use it for all plan times.';

const zoneOf = (profile: string): string => chooseZone({ profile, store: 'Asia/Singapore', computer: 'UTC' }).zone;

describe('the time zone of the plan', () => {
  it('a zone name in the profile wins, also with a note after it', () => {
    expect(chooseZone({ profile: '## Time\n- Time zone: Europe/Paris (owner, 2026-12-01)\n', store: 'Asia/Singapore', computer: 'UTC' })).toEqual({
      zone: 'Europe/Paris',
      source: 'profile',
      note: null,
    });
    expect(chooseZone({ profile: 'Time zone: UTC.', store: undefined, computer: 'Asia/Singapore' })).toEqual({ zone: 'UTC', source: 'profile', note: null });
  });

  it('a profile line that is not a zone name never gives a zone: the store gives it, and the note quotes the line', () => {
    const choice = chooseZone({ profile: `## Time\n${WINDOWS_LINE}\n`, store: 'Asia/Singapore', computer: 'Europe/Paris' });

    expect(choice).toEqual({ zone: 'Asia/Singapore', source: 'store', note: 'Singapore Standard Time, Singapore, UTC+8 (owner, 2026-12-03)' });
    expect(zoneLine(choice)).toBe('Asia/Singapore (from the store; the profile line "Singapore Standard Time, Singapore, UTC+8 (owner, 2026-12-03)" is not a zone name)');
  });

  it('with no zone in the profile or in the store, the zone of this computer; a name that no clock knows is never used', () => {
    expect(chooseZone({ profile: '## Owner\n- Name: Test Owner\n', store: undefined, computer: 'America/New_York' })).toEqual({
      zone: 'America/New_York',
      source: 'computer',
      note: null,
    });
    expect(chooseZone({ profile: 'Time zone: Singapore', store: 'Not/AZone', computer: 'Not/AZone' })).toEqual({ zone: 'UTC', source: 'computer', note: 'Singapore' });
    expect(zoneLine({ zone: 'America/New_York', source: 'computer', note: null })).toBe('America/New_York (from this computer)');
    expect(zoneLine({ zone: 'Europe/Paris', source: 'profile', note: null })).toBe('Europe/Paris (from the profile)');
  });

  it('a UTC time shows as the day and the time of the zone, one time', () => {
    expect(localOf('2026-12-08T08:00:00Z', 'Asia/Singapore')).toEqual({ day: '2026-12-08', time: '16:00', weekday: 'Tuesday' });
    expect(localOf('2026-12-08T20:30:00Z', 'Asia/Singapore')).toEqual({ day: '2026-12-09', time: '04:30', weekday: 'Wednesday' });
    expect(localOf('2026-07-01T08:00:00Z', 'Europe/Paris')).toEqual({ day: '2026-07-01', time: '10:00', weekday: 'Wednesday' });
    expect(localOf('2026-12-01T08:00:00Z', 'Europe/Paris')).toEqual({ day: '2026-12-01', time: '09:00', weekday: 'Tuesday' });
  });

  it('a meeting shows its start and end in the zone; one that crosses midnight says (+1); a day of 24 hours from midnight is all day', () => {
    expect(spanOf('2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', 'Asia/Singapore')).toBe('16:00–16:30');
    expect(spanOf('2026-12-08T15:30:00Z', '2026-12-08T16:30:00Z', 'Asia/Singapore')).toBe('23:30–00:30 (+1)');
    expect(spanOf('2026-12-07T16:00:00Z', '2026-12-08T16:00:00Z', 'Asia/Singapore')).toBe('all day');
    expect(spanOf('2026-12-07T16:00:00Z', '2026-12-09T16:00:00Z', 'Asia/Singapore')).toBe('all day (+1)');
  });

  it('the "Time zone:" line: after any list mark, with spaces before the colon, and never a line with no colon or a name with no region', () => {
    expect(zoneOf('  - Time zone: Europe/Paris')).toBe('Europe/Paris');
    expect(zoneOf('* > Time zone : Europe/Paris')).toBe('Europe/Paris');
    expect(zoneOf('Time zonee\nTime zone: Europe/Paris')).toBe('Europe/Paris');
    expect(zoneOf('Time zone: EST')).toBe('Asia/Singapore');
  });

  it('a meeting that starts or ends at midnight but is not whole days shows its times', () => {
    expect(spanOf('2026-12-08T14:00:00Z', '2026-12-08T16:00:00Z', 'Asia/Singapore')).toBe('22:00–00:00 (+1)');
    expect(spanOf('2026-12-07T16:00:00Z', '2026-12-09T02:00:00Z', 'Asia/Singapore')).toBe('00:00–10:00 (+1)');
    expect(spanOf('2026-12-07T16:00:00Z', '2026-12-07T16:00:00Z', 'Asia/Singapore')).toBe('00:00–00:00');
  });

  it('the week of the plan starts on the Monday of the zone', () => {
    for (const day of ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'])
      expect(weekStartOf(new Date(`${day}T04:00:00Z`), 'Asia/Singapore')).toBe('2026-12-07');
    expect(weekStartOf(new Date('2026-12-08T02:00:00Z'), 'Asia/Singapore')).toBe('2026-12-07');
    expect(weekStartOf(new Date('2026-12-06T17:00:00Z'), 'Asia/Singapore')).toBe('2026-12-07');
    expect(weekStartOf(new Date('2026-12-06T17:00:00Z'), 'Europe/Paris')).toBe('2026-11-30');
  });
});
