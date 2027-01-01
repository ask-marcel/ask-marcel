import { meetingType } from './agenda.ts';
import { copyAgeLines } from './copy-age.ts';
import { isNear, isUrgent, mostUrgentFirst, nearDay, tomorrowOf } from './deadline.ts';
import { shownNameOf } from './failed-part.ts';
import type { FirstPage, PageRow } from './first-page.ts';
import { idsOf } from './first-page.ts';
import { calendarWords } from './first-copy-view.ts';
import type { Item, ItemKind } from './items.ts';
import { signInRequest } from './plan-sign-in.ts';
import { deadlineWords, isDueBy, linkListOf, linksOf, sectionOf, tableOf } from './plan-tables.ts';
import type { PlanView } from './plan-view.ts';
import { meetingsOn, messagesOf, stoppedLines } from './plan-view.ts';
import { cutWords, withNoLinks } from './reader-words.ts';
import { moreInRows } from './team-rows.ts';
import { receiptBullets } from './receipt-view.ts';
import type { LocalTime } from './zone-time.ts';
import { localOf, spanOf } from './zone-time.ts';

// The first page of a long plan. The agent chooses its rows, and the program writes the counts of all that is not on it: the
// owner always sees how much the annex holds, and nothing is hidden in silence.

const ANNEX = '[annex](#annex)';
const FACTS = 3;
// The most words of a free text of the agent on the page. The annex has all of it.
const WORDS = { summary: 60, fact: 40, note: 25, title: 8 };
const [TITLES, TITLE_LETTERS] = [5, 120];

type Page = { readonly view: PlanView; readonly local: LocalTime; readonly rows: FirstPage; readonly items: ReadonlyMap<number, Item>; readonly rest: ReadonlyArray<Item> };

