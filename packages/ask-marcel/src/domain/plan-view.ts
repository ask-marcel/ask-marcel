import type { AgendaRow } from './agenda.ts';
import { isShown, meetingType } from './agenda.ts';
import type { CleanUp, CleanUpCounts, CleanUpState } from './clean-up.ts';
import { cleanUpCounts } from './clean-up.ts';
import type { CopyAge } from './copy-age.ts';
import { copyAgeLines } from './copy-age.ts';
import type { Failed } from './failed-source.ts';
import { cutChatsLine } from './cut-chats.ts';
import { failedLines } from './failed-source.ts';
import type { CopyNews } from './first-copy-view.ts';
import { calendarWords, firstCopyLines } from './first-copy-view.ts';
import type { Item } from './items.ts';
import { actionsToday, decisionsSection, sectionOf, tableOf, tasksSection, waitingSection } from './plan-tables.ts';
import { LAST_TRY, lastTryReason } from './plain-reason.ts';
import type { OffPlugin } from './off-plugins.ts';
import { offPluginLines } from './off-plugins.ts';
import { LATER_TITLE, withPlainHeadings } from './plan-file.ts';
import { movesToWords } from './moved-draft.ts';
import type { Written } from './written-lines.ts';
import { INBOX, moveKey } from './written-lines.ts';
import type { PlanSignIn } from './plan-sign-in.ts';
import { signInLine, signInRequest } from './plan-sign-in.ts';
import type { PlanRow, PlanText } from './plan-text.ts';
import type { Receipt } from './plugin-receipt.ts';
import type { RestingPlugin } from './plugin-times.ts';
import { restingLines } from './plugin-times.ts';
import { receiptBullets, receiptLine } from './receipt-view.ts';
import { isShownByAgent } from './same-block.ts';
import type { StuckNote } from './stuck-notes.ts';
import { stuckNotesLines } from './stuck-notes.ts';
import type { ZoneChoice } from './zone-time.ts';
import { localOf, spanOf, zoneLine } from './zone-time.ts';
import { withoutLinks } from './utilities/markdown-text.ts';

// The plan file is a view: the code writes it again on each run from the item file, the agenda, the collect file
// and the text of the agent. Only the days before today and the notes of the owner come back as they were.

export type PlanView = {
  readonly now: Date;
  readonly zone: ZoneChoice;
  // What the owner must hear about the zone of the store (`zone-news.ts`).
  readonly storeZone?: ReadonlyArray<string>;
  readonly weekStart: string;
  // The "Made" stamp of the week file as it was (the first run of the week, in the zone of that run), or null.
  readonly made: string | null;
  readonly version: string;
  readonly sources: ReadonlyArray<{ readonly source: string; readonly status: string; readonly reason?: string }>;
  // The time of the plugins, when they were slow (`slow-plugins.ts`).
  readonly slowPlugins?: string;
  // The slow plugins that this run did not ask again (`plugin-times.ts`).
  readonly resting?: ReadonlyArray<RestingPlugin>;
  // How old the parts of the copy are, when they are not of one age (`copy-age.ts`).
  readonly copyAge?: CopyAge | null;
  // The sources of the store that the last update could not read (`failed-source.ts`).
  readonly failed?: Failed;
  // The line on the notes that the sync tool copied to the archive (`changed-notes.ts`), or none.
  readonly changedNotes?: ReadonlyArray<string>;
  // The line on the old files that a clean-up of the copy did not delete (`kept-notes.ts`), or none.
  readonly keptNotes?: ReadonlyArray<string>;
  // The notes that the disk refused in more than one run (`stuck-notes.ts`).
  readonly stuck?: ReadonlyArray<StuckNote>;
  // Teams gave a cut list of the chats (`cut-chats.ts`).
  readonly hasCutChats?: boolean;
  // The mail that waits for a later update (`waiting-mail.ts`).
  readonly waitingMail?: ReadonlyArray<string>;
  // Those of its lines that the first page has too: the counts of what the update did not read.
  readonly notReadMail?: ReadonlyArray<string>;
  readonly hasWaitingMail?: boolean;
  // The question about the places that an older version can have left out (`old-lists.ts`).
  readonly oldLists?: string | null;
  // The plugins that wait for the owner's yes (`off-plugins.ts`).
  readonly offPlugins?: ReadonlyArray<OffPlugin>;
  // The sources of the first copy that are not there (`first-copy-view.ts`).
  readonly firstCopy?: CopyNews;
  // The line on the new channels and libraries that come in by themselves (`new-places.ts`), or none.
  readonly joined?: ReadonlyArray<string>;
  // The check of the sign-in by `collect`; an older collect made none.
  readonly signIn?: PlanSignIn | null;
  // The background update stopped working (`background-log.ts`).
  readonly stopped?: string | null;
  readonly noAccess: { readonly files: number; readonly whole: number; readonly unread: number; readonly gap: boolean } | null;
  // What `plan` knows about the clean-up counts of the text (`checkCleanUp`).
  readonly cleanUp: CleanUpState;
  // The receipt of the last close (`.marcel/plugins-applied.json`), or null.
  readonly receipt: Receipt | null;
  // False when the owner has no plugin at all, on or waiting. Not given: not known.
  readonly hasPlugins?: boolean;
  readonly items: ReadonlyArray<Item>;
  readonly meetings: ReadonlyArray<AgendaRow>;
  readonly text: PlanText;
  // The sections of the days before today, each from its `## <Weekday> <day>` line, as the file held them.
  readonly pastDays: ReadonlyArray<string>;
  // The body of "Your notes", or null when the file has none yet.
  readonly notes: string | null;
  // The file with the texts for Teams of today, from the plan file, when it is there: the first page links it.
  readonly textsFile?: string;
  // The new start of each calendar draft that this run proposes to move (`moved-draft.ts`).
  readonly newStarts?: ReadonlyMap<string, string>;
  // What the batches of this run did already (`written-lines.ts`).
  readonly written?: Written;
};

