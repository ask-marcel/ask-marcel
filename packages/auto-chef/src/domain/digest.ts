import type { Change } from './changes.ts';
import type { PluginChange } from './plugin-receipt.ts';
import { kindOfNote } from './reading-kinds.ts';

export type DigestCounts = { readonly since: string; readonly news: number; readonly owner: number };

export const BASELINE_DIGEST = '# Changes\n\nFirst run: the store is the baseline. Nothing is news.\n';

const lineOf = (change: Change): string => {
  if (change.source === 'file') return `- ${change.at} changed ${kindOfNote(change.path)} note: ${change.path}`;
  if (change.source === 'plugin') return `- ${change.at} new output of ${change.plugin}: ${change.path}`;
  const details = change.changes.map((field) => `, ${field.field} "${field.before}" to "${field.after}"`).join('');
  return `- ${change.at} ${change.kind} mail from ${change.from}: "${change.subject}" in ${change.folder}${details}. Thread: ${change.note}`;
};

// The UTC day of a change. After a holiday the changes of each day stay together.
const dayOf = (change: Change): string => change.at.slice(0, 10);

const dayLines = (day: string, changes: ReadonlyArray<Change>): ReadonlyArray<string> => [
  `### ${day}`,
  '',
  ...changes.filter((change) => dayOf(change) === day).map((change) => lineOf(change)),
  '',
];

const sectionOf = (title: string, changes: ReadonlyArray<Change>): ReadonlyArray<string> => {
  const days = [...new Set(changes.map((change) => dayOf(change)))].toSorted((left, right) => left.localeCompare(right));
  return changes.length === 0 ? [] : [`## ${title}`, '', ...days.flatMap((day) => dayLines(day, changes))];
};

// The digest that the agents read first: the counts, then the changes by day, news first. The program compared the
// store with the last run, so each row is new, also a mail with a received time before the last run (it arrived
// during the last collect). No text tells an agent to compare a time with the last run.
export const renderDigest = (counts: DigestCounts, changes: ReadonlyArray<Change>): string => {
  const header = [
    '# Changes of this run',
    '',
    `Each row is new in this run, whatever its time. The last run closed at ${counts.since}.`,
    '',
    `News: ${counts.news}. Owner's changes: ${counts.owner}.`,
    '',
  ];
  const nothing = counts.news + counts.owner === 0 ? ['Nothing new.', ''] : [];
  const news = sectionOf(
    'News',
    changes.filter((change) => change.group === 'news')
  );
  const owner = sectionOf(
    "Owner's changes",
    changes.filter((change) => change.group === 'owner')
  );
  return [...header, ...nothing, ...news, ...owner].join('\n');
};

// The first section after the title, when a rule or agent plugin changed since the last close: the run reads it again.
export const withPluginsChanged = (digest: string, changed: ReadonlyArray<PluginChange>): string => {
  if (changed.length === 0) return digest;
  const [title = '', ...rest] = digest.split('\n');
  const section = ['## Plugins changed since the last run: read them again', '', ...changed.map((plugin) => `- ${plugin.name}: ${plugin.change}`), ''];
  return [title, '', ...section, ...rest.slice(1)].join('\n');
};
