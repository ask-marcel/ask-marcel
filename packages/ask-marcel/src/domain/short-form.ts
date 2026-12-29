// The week file with a first page: its title names the day, and the full plan stands under "# Annex".

const TITLE = /^# Plan, (?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{4}-\d{2}-\d{2}\s*$/m;

export const isShortForm = (text: string): boolean => TITLE.test(text);
