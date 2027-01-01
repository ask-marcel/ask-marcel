import { OLD_PLAN } from './old-names.ts';
import { isShortForm } from './short-form.ts';

// The parts of the old week file that a new run keeps: the "Made" stamp, the days before today, and the notes of
// the owner. All else in the file is a view of the data, and the run writes it again.

export type PlanParts = { readonly made: string | null; readonly pastDays: ReadonlyArray<string>; readonly notes: string | null };

// The owner types in this file, so the heading of his notes can lose its form: another case, a space, a colon, another
// level, or a shorter name. The exact heading wins, then the first full name at level 1 or 2 outside a code block: all
// below it stays. With none, the last full name counts, at any level and also in a code block: a block that the owner
// did not close would hide his notes, and they would be lost. A shorter name counts only when the full one is not there,
// at level 1 or 2 and outside a code block, and then the last one: the notes are the last section of the file.
const NOTES_HEADING = '## Your notes';
const HEADING = /^#{1,6}\s(.*)$/;
const TOP_HEADING = /^#{1,2}\s/;
const FENCE = /^(?:```|~~~)/;
const NOTES_NAME = 'your notes';
const SHORT_NAMES: ReadonlySet<string> = new Set(['notes', 'my notes']);

const nameOf = (line: string): string => {
  const title = (HEADING.exec(line)?.[1] ?? '').trim();
  const name = title.endsWith(':') ? title.slice(0, -1).trimEnd() : title;
  return name.replaceAll(/\s+/g, ' ').toLowerCase();
};

// The same lines, with no text for each line of a code block.
const outsideCode = (lines: ReadonlyArray<string>): ReadonlyArray<string> => {
  let isInside = false;
  return lines.map((line) => {
    const isFence = FENCE.test(line);
    if (isFence) isInside = !isInside;
    return isFence || isInside ? '' : line;
  });
};

const notesIn = (lines: ReadonlyArray<string>): number => {
  const exact = lines.indexOf(NOTES_HEADING);
  if (exact !== -1) return exact;
  const top = outsideCode(lines).map((line) => (TOP_HEADING.test(line) ? nameOf(line) : ''));
  const first = top.indexOf(NOTES_NAME);
  if (first !== -1) return first;
  const last = lines.findLastIndex((line) => nameOf(line) === NOTES_NAME);
  return last === -1 ? top.findLastIndex((name) => SHORT_NAMES.has(name)) : last;
};

// The last section that the program writes above the notes. The first heading below it is the one of the owner when it has a
// name of the notes, at any level, whatever stands above it or in his notes. With another heading there, the rules above count
// for the lines below. They count for the whole file when it has no such section, or when a full name stands above it: the
// program writes none there, so the owner moved his notes.
export const LATER_TITLE = 'Later this week';
const LATER_HEADING = `## ${LATER_TITLE}`;

const belowLater = (lines: ReadonlyArray<string>): number => {
  const heading = lines.findIndex((line) => HEADING.test(line));
  const name = nameOf(lines[heading] ?? '');
  return name === NOTES_NAME || SHORT_NAMES.has(name) ? heading : notesIn(lines);
};

const notesAtOf = (lines: ReadonlyArray<string>): number => {
  const start = lines.indexOf(LATER_HEADING) + 1;
  const isMoved = lines.slice(0, start).some((line) => nameOf(line) === NOTES_NAME);
  const below = start === 0 || isMoved ? -1 : belowLater(lines.slice(start));
  return below === -1 ? notesIn(lines) : start + below;
};

// The text above comes from the agent, and it can hold the words of a mail. A line in it that is the heading of the notes, or of
// the last section above them, would start the notes there at the next run. So it gets a sign that makes it plain text.
export const withPlainHeadings = (text: string): string =>
  text
    .split('\n')
    .map((line) => (nameOf(line.trimEnd()) === NOTES_NAME || line.trimEnd() === LATER_HEADING ? `\\${line}` : line))
    .join('\n');

const DAY_HEADING = /^## (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (\d{4}-\d{2}-\d{2})\b/;
const MADE_LINE = /^- Made: (.+?) · Updated:/;
const PLAN_NAME = /^(?:ask-marcel|auto-chef)-plan-(\d{4}-\d{2}-\d{2})\.md$/;

// The sections before the notes, each from its `## ` line up to the next one.
const sectionsOf = (lines: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> =>
  lines.reduce<Array<Array<string>>>((sections, line) => {
    if (line.startsWith('## ')) sections.push([line]);
    else sections.at(-1)?.push(line);
    return sections;
  }, []);

const madeOf = (lines: ReadonlyArray<string>): string | null => {
  const found = lines.map((line) => MADE_LINE.exec(line)).find((match) => match !== null);
  return found?.[1] ?? null;
};

export const planPartsOf = (text: string, today: string): PlanParts => {
  const lines = text.split(/\r?\n/);
  const notesAt = notesAtOf(lines);
  const notes =
    notesAt === -1
      ? ''
      : lines
          .slice(notesAt + 1)
          .join('\n')
          .trim();
  const before = notesAt === -1 ? lines : lines.slice(0, notesAt);
  const pastDays = sectionsOf(before)
    .filter((section) => (DAY_HEADING.exec(section[0] ?? '')?.[1] ?? today) < today)
    .map((section) => section.join('\n').trimEnd());
  return { made: madeOf(before), pastDays, notes: notes === '' ? null : notes };
};

// The numbers of the items that the program put into a plan. Each open item has a row in one of three tables, or in the list of a day.
// A number in the notes of the owner or in a text of the agent is no item: it can be the number of a ticket.
const ITEM_TABLES: ReadonlySet<string> = new Set(['## Your tasks — next days', '## Decisions for you', '## Waiting on others']);
const ACTIONS = 'Actions today:';
const ITEM_ROW = /^\| #(\d{1,9}) \|/;
const ITEM_LINE = /^- #(\d{1,9}) /;
const numbersIn = (section: ReadonlyArray<string>): ReadonlyArray<number> => {
  const [title = ''] = section;
  const actions = DAY_HEADING.test(title) ? section.lastIndexOf(ACTIONS) : -1;
  const lines = actions === -1 ? [] : section.slice(actions);
  const found = ITEM_TABLES.has(title.trimEnd()) ? section.map((line) => ITEM_ROW.exec(line)) : lines.map((line) => ITEM_LINE.exec(line));
  return found.flatMap((match) => (match === null ? [] : Number(match[1])));
};
export const itemNumbersIn = (plan: string): ReadonlyArray<number> => {
  const lines = plan.split(/\r?\n/);
  const notesAt = notesAtOf(lines);
  return sectionsOf(notesAt === -1 ? lines : lines.slice(0, notesAt)).flatMap((section) => numbersIn(section));
};

// A section that only some plans have, written by the code. A title that ends with a time or a day in brackets is the
// same section in the next plan.
const SOMETIMES: ReadonlySet<string> = new Set(['mail clean-up']);
const titleOf = (section: ReadonlyArray<string>): string =>
  (section[0] ?? '')
    .slice('## '.length)
    .replace(/ \([^()]*\)$/, '')
    .trim();

// The page and the annex of a file with a first page (`page-view.ts`). A file with none is all annex: the full plan.
const PAGE_TITLES: ReadonlySet<string> = new Set(['now', 'decide', 'meetings', 'notes to self', 'team']);
const pageAndAnnex = (lines: ReadonlyArray<string>): { readonly page: ReadonlyArray<string>; readonly annex: ReadonlyArray<string> } => {
  const at = isShortForm(lines[0] ?? '') ? lines.indexOf('# Annex') : 0;
  return { page: lines.slice(0, Math.max(at, 0)), annex: lines.slice(Math.max(at, 0)) };
};
const titlesOf = (lines: ReadonlyArray<string>): ReadonlyArray<string> =>
  sectionsOf(lines)
    .filter((section) => !DAY_HEADING.test(section[0] ?? ''))
    .map((section) => titleOf(section));

// The titles of the sections of the old file, before its notes, that the new file does not have: a section that the
// owner added, or a free section that the run did not write again.
export const leftOutOf = (old: string, plan: string): ReadonlyArray<string> => {
  const lines = old.split(/\r?\n/);
  const notesAt = notesAtOf(lines);
  const { page, annex } = pageAndAnnex(notesAt === -1 ? lines : lines.slice(0, notesAt));
  const written = titlesOf(pageAndAnnex(plan.split('\n')).annex);
  const kept = new Set(written.map((title) => title.toLowerCase()));
  const own = titlesOf(page).filter((title) => !PAGE_TITLES.has(title.toLowerCase()));
  return [...own, ...titlesOf(annex)].filter((title) => !kept.has(title.toLowerCase()) && !SOMETIMES.has(title.toLowerCase()));
};

export const planFileName = (weekStart: string): string => `ask-marcel-plan-${weekStart}.md`;

// The file of this week with the old name: the run has written no file with the new name yet.
export const isThisWeek = (name: string, weekStart: string): boolean => name === `${OLD_PLAN}${weekStart}.md`;

export const isPlanName = (name: string): boolean => PLAN_NAME.test(name);

const dayOfPlan = (name: string): string => PLAN_NAME.exec(name)?.[1] ?? '';
// The day decides. At the same day the new name is the later one, though its letters sort before the old one.
const planKey = (name: string): string => `${dayOfPlan(name)} ${name.startsWith(OLD_PLAN) ? 0 : 1}`;

export const latestPlanName = (plans: ReadonlyArray<string>): string | undefined => plans.toSorted((a, b) => planKey(a).localeCompare(planKey(b))).at(-1);

// The latest week file before the one of this week, among the names of the workspace folder.
export const previousPlanName = (names: ReadonlyArray<string>, weekStart: string): string | undefined =>
  latestPlanName(names.filter((name) => PLAN_NAME.test(name) && (dayOfPlan(name) < weekStart || isThisWeek(name, weekStart))));

// The line that the file of this week with the old name gets.
export const newNameLine = (weekStart: string): string => `This plan goes on in [${planFileName(weekStart)}](${planFileName(weekStart)})`;

// The line that the old week file gets when the first plan of a new week starts.
export const nextWeekLine = (weekStart: string): string => `Next week: [${planFileName(weekStart)}](${planFileName(weekStart)})`;
