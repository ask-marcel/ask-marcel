import type { AgendaRow } from './agenda.ts';
import { isPrivate, isShown, meetingType } from './agenda.ts';
import type { CleanUpCounts, CleanUpState } from './clean-up.ts';
import { cleanUpCounts } from './clean-up.ts';
import type { Item } from './items.ts';
import { actionsToday, decisionsSection, sectionOf, tableOf, tasksSection, waitingSection } from './plan-tables.ts';
import type { PlanText } from './plan-text.ts';
import type { Receipt } from './plugin-receipt.ts';
import type { ReadingView } from './reading-view.ts';
import { readingLine, readingNeedToKnow, readingSection } from './reading-view.ts';
import { receiptBullets, receiptLine } from './receipt-view.ts';
import type { ZoneChoice } from './zone-time.ts';
import { localOf, spanOf, zoneLine } from './zone-time.ts';

// The plan file is a view: the code writes it again on each run from the item file, the agenda, the collect file
// and the text of the agent. Only the days before today and the notes of the owner come back as they were.

export type PlanView = {
  readonly now: Date;
  readonly zone: ZoneChoice;
  readonly weekStart: string;
  // The "Made" stamp of the week file as it was (the first run of the week, in the zone of that run), or null.
  readonly made: string | null;
  readonly version: string;
  readonly sources: ReadonlyArray<{ readonly source: string; readonly status: string; readonly reason?: string }>;
  readonly noAccess: { readonly files: number; readonly whole: number; readonly unread: number; readonly gap: boolean } | null;
  // What `plan` knows about the clean-up counts of the text (`checkCleanUp`).
  readonly cleanUp: CleanUpState;
  // The receipt of the last close (`.auto-chef/plugins-applied.json`), or null.
  readonly receipt: Receipt | null;
  readonly items: ReadonlyArray<Item>;
  readonly meetings: ReadonlyArray<AgendaRow>;
  readonly text: PlanText;
  // The sections of the days before today, each from its `## <Weekday> <day>` line, as the file held them.
  readonly pastDays: ReadonlyArray<string>;
  // The body of "Your notes", or null when the file has none yet.
  readonly notes: string | null;
  // The reading account of the run, or null (or absent) when the run has no reading.
  readonly reading?: ReadingView | null;
};

// The commands that the plan names and this version does not have yet.
const PLANNED_MISSING = ['write'];
const PLANNED_LINE = PLANNED_MISSING.map((name) => `\`${name}\``).join(', ');
export const NOTES_TITLE = 'Your notes';
const NOTES_DEFAULT = 'Write your own notes here. Each run keeps this section as it is.';
const MS_IN_DAY = 86_400_000;

const stampOf = (utc: string, zone: string): string => {
  const local = localOf(utc, zone);
  return `${local.day} ${local.time}`;
};

const reasonOf = (reason: string | undefined): string => (reason === undefined ? '' : ` (${reason})`);

const sourcesLine = (view: PlanView): string => view.sources.map((one) => `${one.source} ${one.status}${reasonOf(one.reason)}`).join(' · ') || 'none';

// decant keeps its run folders 30 days for auto-chef (`--keep-runs`).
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
  if (view.text.cleanUp === null) return 'missing';
  const cleanUp = cleanUpCounts(view.text.cleanUp);
  return view.cleanUp.kind === 'not-checked' ? `not checked (${view.cleanUp.why}) · ${countsLine(cleanUp)}` : countsLine(cleanUp);
};

// The clean-up as a table. The moves wait for the last question of the run, so the plan says "proposed".
const cleanUpSection = (view: PlanView): ReadonlyArray<string> => {
  if (view.text.cleanUp === null) return [];
  const cleanUp = cleanUpCounts(view.text.cleanUp);
  const checked = view.cleanUp.kind === 'ok' ? `${view.cleanUp.atCollect} at the collect` : 'not checked';
  const rows = [
    ...cleanUp.moves.map((move) => [move.folder, String(move.count), '']),
    ...cleanUp.stay.map((group) => ['Stays in the Inbox', String(group.count), group.reason]),
    ['**Inbox**', `**${cleanUp.inbox}**`, checked],
    ...cleanUp.otherMoves.map((move) => [`${move.from} → ${move.folder}`, String(move.count), 'other folder']),
  ];
  const time = localOf(view.now.toISOString(), view.zone.zone).time;
  return [sectionOf(`Mail clean-up (proposed ${time})`, tableOf(['Where', 'Threads', 'Why'], rows))];
};

// The reading account of the run, as a list of one or none.
const readingOf = (view: PlanView): ReadonlyArray<ReadingView> => (view.reading === undefined || view.reading === null ? [] : [view.reading]);

