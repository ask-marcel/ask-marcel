import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';

// The ask-marcel-office-sync flags that name sources (`ask-marcel-office-sync --help`). store-setup passes these and no other flag to ask-marcel-office-sync.
const ALONE: ReadonlySet<string> = new Set(['--mailbox', '--calendar', '--people', '--onedrive']);
const WITH_NAME: ReadonlySet<string> = new Set(['--team', '--todo-list', '--notebook', '--site-url', '--site-id', '--lists', '--group-id', '--plan', '--chat']);
const WITH_ALL: ReadonlySet<string> = new Set(['--sites', '--loop', '--teams', '--groups', '--todo-lists', '--notebooks', '--plans', '--chats']);
// The flags of ask-marcel itself, with their value: they are not sources.
const OWN: ReadonlySet<string> = new Set(['--workspace', '--store', '--since', '--days', '--since-days', '--sync-child']);
const OWN_ALONE: ReadonlySet<string> = new Set(['--background']);

// Each flag of store-setup, and what it takes. A flag that names one source can come more than one time.
export const SETUP_FLAGS: Readonly<Record<string, 'value' | 'values' | 'switch'>> = Object.fromEntries([
  ...[...ALONE, ...OWN_ALONE].map((flag) => [flag, 'switch'] as const),
  ...[...WITH_ALL, ...OWN].map((flag) => [flag, 'value'] as const),
  ...[...WITH_NAME].map((flag) => [flag, 'values'] as const),
]);

type Read = { readonly flags: ReadonlyArray<string>; readonly next: number };

const takeOne = (flags: ReadonlyArray<string>, at: number): Result<Read, string> => {
  const flag = flags[at] ?? '';
  const value = flags[at + 1] ?? '';
  if (OWN.has(flag)) return ok({ flags: [], next: at + 2 });
  if (OWN_ALONE.has(flag)) return ok({ flags: [], next: at + 1 });
  if (ALONE.has(flag)) return ok({ flags: [flag], next: at + 1 });
  if (value !== '' && WITH_NAME.has(flag)) return ok({ flags: [flag, value], next: at + 2 });
  if (value === 'all' && WITH_ALL.has(flag)) return ok({ flags: [flag, value], next: at + 2 });
  return err(`store-setup does not pass "${flag}" to ask-marcel-office-sync: give source flags such as --mailbox, --team <name> or --sites all`);
};

// The source flags of the command line, in their order, with their values.
export const sourceFlagsOf = (flags: ReadonlyArray<string>): Result<ReadonlyArray<string>, string> => {
  const sources: string[] = [];
  for (let at = 0; at < flags.length;) {
    const read = takeOne(flags, at);
    if (!read.ok) return read;
    sources.push(...read.value.flags);
    at = read.value.next;
  }
  return sources.length === 0 ? err('store-setup needs at least one source flag, for example --mailbox') : ok(sources);
};
