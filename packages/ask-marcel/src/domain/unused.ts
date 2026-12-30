import type { Background } from './background.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `last-use.json` in the folder of this user, and in `.marcel` of a work folder with a background update: the last time that somebody used Ask Marcel. The background update of a person who stopped
// using it would go on for ever, and sign in to Microsoft each day. So it switches itself off after 14 days, and only a yes brings it back.
const UNUSED_MS = 1_209_600_000;
const MS_IN_DAY = 86_400_000;

export const lastUseText = (at: string): string => `${JSON.stringify({ at })}\n`;
export const parseLastUse = (text: string): string | undefined => {
  const { at } = jsonFieldsOf(text);
  return isTime(at) ? at : undefined;
};

// The latest good time of all these files. One in the future comes from a clock that was wrong.
export const latestUse = (texts: ReadonlyArray<string>, now: Date): string | undefined =>
  texts
    .flatMap((text) => parseLastUse(text) ?? [])
    .filter((at) => Date.parse(at) <= now.getTime())
    .toSorted((one, other) => Date.parse(one) - Date.parse(other))
    .at(-1);

// The end of the pause day in UTC is never before its start in the zone of the owner.
// A yes in the future comes from a clock that was wrong: it does not count, else the update would go on for years.
const timesOf = ({ since, pausedUntil }: Background, now: Date): ReadonlyArray<number> => [
  ...(Date.parse(since) > now.getTime() ? [] : [Date.parse(since)]),
  ...(pausedUntil === null ? [] : [Date.parse(pausedUntil) + MS_IN_DAY]),
];

// Did nobody use Ask Marcel for 14 days? A yes to the update counts as a use, and a pause counts only after its end: the owner knows the
// day on which the update goes on.
export const isUnused = (lastUse: string, settings: ReadonlyArray<Background>, now: Date): boolean =>
  now.getTime() - Math.max(Date.parse(lastUse), ...settings.flatMap((setting) => timesOf(setting, now))) >= UNUSED_MS;

// What `paths` tells the agent. The owner hears it one time.
export const restedNotice = (day: string): string =>
  `The background update switched itself off on ${day}, because nobody used Ask Marcel for 14 days. When the owner is there, tell him and ask one time: references/background.md, section 3, "It switched itself off".`;
