import type { Release } from './release-name.ts';
import { isNewer, releaseOf } from './release-name.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// What Ask Marcel keeps about new versions, in one small file for each user of the computer. Each day is a day of the user's calendar.
export type UpdateState = {
  // `off`: the owner said "stop checking for updates".
  readonly checks: 'on' | 'off';
  // The day of the last answer of GitHub, and the day of the last try, also of one that failed.
  readonly checkedOn: string | null;
  readonly triedOn: string | null;
  readonly newest: Release | null;
  // The notice of version `told` waits until this day.
  readonly told: Release | null;
  readonly quietUntil: string | null;
  // The owner said "not this version".
  readonly skipped: Release | null;
};

export const NEW_STATE: UpdateState = { checks: 'on', checkedOn: null, triedOn: null, newest: null, told: null, quietUntil: null, skipped: null };

const QUIET_DAYS = 7;
const MS_IN_DAY = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const dayOf = (value: unknown): string | null => (typeof value === 'string' && DAY.test(value) ? value : null);

// The day on the calendar of this computer.
export const localDay = (time: Date): string => [String(time.getFullYear()), String(time.getMonth() + 1).padStart(2, '0'), String(time.getDate()).padStart(2, '0')].join('-');

// A file that is damaged could have held the "stop" of the owner, so it counts as a "stop".
export const stateOf = (text: string): UpdateState => {
  const fields = jsonFieldsOf(text);
  return {
    checks: fields['checks'] === 'on' ? 'on' : 'off',
    checkedOn: dayOf(fields['checkedOn']),
    triedOn: dayOf(fields['triedOn']),
    newest: releaseOf(fields['newest']) ?? null,
    told: releaseOf(fields['told']) ?? null,
    quietUntil: dayOf(fields['quietUntil']),
    skipped: releaseOf(fields['skipped']) ?? null,
  };
};

// One check a day at most, also when the last one failed.
export const isCheckDue = (state: UpdateState, today: string): boolean => state.checks === 'on' && state.triedOn !== today;

export const newerThan = (installed: Release, state: UpdateState): Release | null => (state.newest !== null && isNewer(state.newest, installed) ? state.newest : null);

// A day that is further away than the quiet days comes from a clock that was wrong. It would keep the version quiet for years.
const isQuietOn = (quietUntil: string | null, today: string): boolean => {
  const left = Date.parse(quietUntil ?? '') - Date.parse(today);
  return left > 0 && left <= QUIET_DAYS * MS_IN_DAY;
};

// The version that the owner hears about now, or null: none is newer, the owner said no, or the last notice is too fresh.
export const noticeOf = (state: UpdateState, installed: Release, today: string): Release | null => {
  const newer = newerThan(installed, state);
  if (newer === null || state.checks === 'off' || newer === state.skipped) return null;
  const isQuiet = newer === state.told && isQuietOn(state.quietUntil, today);
  return isQuiet ? null : newer;
};

// The owner heard about this version: seven quiet days, with every answer and with none.
export const toldOf = (state: UpdateState, release: Release, now: Date): UpdateState => {
  const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + QUIET_DAYS);
  return { ...state, told: release, quietUntil: localDay(until) };
};
