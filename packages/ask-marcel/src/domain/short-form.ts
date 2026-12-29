// The week file with a first page: its title names the day, and the full plan stands under "# Annex". Only the
// first line counts: the owner can have the same words in his notes.

const TITLE = /^# Plan, (?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{4}-\d{2}-\d{2}[ \t\r]*(?:\n|$)/;

export const isShortForm = (text: string): boolean => TITLE.test(text);
