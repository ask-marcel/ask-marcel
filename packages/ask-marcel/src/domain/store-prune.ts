import { dayBefore } from './calendar-day.ts';
import type { Result } from './result.ts';
import type { SyncWindow } from './store-sync.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { keepRunsFlags } from './problem-file.ts';

// `.marcel/store-prune.json`: the size limit of the store. ask-marcel-office-sync deletes each unit of the store that stopped being
// live more than `days` days ago, and keeps each thread with a mail in a folder of `keepFolders`.
export type PruneSetting = { readonly days: number; readonly keepFolders: ReadonlyArray<string> };

// The range of ask-marcel-office-sync for a number of days.
export const MOST_PRUNE_DAYS = 36_500;
const MS_IN_DAY = 86_400_000;

const isDays = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= MOST_PRUNE_DAYS;
const isFolders = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((folder) => typeof folder === 'string' && folder.trim() !== '');

export const parsePruneSetting = (text: string): Result<PruneSetting, { readonly message: string }> => {
  const fields = jsonFieldsOf(text);
  if (!isDays(fields.days)) return err({ message: `days must be a whole number from 1 to ${MOST_PRUNE_DAYS}` });
  const keepFolders = fields.keepFolders ?? [];
  if (!isFolders(keepFolders)) return err({ message: 'keepFolders must be a list of folder names' });
  return ok({ days: fields.days, keepFolders });
};

// The kinds of source of `--prune-skip` (ask-marcel-office-sync `src/domain/prune-settings.ts`).
const PRUNE_KINDS: ReadonlySet<string> = new Set(['mailbox', 'calendar', 'todo', 'plan', 'site', 'loop', 'notebook', 'team', 'group', 'chats', 'archive', 'picked']);

// The kinds that `<store>/.sync-settings.json` keeps out of each prune, as ask-marcel-office-sync reads them: only with a kept number of days,
// and only known kinds. ask-marcel gives no skip, so a kept one (from a hand run of ask-marcel-office-sync) takes sources out of the limit.
export const keptSkipOf = (syncSettings: string): ReadonlyArray<string> => {
  const fields = jsonFieldsOf(syncSettings);
  const skip = fields['pruneSkip'];
  if (!isDays(fields['pruneDays']) || !Array.isArray(skip)) return [];
  return skip.filter((kind): kind is string => typeof kind === 'string' && PRUNE_KINDS.has(kind));
};

// A mail older than this time that left the message index was pruned. ask-marcel-office-sync counts whole days in the time zone of the
// store, so the limit has one day of margin: a removal by the owner in that day is counted as pruned, never the reverse.
export const prunedBefore = (now: Date, setting: PruneSetting): number => now.getTime() - (setting.days - 1) * MS_IN_DAY;

// The window of a sync inside the size limit: a first day before the limit day (or `all`) becomes the limit day, and
// a count of days over the limit becomes the limit. A sync before the limit gets items that the next prune deletes.
export const windowInLimit = (window: SyncWindow, setting: PruneSetting, now: Date): SyncWindow => {
  if ('sinceDays' in window) return { sinceDays: Math.min(window.sinceDays, setting.days) };
  const limitDay = dayBefore(now, setting.days);
  return window.since === 'all' || window.since < limitDay ? { since: limitDay } : window;
};

// The command of one prune: `ask-marcel-office-sync prune` with the number, the keep folders and the keep list. ask-marcel-office-sync keeps none of
// them, so no sync prunes with no keep list. A prune also deletes old run folders: it keeps them 30 days, as each sync.
export const pruneCommand = (setting: PruneSetting, keepList: string, store: string, dryRun: boolean): ReadonlyArray<string> => [
  'ask-marcel-office-sync',
  'prune',
  '--older-than',
  String(setting.days),
  ...(dryRun ? ['--dry-run'] : []),
  ...setting.keepFolders.flatMap((folder) => ['--prune-keep-folder', folder]),
  '--prune-keep-list',
  keepList,
  '--out',
  store,
  ...keepRunsFlags,
];
