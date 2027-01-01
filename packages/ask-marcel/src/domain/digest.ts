import type { Change, FileChange } from './changes.ts';
import { folderLine, fullFoldersIn } from './full-folders.ts';
import type { PluginChange } from './plugin-receipt.ts';
import type { NewTaskList } from './todo-rewrite.ts';
import type { DayFix } from './task-days.ts';

export type DigestCounts = {
  readonly since: string;
  readonly news: number;
  readonly owner: number;
  readonly emptied?: number;
  readonly newLists?: ReadonlyArray<NewTaskList>;
  // The older items that came a second time, by their source (`came-again.ts`).
  readonly again?: ReadonlyMap<string, number>;
  readonly corrected?: number;
};

export const BASELINE_DIGEST = '# Changes\n\nFirst run: the store is the baseline. Nothing is news.\n';

const MAYBE_OWN = ' (the last run wrote this item: look for a later change)';

const MAYBE_OLDER = ' (can be older: it came late with the first copy)';

const COPIED_AGAIN = ' (older file, copied again or for the first time)';

const CAME_LATE = ' (file of an older mail: an earlier run could not read it, and now it is in the copy)';

const marksOf = ({ maybeOwn, maybeOlder, copiedAgain, cameLate }: FileChange): string => {
  const marks = [
    [maybeOwn, MAYBE_OWN],
    [maybeOlder, MAYBE_OLDER],
    [copiedAgain, COPIED_AGAIN],
    [cameLate, CAME_LATE],
  ] as const;
  return marks.map(([isMarked, mark]) => (isMarked === true ? mark : '')).join('');
};

const lineOf = (change: Change): string => {
  if (change.source === 'file') {
    const name = change.sourceName === undefined ? '' : ` (the name of its source is "${change.sourceName}")`;
    const line = `- ${change.at} changed file: ${change.path}${name}${marksOf(change)}`;
    return change.messages === undefined ? line : `${line}. Messages: ${change.messages}`;
  }
  if (change.source === 'plugin') return `- ${change.at} new output of ${change.plugin}: ${change.path}`;
  const details = change.changes.map((field) => `, ${field.field} "${field.before}" to "${field.after}"`).join('');
  const mark = change.maybeOlder === true ? MAYBE_OLDER : '';
  return `- ${change.at} ${change.kind} mail from ${change.from}: "${change.subject}" in ${change.folder}${details}${mark}. Thread: ${change.note}`;
};

// The UTC day of a change. After a holiday the changes of each day stay together.
const dayOf = (change: Change): string => change.at.slice(0, 10);

const dayLines = (day: string, changes: ReadonlyArray<Change>): ReadonlyArray<string> => {
  const ofDay = changes.filter((change) => dayOf(change) === day);
  const full = fullFoldersIn(ofDay);
  const inFolder = new Set<Change>(full.flatMap(({ files }) => files));
  // The folders last: a mail of a person stands before 120 files.
  return [`### ${day}`, '', ...ofDay.filter((change) => !inFolder.has(change)).map((change) => lineOf(change)), ...full.map((folder) => folderLine(folder)), ''];
};

const sectionOf = (title: string, changes: ReadonlyArray<Change>): ReadonlyArray<string> => {
  const days = [...new Set(changes.map((change) => dayOf(change)))].toSorted((left, right) => left.localeCompare(right));
  return changes.length === 0 ? [] : [`## ${title}`, '', ...days.flatMap((day) => dayLines(day, changes))];
};

// One sentence above the changes. The files stay in the list, so a wrong mark only makes the number wrong.
const olderFilesLines = (changes: ReadonlyArray<Change>): ReadonlyArray<string> => {
  const count = changes.filter((change) => change.source === 'file' && change.copiedAgain === true).length;
  if (count === 0) return [];
  const [what, them, these, text] = count === 1 ? ['1 file did', 'it', 'this one', 'its text'] : [`${count} files did`, 'them', 'these', 'the text of some'];
  return [
    `Tell the owner: ${what} not change in Microsoft 365 since the last plan. The update of the copy copied ${them} again, or for the first time. Nothing is lost. The list marks ${them}: read the other changes first, then ${these}, because ${text} can be new.`,
    '',
  ];
};

// The digest that the agents read first: the counts, then the changes by day, news first.
export const renderDigest = (counts: DigestCounts, changes: ReadonlyArray<Change>): string => {
  const { emptied = 0, newLists = [], again = new Map(), corrected = 0 } = counts;
  const header = [`# Changes since ${counts.since}`, '', `News: ${counts.news}. Owner's changes: ${counts.owner}.`, ''];
  const bin = emptied === 0 ? [] : [`Mails that left Deleted Items for good: ${emptied}. The owner deleted them before, so they are no change to learn from.`, ''];
  const lists = newLists.flatMap(({ name, open }) => [
    `Tell the owner: new To Do list "${name}", with ${open} open ${open === 1 ? 'task' : 'tasks'}. Its older tasks are no news one by one.`,
    '',
  ]);
  const twice = [...again].flatMap(([source, count]) => [
    `Tell the owner: ${source} has the same name as another source, and has a folder of its own now. ${count} older ${count === 1 ? 'item' : 'items'} came a second time for that. They are no news one by one.`,
    '',
  ]);
  const nothing = counts.news + counts.owner + newLists.length + again.size + corrected === 0 ? ['Nothing new.', ''] : [];
  const news = sectionOf(
    'News',
    changes.filter((change) => change.group === 'news')
  );
  const owner = sectionOf(
    "Owner's changes",
    changes.filter((change) => change.group === 'owner')
  );
  return [...header, ...bin, ...lists, ...twice, ...olderFilesLines(changes), ...nothing, ...news, ...owner].join('\n');
};

const fixLine = ({ id, from, to, kept }: DayFix): string =>
  kept
    ? `- #${id} stays on ${from}, and To Do says ${to}. Somebody changed this item after it was made. Correct it with \`items\`, unless the owner set the day.`
    : `- #${id}: ${from} is now ${to}`;

// The due days that the program corrected in the items, so that nobody takes them for news or for an edit of the owner.
export const withTaskDays = (digest: string, fixes: ReadonlyArray<DayFix>): string => {
  if (fixes.length === 0) return digest;
  const [title = '', ...rest] = digest.split('\n');
  const text = 'The store read these To Do days one day early. This is not news and not a change of the owner.';
  return [title, '', '## Task days corrected', '', text, '', ...fixes.map((fix) => fixLine(fix)), '', ...rest.slice(1)].join('\n');
};

// The first section after the title, when a rule or agent plugin changed since the last close: the run reads it again.
export const withPluginsChanged = (digest: string, changed: ReadonlyArray<PluginChange>): string => {
  if (changed.length === 0) return digest;
  const [title = '', ...rest] = digest.split('\n');
  const section = ['## Plugins changed since the last run: read them again', '', ...changed.map((plugin) => `- ${plugin.name}: ${plugin.change}`), ''];
  return [title, '', ...section, ...rest.slice(1)].join('\n');
};
