import type { AgendaRow } from './agenda.ts';
import { meetingType } from './agenda.ts';
import type { PlanRow } from './plan-text.ts';

// The run writes a preparation as a calendar draft, and names it again in the plan of the next day. The plan then shows
// one row, the one of the agent: it says what to do. Two things can share an hour, so the time alone never hides a draft.

// The subject that the skill gives to a block of a private meeting. It names nothing, so the time is enough.
const NAMELESS = '[DRAFT] Preparation';
const WORD = /[\p{L}\p{N}]+/gu;
const IN_BRACKETS = /\([^()]*\)/g;
// "[DRAFT] Prep: ", "[DRAFT] Actions: ": the sort of the block, in any language.
const SORT_OF_DRAFT = /^\[DRAFT\] (?:[^:]*:)?/;
// "**Prep** Budget talk": the sort of the block of the agent, then its name. With no bold sort, the name is not known.
const NAME_OF_ROW = /^\s*\*\*[^*]*\*\*(.*)$/;

const wordsOf = (text: string): ReadonlySet<string> => new Set(text.replaceAll(IN_BRACKETS, ' ').toLowerCase().match(WORD));
const holds = (all: ReadonlySet<string>, some: ReadonlySet<string>): boolean => some.size > 0 && some.isSubsetOf(all);

const isSameName = (subject: string, row: PlanRow): boolean => {
  if (subject.trim() === NAMELESS) return true;
  const name = wordsOf(subject.replace(SORT_OF_DRAFT, ''));
  return holds(wordsOf(`${row.type} ${row.text}`), name) || holds(wordsOf(subject), wordsOf(NAME_OF_ROW.exec(row.type)?.[1] ?? ''));
};

const isSameTime = (draft: AgendaRow, row: PlanRow): boolean =>
  row.end !== null && Date.parse(row.start) === Date.parse(draft.start) && Date.parse(row.end) === Date.parse(draft.end);

// True when a block of the agent is this calendar draft: the same start and end, and the same name.
export const isShownByAgent = (draft: AgendaRow, rows: ReadonlyArray<PlanRow>): boolean =>
  meetingType(draft) === 'Draft' && rows.some((row) => isSameTime(draft, row) && isSameName(draft.subject, row));