// The summary stands at the start of a line, where the words of a mail could make a heading, or open a block of code that
// takes in the rest of the page. "#12" is the number of an item, so only a "#" with a space after it goes.
const OPENING_SIGNS = /^(?:(?:#+ |`{3,}|~{3,}) *)+/;
const oneLine = (text: string): string => text.trim().replaceAll(/\s+/g, ' ');
const blocksOf = (blocks: ReadonlyArray<string>): string => blocks.filter((block) => block !== '').join('\n\n');

const notUpdatedLine = (view: PlanView): ReadonlyArray<string> => {
  const runs = view.sources.filter((one) => one.status === 'failed' || one.status === 'busy').map((one) => one.source);
  const names = [...runs, ...(view.failed?.sources ?? []).map((one) => shownNameOf(one))];
  return names.length === 0 ? [] : [`- **Not updated:** ${names.join(', ')}. The ${ANNEX} says why.`];
};

// Each group can have its own line, and the page must stay short.
const NOT_READ_LINES = 3;
const notReadOf = ({ notReadMail = [] }: PlanView): ReadonlyArray<string> => {
  const more = notReadMail.length - NOT_READ_LINES;
  return [...notReadMail.slice(0, NOT_READ_LINES), ...(more > 0 ? [`- **Not in your copy yet:** and ${more} more, in the ${ANNEX}.`] : [])];
};

const messagesLine = (view: PlanView): ReadonlyArray<string> => {
  const count = [...(view.storeZone ?? []), ...messagesOf(view), ...receiptBullets(view.receipt)].length;
  return count === 0 ? [] : [`- Messages on the copy of your data and the plugins: **${count}**, at the start of the ${ANNEX} and in "Need to know".`];
};

const factsOf = ({ needToKnow }: PlanView['text']): string => {
  const more = needToKnow.length > FACTS ? [`- More facts: **${needToKnow.length - FACTS}**, in the ${ANNEX}, "Need to know".`] : [];
  return [...needToKnow.slice(0, FACTS).map((fact) => `- ${cutWords(oneLine(fact), WORDS.fact)}`), ...more].join('\n');
};

// The near deadlines that have no row: the owner sees their numbers.
const MOST_NUMBERS = 10;
const noRowLine = ({ rest, local }: Page): string => {
  const near = mostUrgentFirst(
    rest.filter((item) => isNear(item, local.day)),
    local.day
  );
  const more = near.length > MOST_NUMBERS ? ` and ${near.length - MOST_NUMBERS} more` : '';
  const numbers = near.slice(0, MOST_NUMBERS).map((item) => `#${item.id}`);
  return near.length === 0 ? '' : `**Deadline by ${nearDay(local.day)}, and no row here: ${near.length}** (${numbers.join(', ')}${more}), in the ${ANNEX}.`;
};

const headOf = (page: Page): string => {
  const { view, local, rows, items } = page;
  return blocksOf([
    `# Plan, ${local.weekday} ${local.day}`,
    ...signInRequest(view.signIn),
    ...stoppedLines(view.stopped),
    `Updated **${local.time}** · **${items.size} open items**: ${idsOf(rows).length} here, all ${items.size} in the ${ANNEX}`,
    noRowLine(page),
    [...copyAgeLines(view.copyAge, view.zone.zone), ...notUpdatedLine(view), ...notReadOf(view), ...messagesLine(view)].join('\n'),
    cutWords(oneLine(view.text.summary).replace(OPENING_SIGNS, ''), WORDS.summary),
    factsOf(view.text),
  ]);
};

const isIn = (text: string, words: string): boolean => text.toLowerCase().includes(words.toLowerCase());
const sentence = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);

// The two warnings of a title that a short text must not lose (`plan.md`).
const WARNINGS = [
  ['Check before the send', '**Check before the send:** see the annex'],
  ['attachment not read', '**Attachment not read**'],
] as const;
const textOf = (given: string | undefined, items: ReadonlyArray<Item>): string => {
  const text = oneLine(given ?? items.map((item) => item.title).join('; '));
  const lost = WARNINGS.filter(([words]) => items.some((item) => isIn(item.title, words)) && !isIn(text, words)).map(([, warning]) => warning);
  return lost.length === 0 ? text : [sentence(text), ...lost].join(' ');
};

const isBefore = (due: string | null, today: string): boolean => due !== null && due < today;
const dateOf = (word: string, day: string, today: string): string => `${word} ${day}${isBefore(day, today) ? ', late' : ''}`;
// The day to do it, and the deadline. When both are one day, it is the deadline.
const daysOf = ({ due, deadline }: Item, today: string): ReadonlyArray<string> => {
  const given = due === null || [today, deadline].includes(due) ? [] : [dateOf('due', due, today)];
  return typeof deadline === 'string' ? [...given, dateOf('deadline', deadline, today)] : given;
};
// A short text can lose the dates of its item.
const datesOf = (item: Item, today: string): string => {
  const days = daysOf(item, today);
  return days.length === 0 ? '' : ` (${days.join('; ')})`;
};
// The date that says why an item is in a row: the deadline when that is near or over, else the day to chase it. Empty for an item of today:
// a deadline in two weeks would hide that.
const reasonOf = (item: Item, today: string): string => {
  const isPressing = isUrgent(item, today);
  if (!isPressing && item.due === today) return '';
  const [date = ''] = daysOf(isPressing ? { ...item, due: null } : item, today);
  return date;
};
// Each number of a row with its date. When all are for today, the numbers alone say it.
const numbersOf = (items: ReadonlyArray<Item>, today: string): string => {
  const dates = items.map((item) => reasonOf(item, today));
  if (dates.every((date) => date === '')) return items.map(({ id }) => `#${id}`).join(' ');
  return items.map(({ id, due }, at) => `#${id} (${[dates[at], due === null ? 'no date' : 'today'].find((words) => words !== '')})`).join(', ');
};

type Shown = { readonly row: PageRow; readonly item: Item };
const shownOf = ({ items }: Page, rows: ReadonlyArray<PageRow>): ReadonlyArray<Shown> =>
  rows.map((row) => ({ row, item: items.get(row.id) })).filter((shown): shown is Shown => shown.item !== undefined);

const restOf = ({ rest }: Page, kinds: ReadonlyArray<ItemKind>): ReadonlyArray<Item> => rest.filter((item) => kinds.includes(item.kind));
const dueOf = (page: Page, kinds: ReadonlyArray<ItemKind>): ReadonlyArray<Item> => restOf(page, kinds).filter((item) => isDueBy(item, page.local.day));
const countLine = (words: string, count: number, place: string, more = ''): string => (count === 0 ? '' : `${words}: **${count}**, ${more}in the ${ANNEX}, "${place}".`);

// More than 7 deadlines can be near on one day. The others stand in a list under the rows that count most.
const alsoNearOf = (page: Page): string => {
  const { rows, local } = page;
  const lines = shownOf(page, rows.alsoNear ?? []).map(({ row, item }) => `- #${item.id} ${textOf(row.text, [item])}${datesOf(item, local.day)}${linksOf(item)}`);
  const [near, tomorrow] = [nearDay(local.day), tomorrowOf(local.day)];
  return lines.length === 0 ? '' : blocksOf([`Also due by ${near === tomorrow ? 'tomorrow' : near}:`, lines.join('\n')]);
};

const nowOf = (page: Page): string => {
  const rows = shownOf(page, page.rows.now).map(({ row, item }) => [`#${item.id}`, `${textOf(row.text, [item])}${datesOf(item, page.local.day)}`, linkListOf(item)]);
  const due = dueOf(page, ['action', 'task']);
  const today = due.filter((item) => item.due === page.local.day).length;
  const more = countLine('Also due today or late', due.length, 'Actions today', today === 0 ? '' : `${today} of them today, `);
  const table = rows.length === 0 ? '' : tableOf(['Id', 'Do', 'Ready'], rows);
  return sectionOf('Now', blocksOf([table, alsoNearOf(page), more]) || 'Nothing is due today.');
};

const decideOf = (page: Page): string => {
  const rows = shownOf(page, page.rows.decide).map(({ row, item }) => [
    `#${item.id}`,
    `${textOf(row.text, [item])}${deadlineWords(item)}${linksOf(item)}`,
    oneLine(row.advice ?? ''),
    item.due ?? '',
  ]);
  const due = dueOf(page, ['decision']).length;
  const more = countLine('Other decisions', restOf(page, ['decision']).length, 'Decisions for you', due === 0 ? '' : `${due} of them due today or late, `);
  const table = rows.length === 0 ? [] : [`Answer in the chat with the number, for example "${rows[0]?.[0] ?? ''} yes".`, tableOf(['Id', 'Question', 'My advice', 'By'], rows)];
  return sectionOf('Decide', blocksOf([...table, more]) || 'No open decision.');
};

const meetingsOf = ({ view, local }: Page): string => {
  const rows = meetingsOn(view, (day) => day === local.day)
    .filter((row) => meetingType(row) === 'Meeting')
    .map((row) => [spanOf(row.start, row.end, view.zone.zone), row.subject.trim(), cutWords(oneLine(view.text.meetingNotes[row.eventId] ?? ''), WORDS.note)]);
  return sectionOf('Meetings', rows.length === 0 ? (calendarWords(view.firstCopy) ?? 'No meeting today.') : tableOf(['Time', 'Meeting', 'Note'], rows));
};

const notesOf = (page: Page): string => {
  const lines = shownOf(page, page.rows.notes).map(({ row, item }) => `- #${item.id} ${textOf(row.text, [item])}${datesOf(item, page.local.day)}${linksOf(item)}`);
  return lines.length === 0 ? '' : sectionOf('Notes to self', lines.join('\n'));
};

const teamOf = (page: Page): string => {
  const { view, rows, local } = page;
  const others = moreInRows(rows.team, page.items, page.rest, local.day);
  const table = rows.team.map((row, at) => {
    const items = row.ids.flatMap((id) => page.items.get(id) ?? []);
    const [count = 0] = others.slice(at);
    const more = count === 0 ? '' : `, +${count} more`;
    return [row.who, textOf(row.text, items), `${numbersOf(items, local.day)}${more}`];
  });
  // With no row, nothing else says what the owner can do with them.
  const first = rows.team.length === 0 ? dueOf(page, ['waiting']).slice(0, 1) : [];
  const ask = first.map(({ id }) => `To chase somebody, say the number in the chat, for example "chase #${id}": I write the text, and you send it.`).join('');
  const texts = view.textsFile === undefined ? '' : `The texts are ready to post: [${view.textsFile}](${view.textsFile}).`;
  const more = countLine('Also to chase today or late', dueOf(page, ['waiting']).length, 'Waiting on others');
  const body = blocksOf([texts, table.length === 0 ? '' : tableOf(['Who', 'What', 'Items'], table), more, ask]);
  return body === '' ? '' : sectionOf('Team', body);
};

// The sections that a plugin asked for stand only in the annex: one line names them, so that the owner knows that they are there.
// A title with no space is one word, however long it is, so the letters count too.
const shortTitle = (title: string): string => {
  const text = cutWords(oneLine(withNoLinks(title)), WORDS.title);
  const letters = [...text];
  return letters.length > TITLE_LETTERS ? `${letters.slice(0, TITLE_LETTERS).join('')}…` : text;
};
const pluginSectionsLine = ({ sections }: PlanView['text']): string => {
  const own = sections.filter(({ plugin = '' }) => plugin.trim() !== '');
  const names = own.map(({ title }) => shortTitle(title));
  const titles = [...new Set(names)].filter((title) => title !== '');
  const more = titles.length > TITLES ? `, and ${titles.length - TITLES} more` : '';
  return titles.length === 0 ? '' : `Also in the ${ANNEX}: ${titles.slice(0, TITLES).join(', ')}${more}.`;
};

// An item with no date can be urgent, and a page by date cannot know it: it is never one that can wait.
const lastLinesOf = ({ view, rest, local }: Page): string => {
  const others = rest.filter((item) => item.kind !== 'decision' && !isDueBy(item, local.day));
  const undated = others.filter((item) => item.due === null).length;
  const later = others.length - undated;
  const next = others.filter((item) => item.due === tomorrowOf(local.day)).length;
  // The line can stand right under the meetings of the day: "tomorrow" must not read as a meeting.
  const more = next === 0 ? '' : ` things to do, ${next} of them due tomorrow`;
  return blocksOf([
    later === 0 ? '' : `Later: **${later}**${more}, in the ${ANNEX}.`,
    undated === 0 ? '' : `With no date: **${undated}**, look at them in the ${ANNEX}.`,
    pluginSectionsLine(view.text),
    'Write your own remarks in [Your notes](#your-notes), the last section.',
  ]);
};

export const renderPage = (view: PlanView, rows: FirstPage): string => {
  const open = view.items.filter((item) => item.state === 'open');
  const shown = new Set(idsOf(rows));
  const local = localOf(view.now.toISOString(), view.zone.zone);
  const page: Page = { view, local, rows, items: new Map(open.map((item) => [item.id, item])), rest: open.filter((item) => !shown.has(item.id)) };
  return `${blocksOf([headOf(page), nowOf(page), decideOf(page), meetingsOf(page), notesOf(page), teamOf(page), lastLinesOf(page)])}\n`;
};
