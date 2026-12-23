const MS_IN_DAY = 86_400_000;

// A calendar day `YYYY-MM-DD` that exists: `2026-02-30`, `2026-13-01` and `2026-11-10T08:00` are not days.
export const isDay = (value: string): boolean => {
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};

// The UTC day `days` days before the time `now`.
export const dayBefore = (now: Date, days: number): string => new Date(now.getTime() - days * MS_IN_DAY).toISOString().slice(0, 10);

// The time `days` days before `now`, in UTC.
export const dayStart = (now: Date, days: number): string => new Date(now.getTime() - days * MS_IN_DAY).toISOString();

// Is the time `at` more than `days` days before `now`?
export const isOlderThan = (at: string, now: Date, days: number): boolean => Date.parse(at) < now.getTime() - days * MS_IN_DAY;
