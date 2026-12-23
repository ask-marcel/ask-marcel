import { jsonFieldsOf } from './utilities/json-fields.ts';

// One occurrence of `Calendar/_agenda.jsonl` of ask-marcel-office-sync: the times are UTC.
export type AgendaRow = {
  readonly eventId: string;
  readonly start: string;
  readonly end: string;
  readonly subject: string;
  // `accepted`, `tentativelyAccepted`, `declined`, `organizer`, `none`, or '' when ask-marcel-office-sync gives none.
  readonly response: string;
  readonly cancelled: boolean;
  // `normal`, `personal`, `private`, `confidential`, or '' when ask-marcel-office-sync gives none (null, or an agenda of an older ask-marcel-office-sync).
  readonly sensitivity: string;
};

const isTime = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

const rowOf = (fields: Readonly<Record<string, unknown>>): AgendaRow | undefined => {
  const { event_id: eventId, start, end, subject, my_response: response, cancelled, sensitivity } = fields;
  if (typeof eventId !== 'string' || eventId === '' || !isTime(start) || !isTime(end)) return undefined;
  return { eventId, start, end, subject: textOf(subject), response: textOf(response), cancelled: cancelled === true, sensitivity: textOf(sensitivity) };
};

// The rows of the agenda, and the count of the lines that are not an occurrence.
export const agendaRowsOf = (text: string): { readonly rows: ReadonlyArray<AgendaRow>; readonly badLines: number } => {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  const rows = lines.flatMap((line) => rowOf(jsonFieldsOf(line)) ?? []);
  return { rows, badLines: lines.length - rows.length };
};

// A meeting that the plan shows: not cancelled, and not declined by the owner.
export const isShown = (row: AgendaRow): boolean => !row.cancelled && row.response !== 'declined';

// The calendar draft commands of the skill write a draft event with this subject prefix and no attendee.
const DRAFT_PREFIX = '[DRAFT] ';

// The type of a row in the plan: a draft of the run is not a meeting, as no invitation went out.
export const meetingType = (row: AgendaRow): 'Draft' | 'Meeting' => (row.subject.startsWith(DRAFT_PREFIX) ? 'Draft' : 'Meeting');
