import type { AgendaRow } from './agenda.ts';
import { meetingType } from './agenda.ts';
import type { PlanRow } from './plan-text.ts';

// The run writes a preparation as a calendar draft, and names it again in the plan of the next day. The plan then shows
// one row, the one of the agent: it says what to do. Only the event id says surely that both are one block. Two things can
// share an hour and a word, and a draft that the plan hides is work that the owner never sees.

const isSameTime = (draft: AgendaRow, row: PlanRow): boolean =>
  row.end !== null && Date.parse(row.start) === Date.parse(draft.start) && Date.parse(row.end) === Date.parse(draft.end);

// True when a block of the agent names this calendar draft, and stands at its time.
export const isShownByAgent = (draft: AgendaRow, rows: ReadonlyArray<PlanRow>): boolean =>
  meetingType(draft) === 'Draft' && rows.some((row) => row.eventId === draft.eventId && isSameTime(draft, row));
