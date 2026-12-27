import type { Change } from './changes.ts';
import type { RunState } from './run-state.ts';

// A small fetch reads mail, calendar, chats and tasks alone (`small-fetch.ts`). So after a plan with one, "all before the cursor
// was read" is true for these only. Every other source was read up to the start of the last complete update. The mail comes from
// the message index and never as a file, so it is not in this list.
const SMALL_FOLDERS: ReadonlySet<string> = new Set(['Calendar', 'Chats', 'To Do']);

export const isLeftOut = (change: Change): boolean => change.source === 'file' && !SMALL_FOLDERS.has(change.path.slice(0, change.path.indexOf('/')));

// Up to where the last closed run had read the sources that a small fetch leaves out: never after its cursor.
export const readToOf = ({ cursor, restAsOf = cursor }: RunState): number => Math.min(Date.parse(cursor), Date.parse(restAsOf));
