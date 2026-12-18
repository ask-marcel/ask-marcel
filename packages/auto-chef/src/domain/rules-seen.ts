import { jsonFieldsOf } from './utilities/json-fields.ts';

// When each skip rule of the owner was first seen, and when it last skipped an item: `state/reading-rules-seen.json`.
// A rule that skipped nothing for 30 days is a warning in the plan. The rule stays: only the owner removes it.

export type RuleSeen = { readonly firstSeen: string; readonly lastHit: string | null };

export const QUIET_DAYS = 30;
const DAY = 86_400_000;

export const rulesSeenOf = (text: string): ReadonlyMap<string, RuleSeen> =>
  new Map(
    Object.entries(jsonFieldsOf(text)).flatMap(([rule, value]) => {
      const fields = jsonFieldsOf(JSON.stringify(value));
      if (typeof fields['firstSeen'] !== 'string') return [];
      return [[rule, { firstSeen: fields['firstSeen'], lastHit: typeof fields['lastHit'] === 'string' ? fields['lastHit'] : null }] as const];
    })
  );

// The record after a close: each rule of the run, with its first time and its last hit. A rule that is gone is gone.
export const nextRulesSeen = (seen: ReadonlyMap<string, RuleSeen>, rules: ReadonlyArray<{ readonly rule: string; readonly count: number }>, at: string): string => {
  const next = Object.fromEntries(
    rules.map(({ rule, count }) => {
      const old = seen.get(rule);
      return [rule, { firstSeen: old?.firstSeen ?? at, lastHit: count > 0 ? at : (old?.lastHit ?? null) }];
    })
  );
  return `${JSON.stringify(next, null, 2)}\n`;
};

// The rules of the run that skipped nothing in the last 30 days (counted from their first time when they never did).
export const quietRules = (seen: ReadonlyMap<string, RuleSeen>, rules: ReadonlyArray<string>, now: Date): ReadonlyArray<string> =>
  rules.filter((rule) => {
    const one = seen.get(rule);
    return one !== undefined && now.getTime() - Date.parse(one.lastHit ?? one.firstSeen) > QUIET_DAYS * DAY;
  });
