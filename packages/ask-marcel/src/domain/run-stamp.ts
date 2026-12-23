// The name of the folder of a run: its time in UTC to the second, with no `:` (Windows refuses it in a file name).
export const runStamp = (at: Date): string => `${at.toISOString().slice(0, 19).replaceAll(':', '-')}Z`;

// The time that such a name gives, or another text when it is no such name.
export const timeOfStamp = (name: string): string => `${name.slice(0, 13)}:${name.slice(14, 16)}:${name.slice(17)}`;

// The copy of the message index that `changes` read. `done` makes it the snapshot of the run.
export const indexCopyPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/messages.jsonl`;
