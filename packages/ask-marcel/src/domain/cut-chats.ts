import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// Teams can say that there are more chats and give no way to ask for them. An update names this one time only, in a row that is
// no part of the chats, so `.marcel/cut-chats.json` keeps the line until the owner heard it.
const CAUSE = 'Teams said that there are more chats';
const WORDS = 'Teams did not give the list of all your chats. New messages of a chat that is not in the list do not come.';

export const namesCutChats = (text: string): boolean =>
  text.split('\n').some((line) => {
    const { version, source_kind: kind, list, message } = jsonFieldsOf(line);
    return version === 1 && kind === 'chats' && list === 'failed' && typeof message === 'string' && message.startsWith(CAUSE);
  });

type Run = { readonly startedAt: string; readonly pending: string };

const toldOf = (text: string): Told | undefined => (text === '' ? undefined : toldIn(jsonFieldsOf(text)));
const textOf = (told: Told): string => `${JSON.stringify(told)}\n`;

// Must this run tell it? `isFound`: a problem file that was written after the last run names it. Then the text of the file.
export const cutChatsAfter = (before: string, isFound: boolean, { startedAt, pending }: Run): string | undefined => {
  const told = toldOf(before);
  const open = told !== undefined && isDue(told, startedAt, pending) ? told : undefined;
  const next = open ?? (isFound ? { shownIn: null, closed: false } : undefined);
  return next === undefined ? undefined : textOf(asShown(next, startedAt, pending));
};

export const closedCutChats = (before: string, startedAt: string): string => {
  const told = toldIn(jsonFieldsOf(before));
  return textOf(asClosed(told, startedAt));
};

// Does the plan of this run have the line? `changes` marked it.
export const isInPlan = (text: string, startedAt: string): boolean => toldOf(text)?.shownIn === startedAt;

export const cutChatsLine = `- **Not in your copy: some chats.** ${WORDS}`;

export const withCutChats = (digest: string): string => {
  const [title = '', ...rest] = digest.split('\n');
  const plan = 'Do not stop this run as one with nothing new: make the plan.';
  return [title, '', '## Tell the owner: some chats are not in the copy', '', `- ${WORDS}`, '', plan, '', ...rest.slice(1)].join('\n');
};
