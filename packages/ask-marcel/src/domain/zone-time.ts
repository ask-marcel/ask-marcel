// The times of the plan. The store and the item file keep UTC; the plan shows each time one time, in one zone.
//
// The zone comes from the "Time zone:" line of the profile when it holds a zone name (an IANA name such as
// Europe/Paris), else from the store (`.sync-settings.json`), else from this computer. A line that is not a zone name
// ("Singapore Standard Time, Singapore, UTC+8") never gives a zone: the header quotes it, so that the owner can correct it.

export type ZoneSource = 'profile' | 'store' | 'computer';
// `note`: the profile line when it was not a zone name, else null.
export type ZoneChoice = { readonly zone: string; readonly source: ZoneSource; readonly note: string | null };
export type LocalTime = { readonly day: string; readonly time: string; readonly weekday: string };

const MS_IN_DAY = 86_400_000;
const MIDNIGHT = '00:00';
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LIST_MARK = /^[\s>*-]+/;

// The value of the first line that starts with "Time zone:" (after a list mark), or undefined.
const profileValue = (profile: string): string | undefined => {
  for (const raw of profile.split('\n')) {
    const line = raw.replace(LIST_MARK, '');
    const colon = line.indexOf(':');
    if (colon !== -1 && line.slice(0, colon).trim().toLowerCase() === 'time zone') return line.slice(colon + 1).trim();
  }
  return undefined;
};

// A name that the clock of this program knows, in the IANA form: `UTC`, or a region and a place.
export const isZoneName = (name: string): boolean => {
  if (name !== 'UTC' && !name.includes('/')) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
};

// The value of the "Time zone:" line, and the zone name at its start (before a comma, a bracket or a full stop).
const profileZone = (profile: string): { readonly zone: string | undefined; readonly note: string | null } => {
  const value = profileValue(profile);
  if (value === undefined) return { zone: undefined, note: null };
  const name = (value.split(/[,(;]/, 1)[0] ?? '').trim().replace(/\.$/, '');
  return isZoneName(name) ? { zone: name, note: null } : { zone: undefined, note: (value.split('. ', 1)[0] ?? value).trim() };
};

// The zone name in the profile, as it stands there. And: has this runtime the clock that compares two zones? Bun has it from
// some version on.
export const zoneNamedIn = (profile: string): string | undefined => profileZone(profile).zone;
export const canCompareZones = (): boolean => typeof Temporal !== 'undefined';

const zonedAt = (at: number, zone: string): Temporal.ZonedDateTime => Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone);

// The zone of the profile under the name that the sync tool knows, or undefined. The sync tool refuses each name that is
// not in the list of its system, and then its update fails. That list holds one name of a renamed zone: Asia/Kolkata on
// Windows and Linux, Asia/Calcutta on a Mac. So take the name from the list. The clock knows which names are one zone.
export const zoneForStore = (profile: string): string | undefined => {
  const { zone } = profileZone(profile);
  if (zone === undefined) return undefined;
  const same = zonedAt(0, zone);
  return Intl.supportedValuesOf('timeZone').find((name) => zonedAt(0, name).equals(same));
};

// True for two names of one zone. A name that this system does not know is the same as itself only.
export const isSameZone = (zone: string, other: string): boolean =>
  zone === other || (canCompareZones() && isZoneName(zone) && isZoneName(other) && zonedAt(0, zone).equals(zonedAt(0, other)));

const DAYS_IN_YEAR = 366;

// True when two zones have another time on one day or more of the year after `now`: with daylight saving, the season counts.
export const isOtherTime = (zone: string, other: string, now: Date): boolean =>
  Array.from({ length: DAYS_IN_YEAR }, (_, day) => now.getTime() + day * MS_IN_DAY).some((at) => zonedAt(at, zone).offsetNanoseconds !== zonedAt(at, other).offsetNanoseconds);

export const chooseZone = (sources: { readonly profile: string; readonly store: string | undefined; readonly computer: string }): ZoneChoice => {
  const fromProfile = profileZone(sources.profile);
  if (fromProfile.zone !== undefined) return { zone: fromProfile.zone, source: 'profile', note: null };
  if (sources.store !== undefined && isZoneName(sources.store)) return { zone: sources.store, source: 'store', note: fromProfile.note };
  return { zone: isZoneName(sources.computer) ? sources.computer : 'UTC', source: 'computer', note: fromProfile.note };
};

const SOURCE_WORDS: Readonly<Record<ZoneSource, string>> = { profile: 'the profile', store: 'the store', computer: 'this computer' };

// The line of the plan header: the zone, where it came from, and the profile line that was not a zone name.
export const zoneLine = (choice: ZoneChoice): string => {
  const quoted = choice.note === null ? '' : `; the profile line "${choice.note}" is not a zone name`;
  return `${choice.zone} (from ${SOURCE_WORDS[choice.source]}${quoted})`;
};

export const localOf = (utc: string, zone: string): LocalTime => {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'long',
  });
  const parts = Object.fromEntries(format.formatToParts(new Date(utc)).map((part) => [part.type, part.value]));
  return { day: `${parts['year']}-${parts['month']}-${parts['day']}`, time: `${parts['hour']}:${parts['minute']}`, weekday: parts['weekday'] ?? '' };
};

// The earliest local time that a clock can show from `utc` on. In autumn the clock goes back, and an hour comes two times.
const [HALF_HOUR, STEPS] = [1_800_000, 7];
export const earliestLocal = (utc: string, zone: string): string =>
  Array.from({ length: STEPS }, (_, step) => localOf(new Date(Date.parse(utc) + step * HALF_HOUR).toISOString(), zone))
    .map(({ day, time }) => `${day} ${time}`)
    .toSorted((one, other) => one.localeCompare(other))[0] ?? '';

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / MS_IN_DAY);

// A meeting as the plan shows it: `HH:MM–HH:MM`, `(+n)` when it ends n days later, and "all day" for whole days.
export const spanOf = (startUtc: string, endUtc: string, zone: string): string => {
  const [start, end] = [localOf(startUtc, zone), localOf(endUtc, zone)];
  const days = daysBetween(start.day, end.day);
  if (start.time === MIDNIGHT && end.time === MIDNIGHT && days > 0) return days > 1 ? `all day (+${days - 1})` : 'all day';
  const later = days > 0 ? ` (+${days})` : '';
  return `${start.time}–${end.time}${later}`;
};

// The Monday of the week of `now`, in the zone: the first day in the name of the week file.
export const weekStartOf = (now: Date, zone: string): string => {
  const today = localOf(now.toISOString(), zone);
  const back = WEEKDAYS.indexOf(today.weekday);
  return new Date(Date.parse(today.day) - back * MS_IN_DAY).toISOString().slice(0, 10);
};

// The weekday of each day from a week before `day` to two weeks after it. An agent looks a weekday up here: a model that
// calculates it is wrong at times.
const [DAYS_BEFORE, DAYS_AFTER] = [7, 14];
export const weekdaysAround = (day: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Array.from({ length: DAYS_BEFORE + 1 + DAYS_AFTER }, (_, at) => {
      const local = localOf(new Date(Date.parse(day) + (at - DAYS_BEFORE) * MS_IN_DAY).toISOString(), 'UTC');
      return [local.day, local.weekday];
    })
  );
