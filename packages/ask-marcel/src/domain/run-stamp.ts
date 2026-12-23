// The name of the folder of a run: its time in UTC to the second, with no `:` (Windows refuses it in a file name).
export const runStamp = (at: Date): string => `${at.toISOString().slice(0, 19).replaceAll(':', '-')}Z`;
