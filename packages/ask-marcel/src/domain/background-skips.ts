import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/background-skips.json`: the starts of the last day that were due and did no update. Without it, the owner sees a gap of two hours
// and no reason. It holds only times and one of these words.
export const SKIPS = {
  'plan-open': 'a plan was being made, or a run ended without `done`: the update waits two hours after its collect',
  'needs-owner': 'the sign-in needs you, and the update does not ask again each half hour',
  busy: 'another update or collect was at work',
} as const;
export type SkipReason = keyof typeof SKIPS;
const REASONS = Object.keys(SKIPS) as ReadonlyArray<SkipReason>;
const KNOWN: ReadonlySet<unknown> = new Set(REASONS);
export type Skip = { readonly at: string; readonly result: SkipReason };

const MS_IN_DAY = 86_400_000;

export const isSkip = (result: unknown): result is SkipReason => KNOWN.has(result);

const isOfLastDay = (value: unknown, now: Date): value is Skip => {
  const { at, result } = new Object(value) as Readonly<Record<string, unknown>>;
  if (!isTime(at) || !isSkip(result)) return false;
  const age = now.getTime() - Date.parse(at);
  return age >= 0 && age < MS_IN_DAY;
};

export const parseSkips = (text: string, now: Date): ReadonlyArray<Skip> => {
  const { skips } = jsonFieldsOf(text);
  return Array.isArray(skips) ? skips.filter((value) => isOfLastDay(value, now)) : [];
};

export const skipsText = (skips: ReadonlyArray<Skip>): string => `${JSON.stringify({ skips })}\n`;

export type SkippedStarts = { readonly count: number; readonly last: string; readonly reason: string };

// One entry for each reason, for the answer of `background`.
export const skippedOf = (skips: ReadonlyArray<Skip>): ReadonlyArray<SkippedStarts> =>
  REASONS.flatMap((reason) => {
    const times = skips.filter(({ result }) => result === reason).map(({ at }) => at);
    const last = times.at(-1);
    return last === undefined ? [] : { count: times.length, last, reason: SKIPS[reason] };
  });
