import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// How old the copy is that the plan was made from, when its collect asked for mail, calendar, chats and tasks alone.
export type CopyAge = { readonly at: string; readonly restAsOf: string };

// Null after a complete update, or after a collect that did not update the store.
export const copyAgeOf = (collectText: string): CopyAge | null => {
  const { ok, startedAt, restAsOf } = jsonFieldsOf(collectText);
  return ok === true && isTime(startedAt) && isTime(restAsOf) ? { at: startedAt, restAsOf } : null;
};

export const copyAgeLines = (age: CopyAge | null | undefined, zone: string): ReadonlyArray<string> => {
  if (age === null || age === undefined) return [];
  const [now, rest] = [localOf(age.at, zone), localOf(age.restAsOf, zone)];
  const day = rest.day === now.day ? '' : `${rest.day} `;
  return [`- Data as of: ${now.time} for mail, calendar, chats and tasks. All the rest: ${day}${rest.time}`];
};

// With nothing new, no plan is made that shows the age. So the digest gives the words for the owner. `restAsOf`: as the collect
// record has it, and `since`: the end of the last closed run.
export const nothingNewWords = ({ at, since, restAsOf }: CopyAge & { readonly since: string }, zone: string): string => {
  const today = localOf(at, zone).day;
  const timeOf = (time: string): string => {
    const local = localOf(time, zone);
    return local.day === today ? local.time : `${local.day} ${local.time}`;
  };
  const rest = Date.parse(restAsOf) === 0 ? 'can be older' : `is as of ${timeOf(restAsOf)}`;
  return `Tell the owner, in place of "nothing new": nothing new in mail, calendar, chats and tasks since ${timeOf(since)}. All the rest ${rest}.\n`;
};
