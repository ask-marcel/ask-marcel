import type { AgendaRow } from '../domain/agenda.ts';
import { agendaRowsOf } from '../domain/agenda.ts';
import type { FolderRule } from '../domain/folder-rules.ts';
import { parseFolderRules } from '../domain/folder-rules.ts';
import type { InboxList } from '../domain/inbox-list.ts';
import { parseInboxList } from '../domain/inbox-list.ts';
import type { Receipt } from '../domain/plugin-receipt.ts';
import { parseReceipt } from '../domain/plugin-receipt.ts';
import type { ReadingView } from '../domain/reading-view.ts';
import { quietRules, rulesSeenOf } from '../domain/rules-seen.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { ZoneChoice } from '../domain/zone-time.ts';
import { chooseZone } from '../domain/zone-time.ts';
import type { Files } from './ports/files.ts';
import { RULES_SEEN } from './reading-close.ts';
import { readReadingRun } from './reading-run.ts';

// The inputs of the plan that never stop a run: with no profile, no store zone, no agenda or no access report, the
// plan says so and uses what it has.

export type Source = { readonly source: string; readonly status: string; readonly reason?: string };

// The text of a file, or '' when it is not there or cannot be read.
const textOrEmpty = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

// The zone from the "Time zone:" line of the profile, the `timezone` of the store, or this computer.
export const zoneOf = async (files: Files, paths: { readonly profile: string; readonly storeConfig: string }, computer: string): Promise<ZoneChoice> => {
  const profile = await textOrEmpty(files, paths.profile);
  const timezone = jsonFieldsOf(await textOrEmpty(files, paths.storeConfig))['timezone'];
  return chooseZone({ profile, store: typeof timezone === 'string' ? timezone : undefined, computer });
};

export const agendaOf = async (files: Files, path: string): Promise<{ readonly rows: ReadonlyArray<AgendaRow>; readonly badLines: number }> =>
  agendaRowsOf(await textOrEmpty(files, path));

const countOf = (value: unknown): number => (Array.isArray(value) ? value.length : 0);

export type NoAccessCounts = { readonly files: number; readonly whole: number; readonly unread: number; readonly gap: boolean };

// The counts of the list of no access of `changes` for this run (`no-access.json`), or null when the run has none.
export const noAccessOf = async (files: Files, path: string): Promise<NoAccessCounts | null> => {
  const text = await textOrEmpty(files, path);
  if (text === '') return null;
  const fields = jsonFieldsOf(text);
  return { files: countOf(fields['files']), whole: countOf(fields['whole']), unread: countOf(fields['unread']), gap: fields['gap'] === true };
};

const isSource = (value: unknown): value is Source => {
  const fields = (typeof value === 'object' && value !== null ? value : {}) as Readonly<Record<string, unknown>>;
  return typeof fields['source'] === 'string' && typeof fields['status'] === 'string' && (fields['reason'] === undefined || typeof fields['reason'] === 'string');
};

// The source runs of the collect summary, as the header names them.
export const sourcesOf = (collectText: string): ReadonlyArray<Source> => {
  const sources = jsonFieldsOf(collectText)['sources'];
  return Array.isArray(sources)
    ? sources
        .filter((one) => isSource(one))
        .map((one: Source) => (one.reason === undefined ? { source: one.source, status: one.status } : { source: one.source, status: one.status, reason: one.reason }))
    : [];
};

// The Inbox list of `changes` for this run (`inbox.json`), or undefined when the run has none or it cannot be read.
export const inboxListAt = async (files: Files, path: string): Promise<InboxList | undefined> => parseInboxList(await textOrEmpty(files, path));

// The folder table of `memory/folder-rules.md`: no file gives no row.
export const folderRulesAt = async (files: Files, path: string): Promise<ReadonlyArray<FolderRule>> => parseFolderRules(await textOrEmpty(files, path));

// The receipt of the last close (`plugins-applied.json`), or null when there is none or it cannot be read.
export const receiptAt = async (files: Files, path: string): Promise<Receipt | null> => parseReceipt(await textOrEmpty(files, path)) ?? null;

// The reading account of the run, or null when the run has no reading or it cannot be read. A rule that skipped an
// item in this run is never quiet.
export const readingViewOf = async (files: Files, paths: { readonly run: string; readonly home: string }, now: Date): Promise<ReadingView | null> => {
  const reading = await readReadingRun(files, paths.run);
  if (!reading.ok || reading.value === undefined) return null;
  const { account } = reading.value;
  const seen = rulesSeenOf(await textOrEmpty(files, `${paths.home}/${RULES_SEEN}`));
  return {
    account,
    quiet: quietRules(
      seen,
      account.rules.filter((rule) => rule.count === 0).map((rule) => rule.rule),
      now
    ),
  };
};
