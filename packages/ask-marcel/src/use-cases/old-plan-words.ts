import { copiedWords } from '../domain/copied-words.ts';
import type { PlanText } from '../domain/plan-text.ts';
import { parsePlanText } from '../domain/plan-text.ts';
import { timeOfStamp } from '../domain/run-stamp.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { localOf } from '../domain/zone-time.ts';
import type { Files } from './ports/files.ts';

type Earlier = { readonly day: string; readonly text: PlanText };

// The text of the newest run before the day `today` that has one: the text from which the agent starts.
const earlierText = async (files: Files, home: string, zone: string, today: string): Promise<Earlier | undefined> => {
  const runs = await files.listEntries(`${home}/runs`);
  const stamps = (runs.ok ? runs.value : []).map(({ name }) => name).filter((name) => !Number.isNaN(Date.parse(timeOfStamp(name))));
  const newestFirst = stamps.toSorted((one, other) => other.localeCompare(one));
  for (const stamp of newestFirst) {
    const { day } = localOf(timeOfStamp(stamp), zone);
    const text = day < today ? await files.readText(`${home}/runs/${stamp}/plan-text.json`) : undefined;
    const parsed = text?.ok === true ? parsePlanText(text.value) : undefined;
    if (parsed?.ok === true) return { day, text: parsed.value };
  }
  return undefined;
};

// The refusal names this many, so that one correction is mostly enough.
const NAMED = 10;
const problemOf = (words: ReadonlyArray<string>, day: string): string => {
  const more = words.length > NAMED ? `, and ${String(words.length - NAMED)} more` : '';
  return `these words are of the plan of ${day}: ${words.slice(0, NAMED).join(', ')}${more}. Write them new for today, with a date in place of the name of a day, or leave them out. A sentence that is still true can stay: this is asked one time`;
};

// `problem` refuses the text. `words` let it pass, and only the answer names them.
export type OldWords = { readonly problem?: string; readonly words?: ReadonlyArray<string> };
type Run = { readonly folder: string; readonly text: PlanText; readonly zone: string; readonly today: string };

// Only for a run that makes the plan of a new day with no news (`new-day.ts`): each other run writes its text from its news. One refusal for
// each run at most, kept in its folder: a sentence can be true again ("the team meets each Monday"), and it never costs the owner his plan.
export const oldPlanWords = async (files: Files, home: string, { folder, text, zone, today }: Run): Promise<OldWords> => {
  const summary = await files.readText(`${folder}/changes-summary.json`);
  if (!summary.ok || jsonFieldsOf(summary.value)['dueItems'] === undefined) return {};
  const earlier = await earlierText(files, home, zone, today);
  const words = earlier === undefined ? [] : copiedWords(text, earlier.text);
  if (earlier === undefined || words.length === 0) return {};
  const mark = `${folder}/old-words.json`;
  const asked = await files.readText(mark);
  if (asked.ok) return { words };
  const noted = await files.writeText(mark, `${JSON.stringify({ words }, undefined, 2)}\n`);
  return noted.ok ? { problem: problemOf(words, earlier.day) } : { words };
};
