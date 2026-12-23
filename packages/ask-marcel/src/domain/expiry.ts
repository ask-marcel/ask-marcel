import { timeOfStamp } from './run-stamp.ts';
import { isOlderThan } from './calendar-day.ts';

const MONTHS_KEPT = 12;
const MONTHS_IN_YEAR = 12;

// A run folder (`2026-11-17T08-00-00Z`) more than `days` days old. Another name gives no time, so the folder stays.
export const isExpiredRun = (name: string, now: Date, days: number): boolean => isOlderThan(timeOfStamp(name), now, days);

const monthIndex = (at: Date): number => at.getUTCFullYear() * MONTHS_IN_YEAR + at.getUTCMonth();

// An archive month (`2025-10`) more than 12 months before the month of `now`. Another name gives no month, so the folder stays.
export const isExpiredMonth = (name: string, now: Date): boolean => monthIndex(now) - monthIndex(new Date(`${name}-01T00:00:00Z`)) > MONTHS_KEPT;