const headerOf = (view: PlanView): string => {
  const now = view.now.toISOString();
  return [
    `# Plan, week of ${view.weekStart}`,
    '',
    `- Made: ${view.made ?? stampOf(now, view.zone.zone)} · Updated: **${stampOf(now, view.zone.zone)}**`,
    `- Time zone: ${zoneLine(view.zone)}`,
    `- Sources: ${sourcesLine(view)}`,
    `- Planned command missing: ${PLANNED_LINE}`,
    `- No access: ${noAccessLine(view)}`,
    `- Mail clean-up: ${cleanUpLine(view)}`,
    ...readingOf(view).map((reading) => `- ${readingLine(reading)}`),
    `- ${receiptLine(view.receipt, view.zone.zone)}`,
    `- Version: ${view.version}`,
  ].join('\n');
};

const bulletsOf = (lines: ReadonlyArray<string>): string => lines.map((line) => `- ${line}`).join('\n');

const PRIVATE_TEXT = 'Private';

const meetingText = (row: AgendaRow, view: PlanView): string => {
  if (isPrivate(row)) return PRIVATE_TEXT;
  const note = view.text.meetingNotes[row.eventId];
  const subject = row.subject.trim();
  return note === undefined ? subject : `${subject} (${note})`;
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

const meetingsOn = (view: PlanView, keep: (day: string) => boolean): ReadonlyArray<AgendaRow> => {
  const shown = view.meetings.filter((row) => isShown(row) && keep(localOf(row.start, view.zone.zone).day));
  return oneOfEach(shown, view.text.meetingNotes).toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start));
};

// The table of today: the meetings of the agenda and the blocks of the agent, by start time.
const dayTable = (view: PlanView, today: string): string => {
  const zone = view.zone.zone;
  const meetings = meetingsOn(view, (day) => day === today).map((row) => ({
    start: row.start,
    cells: [spanOf(row.start, row.end, zone), meetingType(row), meetingText(row, view)],
  }));
  const blocks = view.text.rows.map((row) => ({
    start: row.start,
    cells: [row.end === null ? localOf(row.start, zone).time : spanOf(row.start, row.end, zone), row.type, row.text],
  }));
  const rows = [...blocks, ...meetings].toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start)).map((row) => row.cells);
  return rows.length === 0 ? 'No meeting and no block today.' : tableOf(['Time', 'Type', 'Action'], rows);
};

const todayOf = (view: PlanView): string => {
  const local = localOf(view.now.toISOString(), view.zone.zone);
  const done = view.text.doneSinceLastPlan.length === 0 ? [] : [`Done since last plan:\n${bulletsOf(view.text.doneSinceLastPlan)}`];
  const summary = view.text.summary.trim() === '' ? [] : [view.text.summary.trim()];
  return [`## ${local.weekday} ${local.day} (plan made ${local.time})`, ...summary, ...done, dayTable(view, local.day), actionsToday(view.items, local.day)].join('\n\n');
};

const needToKnowOf = (view: PlanView, today: string): string => {
  const { fyi } = view.text;
  const reading = readingOf(view).flatMap((one) => readingNeedToKnow(one));
  const needToKnow = [...receiptBullets(view.receipt), ...reading, ...view.text.needToKnow];
  const known = needToKnow.length === 0 ? 'Nothing new.' : bulletsOf(needToKnow);
  return sectionOf(`Need to know (${today})`, fyi.length === 0 ? known : `${known}\n\nFYI (team handles, no action):\n${bulletsOf(fyi)}`);
};

// The meetings after today up to the Sunday of the week.
const laterOf = (view: PlanView, today: string): string => {
  const sunday = new Date(Date.parse(view.weekStart) + 6 * MS_IN_DAY).toISOString().slice(0, 10);
  const rows = meetingsOn(view, (day) => day > today && day <= sunday).map((row) => {
    const local = localOf(row.start, view.zone.zone);
    return [`${local.weekday} ${local.day}`, spanOf(row.start, row.end, view.zone.zone), meetingType(row), meetingText(row, view)];
  });
  return sectionOf('Later this week', rows.length === 0 ? 'No other meeting this week.' : tableOf(['Day', 'Time', 'Type', 'Meeting'], rows));
};

export const renderPlan = (view: PlanView): string => {
  const today = localOf(view.now.toISOString(), view.zone.zone).day;
  const learned = view.text.learned.length === 0 ? 'Nothing new.' : bulletsOf(view.text.learned);
  return `${[
    headerOf(view),
    ...view.pastDays.map((day) => day.trimEnd()),
    todayOf(view),
    tasksSection(view.items, today),
    decisionsSection(view.items),
    waitingSection(view.items),
    needToKnowOf(view, today),
    ...readingOf(view).flatMap((reading) => readingSection(reading) ?? []),
    sectionOf('Learned since last run', learned),
    ...cleanUpSection(view),
    ...view.text.sections.map((section) => sectionOf(section.title.trim(), section.body.trimEnd())),
    laterOf(view, today),
    sectionOf(NOTES_TITLE, (view.notes ?? NOTES_DEFAULT).trimEnd()),
  ].join('\n\n')}\n`;
};