export const NOTES_TITLE = 'Your notes';
const NOTES_DEFAULT = 'Write your own notes here. Each run keeps this section as it is.';
const MS_IN_DAY = 86_400_000;

const stampOf = (utc: string, zone: string): string => {
  const local = localOf(utc, zone);
  return `${local.day} ${local.time}`;
};

const reasonOf = ({ source, reason }: PlanView['sources'][number]): string => {
  if (reason === undefined) return '';
  return ` (${source.startsWith(LAST_TRY) ? lastTryReason(reason) : reason})`;
};

const SYNC = 'ask-marcel-office-sync';
// An update that left mail for the next one ends well, but its mail is not complete.
const waitsOf = (view: PlanView, { source, status }: PlanView['sources'][number]): string =>
  source === SYNC && status === 'done' && view.hasWaitingMail === true ? ', but some mail waits for the next update' : '';

const sourcesLine = (view: PlanView): string =>
  view.sources.map((one) => `${one.source.startsWith(LAST_TRY) ? withoutLinks(one.source) : one.source} ${one.status}${waitsOf(view, one)}${reasonOf(one)}`).join(' · ') || 'none';

// ask-marcel-office-sync keeps its run folders 30 days for ask-marcel (`--keep-runs`).
const GAP_TEXT = '; the list can miss files: no run for more than 30 days';

const noAccessLine = (view: PlanView): string => {
  const { files, whole, unread, gap } = view.noAccess ?? { files: 0, whole: 0, unread: 0, gap: false };
  const fresh = view.text.noAccessNew === null ? '' : ` (${view.text.noAccessNew} new)`;
  const places = whole > 0 ? `, ${whole} chats or channels` : '';
  const notRead = unread > 0 ? `, ${unread} lines not read` : '';
  return `${files} files${fresh}${places}${notRead}${gap ? GAP_TEXT : ''}`;
};

const sumOf = (counts: ReadonlyArray<{ readonly count: number }>): number => counts.reduce((sum, one) => sum + one.count, 0);

const countsLine = (cleanUp: CleanUpCounts): string => {
  const other = cleanUp.otherMoves.length === 0 ? '' : ` · other moves ${sumOf(cleanUp.otherMoves)}`;
  return `Inbox ${cleanUp.inbox} · moves ${sumOf(cleanUp.moves)} (${cleanUp.moves.length} folders) · stay ${sumOf(cleanUp.stay)}${other}`;
};

