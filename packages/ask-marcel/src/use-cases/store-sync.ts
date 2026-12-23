import type { Earlier, StoreSync, SyncStatus } from '../domain/store-sync.ts';
import { CATEGORY_FOLDERS, earlierOf, lastLineOf, parseStoreSync, serializeStoreSync, statusOf } from '../domain/store-sync.ts';
import { isSourceFolder } from '../domain/store-sources.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';

export type SyncAccess = { readonly files: Files; readonly processes: Processes; readonly logger: Logger; readonly marker: string };

// The record of the last sync, as written. No record, or a record that cannot be read, is no sync: a broken
// record must not stop the runs, so it is logged and a new sync can replace it.
export const readSyncRecord = async (access: Omit<SyncAccess, 'processes'>): Promise<StoreSync | undefined> => {
  const text = await access.files.readText(access.marker);
  if (!text.ok) {
    if (text.error.kind !== 'not-found') access.logger.warn('store-sync.unreadable', { cause: text.error.kind });
    return undefined;
  }
  const sync = parseStoreSync(text.value);
  if (!sync.ok) access.logger.warn('store-sync.unreadable', { cause: 'invalid' });
  return sync.ok ? sync.value : undefined;
};

export type SyncRead = { readonly sync: StoreSync; readonly status: SyncStatus; readonly lastLine: string };

// The last sync and its status at the time `now`.
export const readStoreSync = async (access: SyncAccess, now: Date): Promise<SyncRead | undefined> => {
  const sync = await readSyncRecord(access);
  if (sync === undefined) return undefined;
  const alive = access.processes.isRunning(sync.pid);
  const status = statusOf(sync, alive, now);
  return { sync, status, lastLine: lastLineOf(sync, status, alive) };
};

export const writeStoreSync = async (access: Pick<SyncAccess, 'files' | 'marker'>, sync: StoreSync): Promise<Result<undefined, StepError>> => {
  const written = await access.files.writeText(access.marker, serializeStoreSync(sync));
  return written.ok ? ok(undefined) : err({ step: 'writeStoreSync', cause: written.error.kind, message: written.error.message });
};

// The source folders of the store: each top folder, and each folder inside a category folder.
const sourcesIn = async (files: Files, store: string): Promise<ReadonlyArray<string>> => {
  const top = await files.listEntries(store);
  if (!top.ok) return [];
  const listed = await Promise.all(
    top.value.filter(isSourceFolder).map(async ({ name }) => {
      if (!CATEGORY_FOLDERS.has(name)) return [name];
      const inner = await files.listEntries(`${store}/${name}`);
      return inner.ok ? inner.value.filter(isSourceFolder).map((entry) => `${name}/${entry.name}`) : [];
    })
  );
  return listed.flat();
};

// The day of the oldest message of the store, or null.
const oldestDayIn = async (reader: Store, store: string): Promise<string | null> => {
  const index = await reader.readMessageIndex(`${store}/Mailbox/_meta/messages.jsonl`);
  if (!index.ok) return null;
  return index.value.messages.map((message) => message.utc.slice(0, 10)).toSorted((one, other) => one.localeCompare(other))[0] ?? null;
};

// What the store holds before a new sync starts, or null for a store with no source.
export const earlierNow = async (
  access: { readonly files: Files; readonly reader: Store; readonly store: string; readonly now: Date },
  previous: SyncRead | undefined
): Promise<Earlier | null> => {
  const sources = await sourcesIn(access.files, access.store);
  return earlierOf(previous, sources, await oldestDayIn(access.reader, access.store), access.now);
};
