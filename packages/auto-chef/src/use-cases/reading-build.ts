import type { MailFacts } from '../domain/mail-facts.ts';
import { attachmentLine } from '../domain/mail-facts.ts';
import { frontField } from '../domain/note-text.ts';
import type { PluginOutput } from '../domain/plugin-outputs.ts';
import type { RecordedItem } from '../domain/reading-account.ts';
import { bodyHash, cutNote } from '../domain/reading-cut.ts';
import type { ReadingItem } from '../domain/reading-items.ts';
import { itemId } from '../domain/reading-items.ts';
import type { ReadingKind } from '../domain/reading-kinds.ts';
import { KIND_ORDER, kindOfNote } from '../domain/reading-kinds.ts';
import type { ReadingRule, RuleFacts } from '../domain/reading-rules.ts';
import { ruleFor, ruleName } from '../domain/reading-rules.ts';
import type { NewsRow } from '../domain/reading-sources.ts';
import { ok } from '../domain/result.ts';
import { versionAt } from '../domain/version-at.ts';
import type { Files } from './ports/files.ts';
import type { Store, StoreFile } from './ports/store.ts';

// The items of `reading`: one item for each news row, with the exact new text that the program cut from the store, or
// skipped by a rule of the owner.

export type BuildDeps = { readonly files: Files; readonly store: Store; readonly storeFolder: string };

export const MAIL_TEXT_MISSING = 'The program did not find the text of this mail in its thread note.';
// A forward or a reply with no new words: its news is only in the quoted part, which the store does not keep. The
// reader reads this text and gives the verdict `check` (agents/reader.md).
export const noOwnText = (subject: string): string => `No own text: the new words of this mail are only in its quoted part, which the store does not keep. Subject: ${subject}`;

// The notes whose hash `cutNote` uses when no archived version is kept.
export const HASHED: ReadonlySet<ReadingKind> = new Set(['document', 'calendar', 'task', 'other']);

export type Context = {
  readonly cursor: string;
  readonly rules: ReadonlyArray<ReadingRule>;
  readonly mails: ReadonlyMap<string, MailFacts>;
  readonly listing: ReadonlyArray<StoreFile>;
  readonly hashes: ReadonlyMap<string, string>;
  readonly outputs: ReadonlyArray<PluginOutput>;
};

export type Built = { readonly item: RecordedItem; readonly hash?: { readonly path: string; readonly hash: string } };

const NO_FACTS: RuleFacts = { kind: 'other', from: '', subject: '', folder: '', path: '', chat: '', file: '', plugin: '' };

export const textOr = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const shell = (kind: ReadingKind, key: string, row: { readonly at: string }, source: string, title: string): RecordedItem => ({
  id: itemId(kind, key),
  kind,
  source,
  title,
  at: row.at,
  text: '',
  attachments: [],
  marks: [],
  carried: null,
  runs: 0,
  state: 'to-read',
  rule: null,
});

const skipped = (item: RecordedItem, rule: ReadingRule): RecordedItem => ({ ...item, state: 'skipped', rule: ruleName(rule) });

const parentOf = (path: string): string => path.split('/').slice(0, -1).join('/');

const mailItem = async (deps: BuildDeps, context: Context, row: Extract<NewsRow, { source: 'mail' }>): Promise<Built> => {
  const facts = context.mails.get(row.key);
  const item = shell('mail', row.key, row, facts?.note ?? '', row.subject);
  const rule = ruleFor(context.rules, { ...NO_FACTS, kind: 'mail', from: facts?.fromEmail ?? '', subject: row.subject, folder: row.folder });
  if (rule !== undefined) return { item: skipped(item, rule) };
  if (facts === undefined) return { item: { ...item, marks: [MAIL_TEXT_MISSING] } };
  const text = await deps.store.readMessageText(`${deps.storeFolder}/${facts.note}`, facts.position);
  const attachments = facts.attachments.map((name) => attachmentLine(name, context.listing, parentOf(facts.note)));
  if (!text.ok) return { item: { ...item, attachments, marks: [MAIL_TEXT_MISSING] } };
  return { item: { ...item, text: text.value.trim() === '' ? noOwnText(row.subject) : text.value, attachments } };
};

