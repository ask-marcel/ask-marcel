import type { AskedWrite } from './write-ops.ts';
import type { Told } from './written-lines.ts';
import { localOf } from './zone-time.ts';

// The plan is written before the batch, so a calendar draft that the batch moves still stands at its old time. Its row
// says so. It names no new time: the ops file has it on the clock of the mailbox, and the program does not know that zone. The
// list of the changes, which the owner sees before his yes, gives it. The plan that is made again after the batch says what was done.

const TIME = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/;

// The new start of each calendar draft that the run proposes to move, by its event id.
export const newStartsOf = (writes: ReadonlyArray<AskedWrite>): ReadonlyMap<string, string> =>
  new Map(writes.filter(({ command }) => command === 'update-calendar-draft').map(({ options }) => [options['event-id'] ?? '', options['start'] ?? '']));

// The row still has the time of the last collect.
const WORDS: Readonly<Record<Told, string>> = {
  asked: 'this run asks to change its time, see the list of changes',
  done: 'this run changed its time, see your calendar',
  'not-done': '',
  unsure: 'this run asked to change its time, look at it in your calendar',
};

// The words for the row, or '' when the draft stays where it is, or when the new start is no time.
export const movesToWords = (startUtc: string, newStart: string, zone: string, told: Told = 'asked'): string => {
  const match = TIME.exec(newStart);
  const day = match?.[1] ?? '';
  const time = match?.[2] ?? '';
  const now = localOf(startUtc, zone);
  return Number.isNaN(Date.parse(day)) || (day === now.day && (time === '' || time === now.time)) ? '' : WORDS[told];
};
