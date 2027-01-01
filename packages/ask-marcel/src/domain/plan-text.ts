import type { CleanUp } from './clean-up.ts';
import { cleanUpOf, isCleanUpForm } from './clean-up.ts';
import type { FirstPage } from './first-page.ts';
import { firstPageOf, isFirstPageForm, nullFieldsIn } from './first-page.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// A block of the day that the agent proposes (a prep, a follow-up, a focus block): its times in UTC or with an offset.
// `eventId`: the calendar draft of an earlier run that is this block.
export type PlanRow = { readonly start: string; readonly end: string | null; readonly type: string; readonly text: string; readonly eventId?: string };

// The free text of the agent for one run of `plan`. Each count, table, time and link of the plan comes from data.
export type PlanText = {
  readonly summary: string;
  readonly needToKnow: ReadonlyArray<string>;
  readonly doneSinceLastPlan: ReadonlyArray<string>;
  readonly learned: ReadonlyArray<string>;
  readonly fyi: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<PlanRow>;
  // A short note for a meeting, by the event id of the agenda: the organizer, what to bring.
  readonly meetingNotes: Readonly<Partial<Record<string, string>>>;
  // The sections that stay free text in this version (the clean-up, the alerts): a title and a Markdown body.
  // `plugin`: the plugin that asked for the section, so that the first page can name it.
  readonly sections: ReadonlyArray<{ readonly title: string; readonly body: string; readonly plugin?: string }>;
  // The files with no access that are new (the skill compares them with its memory), or null.
  readonly noAccessNew: number | null;
  // The mail clean-up as threads (`plan` checks them), or null when the agent gave none.
  readonly cleanUp: CleanUp | null;
  // The rows of the first page, when the agent chose them (`first-page.ts`). Without them, the program chooses by date.
  readonly firstPage?: FirstPage;
};

type Fields = Readonly<Record<string, unknown>>;

const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isTextList = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((one) => typeof one === 'string');
const isRecordOf = (value: unknown, check: (one: unknown) => boolean): boolean =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every((one) => check(one));

const isEndOf = (value: unknown): boolean => value === undefined || value === null || isTime(value);
const isIdOf = (value: unknown): boolean => value === undefined || typeof value === 'string';
const isRow = (value: unknown): boolean => {
  const row = (typeof value === 'object' && value !== null ? value : {}) as Fields;
  return isTime(row['start']) && isEndOf(row['end']) && typeof row['type'] === 'string' && typeof row['text'] === 'string' && isIdOf(row['eventId']);
};
const isSection = (value: unknown): boolean => {
  const section = (typeof value === 'object' && value !== null ? value : {}) as Fields;
  return typeof section['title'] === 'string' && section['title'].trim() !== '' && typeof section['body'] === 'string' && isIdOf(section['plugin']);
};

// Each field and its check: a missing list is empty, but a field of the wrong form refuses the file.
const CHECKS: ReadonlyArray<readonly [string, (value: unknown) => boolean, string]> = [
  ['summary', (value) => typeof value === 'string', 'a text'],
  ['needToKnow', isTextList, 'a list of texts'],
  ['doneSinceLastPlan', isTextList, 'a list of texts'],
  ['learned', isTextList, 'a list of texts'],
  ['fyi', isTextList, 'a list of texts'],
  ['rows', (value) => Array.isArray(value) && value.every((row) => isRow(row)), 'a list of rows with start, type and text (end is optional)'],
  ['meetingNotes', (value) => isRecordOf(value, (one) => typeof one === 'string'), 'an object of texts by event id'],
  ['sections', (value) => Array.isArray(value) && value.every((section) => isSection(section)), 'a list of sections with title and body'],
  ['noAccessNew', (value) => value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0), 'a whole number or null'],
  ['cleanUp', (value) => value === null || isCleanUpForm(value), 'an object with moves, stay and otherMoves that name each thread, with no count (plan-commands.md)'],
  ['firstPage', (value) => isFirstPageForm(value), 'an object with now, decide, notes and team, and in each row only the fields of plan-commands.md'],
];

// The JSON object of the text, or undefined for a text that is not JSON, or JSON that is not an object.
const objectOf = (text: string): Fields | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return isRecordOf(value, () => true) ? (value as Fields) : undefined;
  } catch {
    return undefined;
  }
};

const DEFAULTS: PlanText = { summary: '', needToKnow: [], doneSinceLastPlan: [], learned: [], fyi: [], rows: [], meetingNotes: {}, sections: [], noAccessNew: null, cleanUp: null };

export const parsePlanText = (text: string): Result<PlanText, { readonly message: string }> => {
  const fields = objectOf(text);
  if (fields === undefined) return err({ message: 'the text file is not a JSON object' });
  for (const [name, check, form] of CHECKS) {
    if (fields[name] === undefined || check(fields[name])) continue;
    const nulls = name === 'firstPage' ? nullFieldsIn(fields[name]) : undefined;
    return err({ message: nulls === undefined ? `${name} must be ${form}` : `${name}: ${nulls}` });
  }
  const given = Object.fromEntries(CHECKS.map(([name]) => [name, fields[name]]).filter(([, value]) => value !== undefined));
  const parsed = { ...DEFAULTS, ...given } as PlanText;
  // A row with no end is a point in time: its end is null, never missing.
  const cleanUp = parsed.cleanUp === null ? null : cleanUpOf(parsed.cleanUp);
  return ok({
    ...parsed,
    rows: parsed.rows.map((row) => ({ ...row, end: row.end ?? null })),
    cleanUp,
    ...(given['firstPage'] !== undefined && { firstPage: firstPageOf(given['firstPage']) }),
  });
};
