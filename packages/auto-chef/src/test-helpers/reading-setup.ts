import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import type { RecordedItem } from '../domain/reading-account.ts';
import type { ReadingItem } from '../domain/reading-items.ts';
import { jsonLines, recordedOf } from '../domain/reading-sources.ts';
import type { FilesFakeSeed } from './files-fake.ts';
import { createFilesFake } from './files-fake.ts';
import type { FilesFake } from './files-fake.ts';
import type { LoggerFake } from './logger-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import type { StoreFakeSeed } from './store-fake.ts';
import { createStoreFake } from './store-fake.ts';
import type { StoreFile } from '../use-cases/ports/store.ts';
import type { Reading } from '../use-cases/reading.ts';
import { createReading } from '../use-cases/reading.ts';

// The shared setup of the tests of `reading`: a workspace with a collect, a state, the news rows and the store.

export const WORKSPACE = 'work';
export const HOME = `${WORKSPACE}/.auto-chef`;
export const STORE = `${HOME}/store`;
export const COLLECT = `${WORKSPACE}/collect.json`;
export const RUN = `${HOME}/runs/2026-12-18T07-00-00Z`;
export const READING = `${RUN}/reading`;
export const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
export const CURSOR = '2026-12-17T07:10:00.000Z';
export const STATE = JSON.stringify({ cursor: CURSOR, snapshot: 'state/messages-2026-12-17T07-00-00Z.jsonl' });
export const COLLECT_TEXT = JSON.stringify({ ok: true, startedAt: '2026-12-18T07:00:00.000Z', endedAt: '2026-12-18T07:10:00.000Z' });
export const RULES = `${HOME}/memory/reading-rules.md`;
export const TRANSCRIPTS: Plugin = { name: pluginNameUnsafe('transcripts'), kind: 'script', rules: '', run: 'bun t.ts', output: 'data/transcripts' };

export const words = (count: number): string => Array.from({ length: count }, () => 'word').join(' ');

export type Row = Readonly<Record<string, unknown>>;
export const mailRow = (key: string, more: Row = {}): Row => ({
  source: 'mail',
  group: 'news',
  kind: 'new',
  key,
  at: '2026-12-18T06:00:00Z',
  from: 'A Person',
  subject: `Subject ${key}`,
  folder: 'Inbox',
  ...more,
});
export const fileRow = (path: string, at = '2026-12-18T06:00:00.000Z'): Row => ({ source: 'file', group: 'news', kind: 'changed', path, at });
export const indexLine = (key: string, more: Row = {}): Row => ({
  internet_message_id: key,
  note: `Mailbox/threads/${key}/${key}.md`,
  position: '1/1',
  from_email: 'person@example.com',
  ...more,
});

export type Setup = {
  readonly rows?: ReadonlyArray<Row>;
  readonly index?: ReadonlyArray<Row>;
  readonly texts?: Readonly<Record<string, string>>;
  readonly listing?: ReadonlyArray<StoreFile>;
  readonly store?: StoreFakeSeed;
  readonly files?: FilesFakeSeed;
  readonly baseline?: boolean;
  readonly state?: boolean;
};

export type SetUpResult = { readonly files: FilesFake; readonly reading: Reading; readonly itemsOf: () => ReadonlyArray<RecordedItem>; readonly logger: LoggerFake };

export const setUp = (setup: Setup = {}): SetUpResult => {
  const files = createFilesFake({
    ...setup.files,
    texts: {
      [COLLECT]: COLLECT_TEXT,
      ...(setup.state !== false && { [`${HOME}/state.json`]: STATE }),
      [`${RUN}/changes-summary.json`]: JSON.stringify({ baseline: setup.baseline === true }),
      [`${RUN}/changes.jsonl`]: jsonLines(setup.rows ?? []),
      [INDEX]: jsonLines(setup.index ?? []),
      ...setup.texts,
    },
  });
  const store = createStoreFake({ files: setup.listing ?? [], ...setup.store });
  const logger = createLoggerFake();
  const reading = createReading({ files, store, logger, home: HOME, storeFolder: STORE, workspace: WORKSPACE, plugins: [TRANSCRIPTS] });
  const itemsOf = (): ReadonlyArray<RecordedItem> => recordedOf(files.written[`${READING}/items.jsonl`] ?? '');
  return { files, reading, itemsOf, logger };
};

export const carried = (id: string, source: string, kind: RecordedItem['kind'] = 'mail'): ReadingItem => ({
  id,
  kind,
  source,
  title: `Old ${id}`,
  at: '2026-12-16T09:00:00Z',
  text: 'the old text of the item',
  attachments: [],
  marks: [],
  carried: '2026-12-16T07-00-00Z',
  runs: 1,
});

export const chatNote = (messages: ReadonlyArray<readonly [string, string, string]>): string =>
  ['---', 'title: Project team', '---', '', ...messages.flatMap(([time, id, text]) => [`### ${time} · A Person`, '', `message_id \`${id}\``, '', text, ''])].join('\n');

export const docNote = (body: string, modified = '2026-12-18'): string => ['---', 'title: Offer', `last_modified: ${modified}`, '---', '', body].join('\n');
