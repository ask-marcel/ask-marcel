import type { Background } from './background.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `last-use.json` in the folder of this user: the last time that somebody used Ask Marcel. The background update of a person who stopped
// using it would go on for ever, and sign in to Microsoft each day. So it switches itself off after 14 days, and only a yes brings it back.
const UNUSED_MS = 1_209_600_000;
const MS_IN_DAY = 86_400_000;

export const lastUseText = (at: string): string => `${JSON.stringify({ at })}\n`;
export const parseLastUse = (text: string): string | undefined => {
  const { at } = jsonFieldsOf(text);
  return isTime(at) ? at : undefined;
};

// The end of the pause day in UTC is never before its start in the zone of the owner.
const timesOf = ({ since, pausedUntil }: Background): ReadonlyArray<number> => [Date.parse(since), ...(pausedUntil === null ? [] : [Date.parse(pausedUntil) + MS_IN_DAY])];

// Did nobody use Ask Marcel for 14 days? A yes to the update counts as a use, and a pause counts only after its end: the owner knows the
// day on which the update goes on. With no time of a use, nobody can say it.
export const isUnused = (lastUse: string | undefined, settings: ReadonlyArray<Background>, now: Date): boolean =>
  lastUse !== undefined && now.getTime() - Math.max(Date.parse(lastUse), ...settings.flatMap((setting) => timesOf(setting))) >= UNUSED_MS;

// What `paths` tells the agent. The owner hears it one time.
export const restedNotice = (day: string): string =>
  `The background update switched itself off on ${day}, because nobody used Ask Marcel for 14 days. When the owner is there, tell him and ask one time: references/background.md, section 3, "It switched itself off".`;
