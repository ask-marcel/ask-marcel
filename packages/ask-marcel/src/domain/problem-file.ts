// `<store>/_runs/<stamp>/problems.jsonl` of ask-marcel-office-sync, version 1 (ask-marcel-office-sync `docs/problems-file.md`): one JSON row for each item
// that a run could not get. ask-marcel reads the `no-access` rows: the files and the places that the owner cannot open.

// ask-marcel-office-sync deletes a run folder after `--keep-runs` days (7 when not given). Each run that ask-marcel starts keeps them 30
// days, so that a pause of the runs loses no problem file.
export const KEEP_RUNS_DAYS = 30;
export const keepRunsFlags: ReadonlyArray<string> = ['--keep-runs', String(KEEP_RUNS_DAYS)];

const PROBLEM_FILE = /^_runs\/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\/problems\.jsonl$/;

// A path from the store folder.
export const isProblemFile = (path: string): boolean => PROBLEM_FILE.test(path);

// A shared file that the owner cannot open. A field that the source does not give is null.
export type NoAccessFile = {
  readonly sourceKind: string;
  readonly source: string;
  readonly place: string | null;
  readonly day: string | null;
  readonly file: string;
  readonly messageId: string | null;
  readonly url: string | null;
};

// A full Teams chat or channel that refuses the owner. ask-marcel-office-sync gives it again in each run that reaches it.
// `id`: the one of Microsoft, because two chats can have one name. ask-marcel-office-sync 0.3.0 gives none.
export type WholePlace = { readonly sourceKind: string; readonly source: string; readonly place: string; readonly id?: string };

// The id of the full chat or channel of a row (`chat_id` or `channel_id`), as a field of its own, or no field.
export const idIn = (fields: Readonly<Record<string, unknown>>): { readonly id?: string } => {
  const id = fields['chat_id'] ?? fields['channel_id'];
  return typeof id === 'string' && id !== '' ? { id } : {};
};

// A line that the program could not read: named, not dropped, so that a change of the ask-marcel-office-sync format shows in the plan.
export type UnreadLine = { readonly path: string; readonly line?: string; readonly why: string };

export type ProblemReading = { readonly files: ReadonlyArray<NoAccessFile>; readonly whole: ReadonlyArray<WholePlace>; readonly unread: ReadonlyArray<UnreadLine> };

const VERSION = 1;
const NOT_OBJECT = 'not a JSON object';
const NOT_ROW = 'not a row of the problem file, version 1';
// The sources whose `no-access` row can stand for a full chat or channel.
const WHOLE_KINDS: ReadonlySet<string> = new Set(['chats', 'team']);

type Row = {
  readonly sourceKind: string;
  readonly source: string;
  readonly list: string;
  readonly place: string | null;
  readonly day: string | null;
  readonly item: string;
  readonly messageId: string | null;
  readonly url: string | null;
};

const objectOf = (line: string): Readonly<Record<string, unknown>> | undefined => {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
};

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';

const rowOf = (fields: Readonly<Record<string, unknown>>): Row | undefined => {
  const { source_kind: sourceKind, source, list, place, day, item, message_id: messageId, url } = fields;
  const texts = isText(sourceKind) && isText(source) && isText(list) && isText(item);
  const optional = isTextOrNull(place) && isTextOrNull(day) && isTextOrNull(messageId) && isTextOrNull(url);
  return texts && optional ? { sourceKind, source, list, place, day, item, messageId, url } : undefined;
};

// The row of a full chat or channel: the place is the item, with no day.
const isWhole = (row: Row): boolean => WHOLE_KINDS.has(row.sourceKind) && row.place === row.item && row.day === null;

type Read = { readonly file: NoAccessFile } | { readonly whole: WholePlace } | { readonly unread: UnreadLine } | undefined;

const readLine = (path: string, line: string): Read => {
  const fields = objectOf(line);
  if (fields === undefined) return { unread: { path, line, why: NOT_OBJECT } };
  if (fields['version'] !== VERSION) return { unread: { path, line, why: `version ${String(fields['version'])}, not ${VERSION}` } };
  const row = rowOf(fields);
  if (row === undefined) return { unread: { path, line, why: NOT_ROW } };
  if (row.list !== 'no-access') return undefined;
  const { sourceKind, source, place, day, item, messageId, url } = row;
  return place !== null && isWhole(row) ? { whole: { sourceKind, source, place, ...idIn(fields) } } : { file: { sourceKind, source, place, day, file: item, messageId, url } };
};

// An update that was killed can leave the start of a row as the last line, with no line break after it. The row comes again
// in the next update.
const isCutRow = (line: string): boolean => line.startsWith('{') && objectOf(line) === undefined;

const withoutCutEnd = (lines: ReadonlyArray<string>): ReadonlyArray<string> => (isCutRow(lines.at(-1) ?? '') ? lines.slice(0, -1) : lines);

// The `no-access` rows of one problem file, and the lines that it could not read. The other lists are left out.
export const readProblemFile = (path: string, text: string): ProblemReading => {
  const reads = withoutCutEnd(text.split(/\r?\n/))
    .filter((line) => line.trim() !== '')
    .map((line) => readLine(path, line));
  return {
    files: reads.flatMap((read) => (read !== undefined && 'file' in read ? [read.file] : [])),
    whole: reads.flatMap((read) => (read !== undefined && 'whole' in read ? [read.whole] : [])),
    unread: reads.flatMap((read) => (read !== undefined && 'unread' in read ? [read.unread] : [])),
  };
};

const unique = <T>(entries: ReadonlyArray<T>): ReadonlyArray<T> => new Map(entries.map((entry) => [JSON.stringify(entry), entry])).values().toArray();

// The readings of each problem file after the cursor as one: the same file or place is one entry.
export const mergeReadings = (readings: ReadonlyArray<ProblemReading>): ProblemReading => ({
  files: unique(readings.flatMap((reading) => reading.files)),
  whole: unique(readings.flatMap((reading) => reading.whole)),
  unread: readings.flatMap((reading) => reading.unread),
});