const cleanUpLine = (view: PlanView): string => {
  if (view.cleanUp.kind === 'no-mail') return 'none, because the copy has no mail';
  if (view.text.cleanUp === null) return 'missing';
  const cleanUp = cleanUpCounts(view.text.cleanUp);
  return view.cleanUp.kind === 'not-checked' ? `not checked (${view.cleanUp.why}) · ${countsLine(cleanUp)}` : countsLine(cleanUp);
};

// The moves wait for the last question of the run, so the plan says "proposed". After the batch, it is made again and says what was done.
// A move that is not done and is no more in the text does not count: the owner took it back.
const cleanUpTitle = ({ moves: fromInbox, otherMoves }: CleanUp, { written, now, zone }: PlanView): string => {
  const time = localOf(now.toISOString(), zone.zone).time;
  const named = new Set([...fromInbox.map(({ thread }) => ({ from: INBOX, thread })), ...otherMoves].map((move) => moveKey(move)));
  const asked = [...(written?.moves ?? [])].filter(([key, told]) => told !== 'not-done' || named.has(key));
  if (asked.length === 0) return `Mail clean-up (proposed ${time})`;
  const done = asked.filter(([, told]) => told === 'done').length;
  return done === asked.length ? `Mail clean-up (done ${time})` : `Mail clean-up (${done} of ${asked.length} moves done ${time})`;
};

// The clean-up as a table.
const cleanUpSection = (view: PlanView): ReadonlyArray<string> => {
  if (view.text.cleanUp === null || view.cleanUp.kind === 'no-mail') return [];
  const cleanUp = cleanUpCounts(view.text.cleanUp);
  const checked = view.cleanUp.kind === 'ok' ? `${view.cleanUp.atCollect} at the collect` : 'not checked';
  const rows = [
    ...cleanUp.moves.map((move) => [move.folder, String(move.count), '']),
    ...cleanUp.stay.map((group) => ['Stays in the Inbox', String(group.count), group.reason]),
    ['**Inbox**', `**${cleanUp.inbox}**`, checked],
    ...cleanUp.otherMoves.map((move) => [`${move.from} → ${move.folder}`, String(move.count), 'other folder']),
  ];
  return [sectionOf(cleanUpTitle(view.text.cleanUp, view), tableOf(['Where', 'Threads', 'Why'], rows))];
};

export const stoppedLines = (stopped: PlanView['stopped']): ReadonlyArray<string> => (typeof stopped === 'string' ? [`**${stopped}**`, ''] : []);

const ownWordsLines = (view: PlanView): ReadonlyArray<string> => [...(view.changedNotes ?? []), ...(view.keptNotes ?? [])];

const joinedLines = ({ joined }: PlanView): ReadonlyArray<string> => joined ?? [];

// The messages on the copy and the plugins that only some plans have. The first page gives their count.
export const messagesOf = (view: PlanView): ReadonlyArray<string> => [
  ...(view.slowPlugins === undefined ? [] : [`- ${view.slowPlugins}`]),
  ...restingLines(view.resting, view.now, view.zone.zone),
  ...(view.firstCopy === undefined ? [] : firstCopyLines(view.firstCopy)),
  ...offPluginLines(view.offPlugins ?? []),
  ...failedLines(view.failed ?? { sources: [] }, view.zone.zone),
  ...joinedLines(view),
  ...ownWordsLines(view),
  ...stuckNotesLines(view.stuck ?? []),
  ...(view.hasCutChats === true ? [cutChatsLine] : []),
  ...(view.waitingMail ?? []),
  ...(typeof view.oldLists === 'string' ? [view.oldLists] : []),
];

// With no plugin, the line on the last close says nothing to the owner, except when that close had a plugin or a reason.
const pluginsLine = ({ receipt, hasPlugins, zone }: PlanView): string => {
  const isQuiet = receipt === null || (receipt.noReceipt === null && receipt.entries.length === 0);
  return hasPlugins === false && isQuiet ? 'Plugins: none' : receiptLine(receipt, zone.zone);
};

