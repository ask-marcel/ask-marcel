import type { AskedWrite } from './write-ops.ts';
import { localOf } from './zone-time.ts';

// The plan is written before the batch, so a calendar draft that the batch moves still stands at its old time. Its row
// says where it goes. The new time is the one of the ops file, in the time zone of the mailbox: the plan does not change it.

const TIME = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/;

// The new start of each calendar draft that the run proposes to move, by its event id.
export const newStartsOf = (writes: ReadonlyArray<AskedWrite>): ReadonlyMap<string, string> =>
  new Map(writes.filter(({ command }) => command === 'update-calendar-draft').map(({ options }) => [options['event-id'] ?? '', options['start'] ?? '']));

// The words for the row, or '' when the draft stays where it is, or when the new start is no time.
export const movesToWords = (startUtc: string, newStart: string, zone: string): string => {
  const match = TIME.exec(newStart);
  if (match === null) return '';
  const day = match[1] ?? '';
  const time = match[2] ?? '';
  const now = localOf(startUtc, zone);
  if (Number.isNaN(Date.parse(day)) || (day === now.day && (time === '' || time === now.time))) return '';
  const { weekday } = localOf(`${day}T12:00:00Z`, 'UTC');
  const to = [weekday, day, time].filter((part) => part !== '').join(' ');
  return `after your yes it moves to ${to} in your calendar`;
};
