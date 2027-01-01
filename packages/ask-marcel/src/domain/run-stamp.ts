// The name of the folder of a run: its time in UTC to the second, with no `:` (Windows refuses it in a file name).
export const runStamp = (at: Date): string => `${at.toISOString().slice(0, 19).replaceAll(':', '-')}Z`;

const RUN_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;
export const isRunStamp = (name: string): boolean => RUN_STAMP.test(name);

// The time that such a name gives, or another text when it is no such name.
export const timeOfStamp = (name: string): string => `${name.slice(0, 13)}:${name.slice(14, 16)}:${name.slice(17)}`;

// The copy of the message index that `changes` read. `done` makes it the snapshot of the run.
export const indexCopyPath = (home: string, stamp: string): string => `${home}/runs/${stamp}/messages.jsonl`;