const headerOf = (view: PlanView): string => {
  const now = view.now.toISOString();
  return [
    `# Plan, week of ${view.weekStart}`,
    '',
    ...signInRequest(view.signIn),
    ...stoppedLines(view.stopped),
    `- Made: ${view.made ?? stampOf(now, view.zone.zone)} · Updated: **${stampOf(now, view.zone.zone)}**`,
    ...copyAgeLines(view.copyAge, view.zone.zone),
    `- Time zone: ${zoneLine(view.zone)}`,
    ...(view.storeZone ?? []).map((line) => `- Time zone of your copy: ${line}`),
    `- Sources: ${sourcesLine(view)}`,
    ...messagesOf(view),
    ...signInLine(view.signIn, view.zone.zone),
    `- No access: ${noAccessLine(view)}`,
    `- Mail clean-up: ${cleanUpLine(view)}`,
    `- ${pluginsLine(view)}`,
    `- Version: ${view.version}`,
  ].join('\n');
};

const bulletsOf = (lines: ReadonlyArray<string>): string => lines.map((line) => `- ${line}`).join('\n');

const movesOf = (view: PlanView, row: AgendaRow): string => movesToWords(row.start, view.newStarts?.get(row.eventId) ?? '', view.zone.zone, view.written?.drafts.get(row.eventId));

const meetingText = (row: AgendaRow, view: PlanView): string => {
  const note = view.text.meetingNotes[row.eventId];
  const moves = movesOf(view, row);
  const subject = row.subject.trim();
  return [note === undefined ? subject : `${subject} (${note})`, ...(moves === '' ? [] : [moves])].join(': ');
};

// Two rows of the agenda with the same start, end and subject (after a trim) are one meeting for the owner: two
// copies of one invitation. The plan shows one row, the first copy, or a later copy that has a note of the agent.
const sameMeeting = (row: AgendaRow): string => `${Date.parse(row.start)} ${Date.parse(row.end)} ${row.subject.trim()}`;

const oneOfEach = (rows: ReadonlyArray<AgendaRow>, notes: PlanText['meetingNotes']): ReadonlyArray<AgendaRow> => {
  const kept = new Map<string, AgendaRow>();
  for (const row of rows) {
    const first = kept.get(sameMeeting(row));
    if (first === undefined || (notes[first.eventId] === undefined && notes[row.eventId] !== undefined)) kept.set(sameMeeting(row), row);
  }
  return kept.values().toArray();
};

export const meetingsOn = (view: PlanView, keep: (day: string) => boolean): ReadonlyArray<AgendaRow> => {
  const shown = view.meetings.filter((row) => isShown(row) && keep(localOf(row.start, view.zone.zone).day));
  return oneOfEach(shown, view.text.meetingNotes).toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start));
};

type Block = { readonly start: string; readonly cells: readonly [span: string, type: string, text: string] };

// The meetings of the agenda and the blocks of the agent on these days, by start time. A block is on the day when it begins.
// A calendar draft that is a block of the agent stands one time, but never loses a note or a move.
const blocksOn = (view: PlanView, meetings: ReadonlyArray<AgendaRow>, keep: (day: string) => boolean): ReadonlyArray<Block> => {
  const zone = view.zone.zone;
  const { rows, meetingNotes } = view.text;
  const own = rows
    .filter((row) => keep(localOf(row.start, zone).day))
    .map((row): Block => ({ start: row.start, cells: [row.end === null ? localOf(row.start, zone).time : spanOf(row.start, row.end, zone), row.type, row.text] }));
  const isAlone = (row: AgendaRow): boolean => meetingNotes[row.eventId] !== undefined || movesOf(view, row) !== '' || !isShownByAgent(row, rows);
  const others = meetings.filter((row) => isAlone(row));
  const shown = others.map((row): Block => ({ start: row.start, cells: [spanOf(row.start, row.end, zone), meetingType(row), meetingText(row, view)] }));
  return [...own, ...shown].toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start));
};

const withWords = (words: string | undefined, table: string): string => (words === undefined ? table : `${words}\n\n${table}`);