// The version of the note at the cursor, when the store keeps it.
const beforeOf = async (deps: BuildDeps, context: Context, path: string, now: string): Promise<string | undefined> => {
  const version = versionAt(path, context.listing, Date.parse(context.cursor));
  if (version.kind === 'note') return now;
  if (version.kind === 'none') return undefined;
  const text = await deps.files.readText(`${deps.storeFolder}/${version.path}`);
  return text.ok ? text.value : undefined;
};

// A note that is not there now (deleted after `changes`) is not an item.
const fileItem = async (deps: BuildDeps, context: Context, row: Extract<NewsRow, { source: 'file' }>): Promise<Built | undefined> => {
  const kind = kindOfNote(row.path);
  const item = shell(kind, `${row.path}@${row.at}`, row, row.path, row.path.slice(row.path.lastIndexOf('/') + 1));
  const chat = kind === 'chat' ? (row.path.split('/', 2)[1] ?? '') : '';
  const rule = ruleFor(context.rules, { ...NO_FACTS, kind, path: row.path, chat, file: row.path });
  if (rule !== undefined) return { item: skipped(item, rule) };
  const now = await deps.files.readText(`${deps.storeFolder}/${row.path}`);
  if (!now.ok) return undefined;
  const cut = cutNote({ kind, now: now.value, before: await beforeOf(deps, context, row.path, now.value), storedHash: context.hashes.get(row.path), cursor: context.cursor });
  const title = frontField(now.value, 'title') || item.title;
  const hash = HASHED.has(kind) ? { path: row.path, hash: bodyHash(now.value) } : undefined;
  const built = cut.resave ? { ...item, title, state: 'resave' as const } : { ...item, title, text: cut.text, marks: cut.marks };
  return hash === undefined ? { item: built } : { item: built, hash };
};

const pluginItem = async (deps: BuildDeps, context: Context, row: Extract<NewsRow, { source: 'plugin' }>): Promise<Built | undefined> => {
  const output = context.outputs.find((one) => one.plugin === row.plugin);
  if (output === undefined) return undefined;
  const source = `${output.folder}/${row.path}`;
  const item = shell('plugin', `${source}@${row.at}`, row, source, `${row.plugin}: ${row.path}`);
  const rule = ruleFor(context.rules, { ...NO_FACTS, kind: 'plugin', plugin: row.plugin, path: row.path });
  if (rule !== undefined) return { item: skipped(item, rule) };
  const text = await deps.files.readText(source);
  return text.ok ? { item: { ...item, text: text.value.trim() } } : undefined;
};

export const builtOf = async (deps: BuildDeps, context: Context, row: NewsRow): Promise<Built | undefined> => {
  if (row.source === 'mail') return mailItem(deps, context, row);
  if (row.source === 'file') return fileItem(deps, context, row);
  return pluginItem(deps, context, row);
};

// The new items in their order: by kind, then the oldest source first, with the items of one source together.
export const ordered = (items: ReadonlyArray<RecordedItem>): ReadonlyArray<RecordedItem> => {
  const first = new Map<string, number>();
  for (const item of items) first.set(item.source, Math.min(first.get(item.source) ?? Infinity, Date.parse(item.at)));
  const firstOf = (item: RecordedItem): number => first.get(item.source) ?? 0;
  return items.toSorted(
    (left, right) =>
      KIND_ORDER.indexOf(left.kind) - KIND_ORDER.indexOf(right.kind) ||
      firstOf(left) - firstOf(right) ||
      left.source.localeCompare(right.source) ||
      Date.parse(left.at) - Date.parse(right.at)
  );
};

// A carried item whose source the store (or the plugin folder) no longer has: a prune deleted it.
export const withCarried = async (deps: BuildDeps, context: Context, carried: ReadonlyArray<ReadingItem>): Promise<ReadonlyArray<RecordedItem>> => {
  const paths = new Set(context.listing.map((file) => file.path));
  const items: RecordedItem[] = [];
  for (const item of carried) {
    const there = item.kind === 'plugin' ? await deps.files.exists(item.source) : ok(paths.has(item.source));
    items.push({ ...item, state: there.ok && !there.value ? 'lost-pruned' : 'to-read', rule: null });
  }
  return items;
};