const dayTable = (view: PlanView, today: string): string => {
  const isToday = (day: string): boolean => day === today;
  const meetings = meetingsOn(view, isToday);
  const rows = blocksOn(view, meetings, isToday).map(({ cells }) => cells);
  const noCalendar = meetings.length === 0 ? calendarWords(view.firstCopy) : undefined;
  if (rows.length === 0) return noCalendar ?? 'No meeting and no block today.';
  return withWords(noCalendar, tableOf(['Time', 'Type', 'Action'], rows));
};

const todayOf = (view: PlanView): string => {
  const local = localOf(view.now.toISOString(), view.zone.zone);
  const done = view.text.doneSinceLastPlan.length === 0 ? [] : [`Done since last plan:\n${bulletsOf(view.text.doneSinceLastPlan)}`];
  const summary = view.text.summary.trim() === '' ? [] : [view.text.summary.trim()];
  return [`## ${local.weekday} ${local.day} (plan made ${local.time})`, ...summary, ...done, dayTable(view, local.day), actionsToday(view.items, local.day)].join('\n\n');
};

const needToKnowOf = (view: PlanView, today: string): string => {
  const { fyi } = view.text;
  const needToKnow = [...receiptBullets(view.receipt), ...view.text.needToKnow];
  const known = needToKnow.length === 0 ? 'Nothing new.' : bulletsOf(needToKnow);
  return sectionOf(`Need to know (${today})`, fyi.length === 0 ? known : `${known}\n\nFYI (team handles, no action):\n${bulletsOf(fyi)}`);
};

const sundayOf = (weekStart: string): string => new Date(Date.parse(weekStart) + 6 * MS_IN_DAY).toISOString().slice(0, 10);

// The meetings and the blocks after today up to the Sunday of the week.
const laterOf = (view: PlanView, today: string): string => {
  const sunday = sundayOf(view.weekStart);
  const isLater = (day: string): boolean => day > today && day <= sunday;
  const meetings = meetingsOn(view, isLater);
  const rows = blocksOn(view, meetings, isLater).map(({ start, cells }) => {
    const local = localOf(start, view.zone.zone);
    return [`${local.weekday} ${local.day}`, ...cells];
  });
  const noCalendar = meetings.length === 0 ? calendarWords(view.firstCopy) : undefined;
  const text = rows.length === 0 ? (noCalendar ?? 'No other meeting this week.') : withWords(noCalendar, tableOf(['Day', 'Time', 'Type', 'Meeting'], rows));
  return sectionOf(LATER_TITLE, text);
};

// The blocks of the agent on a day that this plan does not show, in words, or undefined. The plan is then refused: a block
// that is left out in silence is work that the owner never sees.
export const blocksOutside = (rows: ReadonlyArray<PlanRow>, days: { readonly today: string; readonly weekStart: string }, zone: string): string | undefined => {
  const sunday = sundayOf(days.weekStart);
  const outside = rows
    .map((row) => ({ type: row.type, local: localOf(row.start, zone) }))
    .filter(({ local }) => local.day < days.today || local.day > sunday)
    .map(({ type, local }) => `"${type}" on ${local.weekday} ${local.day} ${local.time}`);
  if (outside.length === 0) return undefined;
  return `this plan shows blocks from ${days.today} to ${sunday} (${zone}). On another day: ${outside.join(', ')}. Correct the time, or take the row out and keep the work as an item with a due day`;
};

export const renderPlan = (view: PlanView): string => {
  const today = localOf(view.now.toISOString(), view.zone.zone).day;
  const learned = view.text.learned.length === 0 ? 'Nothing new.' : bulletsOf(view.text.learned);
  const above = [
    headerOf(view),
    ...view.pastDays.map((day) => day.trimEnd()),
    todayOf(view),
    tasksSection(view.items, today),
    decisionsSection(view.items),
    waitingSection(view.items),
    needToKnowOf(view, today),
    sectionOf('Learned since last run', learned),
    ...cleanUpSection(view),
    ...view.text.sections.map((section) => sectionOf(section.title.trim(), section.body.trimEnd())),
  ].join('\n\n');
  return `${[withPlainHeadings(above), laterOf(view, today), sectionOf(NOTES_TITLE, (view.notes ?? NOTES_DEFAULT).trimEnd())].join('\n\n')}\n`;
};
