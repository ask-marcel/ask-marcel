import { jsonFieldsOf } from './utilities/json-fields.ts';
import { isTime } from './run-state.ts';
import { frontMatterOf } from './write-log.ts';

// A file that a mail carried or linked to, and that an update could not get. When it comes later, its mail is no news any more, and
// `Mailbox/` gives news only by its messages. A problem file names it one time, and later updates can ask for it in vain with no word.
// So `.marcel/missed-files.json` keeps it until it came and a closed run told it.
// `told`: the cursor of the run that gave it as news, or no text. When the cursor is after it, that run closed.
// `isUnread`: an update wrote its card and the run could not read that card, so the file is news also when the time of the card is old.
export type MissedFile = { readonly folder: string; readonly item: string; readonly told: string; readonly isUnread?: true };
// `readTo`: the folder name of the last update up to which each problem file is in the list, or nothing before the first look.
export type MissedFiles = { readonly readTo: string; readonly files: ReadonlyArray<MissedFile> };

const VERSION = 1;
const CARD = /^(Mailbox\/.+)\/(?:_attachments|_linked)\/.+\.md$/;
const NAME = /^(?:filename|title): /;
// A card with no file has the reason on the line that says when the mail came. A file that is there has its text below that line, or a
// link on it.
const NO_FILE = /^---\n[\s\S]*?\n---\n\n# .*\n\n(?:Carried(?: by .+)?|Pointed at) on [\d-]+\. (?!The file is \[)/;

// The folder of the thread that has this card, or no text for any other note.
export const threadFolderOf = (path: string): string => CARD.exec(path)?.[1] ?? '';

// `place` is the note of the thread, from the folder of the mailbox.
export const missedFilesIn = (problems: string): ReadonlyArray<MissedFile> =>
  problems.split('\n').flatMap((line) => {
    const { version, source_kind: kind, place, item } = jsonFieldsOf(line);
    if (version !== VERSION || kind !== 'mailbox' || typeof place !== 'string' || typeof item !== 'string') return [];
    return { folder: `Mailbox/${place.slice(0, place.lastIndexOf('/'))}`, item, told: '' };
  });

export const missedKey = ({ folder, item }: Pick<MissedFile, 'folder' | 'item'>): string => `${folder}\n${item}`;

const fileIn = (value: unknown): ReadonlyArray<MissedFile> => {
  const { folder, item, told, isUnread } = new Object(value) as Readonly<Record<string, unknown>>;
  if (typeof folder !== 'string' || typeof item !== 'string') return [];
  return [{ folder, item, told: isTime(told) ? told : '', ...(isUnread === true && { isUnread }) }];
};
export const parseMissedFiles = (text: string): MissedFiles => {
  const { readTo, files } = jsonFieldsOf(text);
  return { readTo: typeof readTo === 'string' ? readTo : '', files: Array.isArray(files) ? files.flatMap((file) => fileIn(file)) : [] };
};
export const missedFilesText = (missed: MissedFiles): string => `${JSON.stringify(missed)}\n`;

// `names` is not there for a card that cannot be read: it can be the one of each file of its thread.
export type Card = { readonly path: string; readonly folder: string; readonly at: string; readonly names?: ReadonlyArray<string>; readonly hasFile: boolean };

// The front matter has a name as it is, or as a JSON text when it has special signs.
const nameIn = (value: string): string => {
  const { name } = jsonFieldsOf(`{"name":${value}}`);
  return typeof name === 'string' ? name : value;
};

// `names`: the one on the disk, which can be cut or have a number, and the one that the source gives.
export const cardOf = (path: string, folder: string, at: string, text: string | undefined): Card => {
  if (text === undefined) return { path, folder, at, hasFile: false };
  const front = frontMatterOf(text);
  const names = [path.slice(path.lastIndexOf('/') + 1, -'.md'.length), ...front.map((line) => nameIn(line.replace(NAME, '')))];
  return { path, folder, at, names, hasFile: !NO_FILE.test(text) || front.some((line) => line.startsWith('original: ')) };
};

// `still`: what the last full update could not get.
type Look = { readonly cards: ReadonlyArray<Card>; readonly still: ReadonlySet<string>; readonly cursor: number };

const isOver = (at: string, cursor: number): boolean => Date.parse(at) <= cursor;

// The files that no closed run told. A file that one told leaves the list, so a card that is written again later is no news.
export const notToldYet = (files: ReadonlyArray<MissedFile>, cursor: number): ReadonlyArray<MissedFile> => files.filter(({ told }) => told === '' || Date.parse(told) >= cursor);

type Seen = { readonly news: ReadonlyArray<Card>; readonly left: ReadonlyArray<MissedFile> };

const lookAt = (file: MissedFile, { cards, still, cursor }: Look): Seen => {
  const own = cards.filter(({ folder, names }) => folder === file.folder && (names === undefined || names.includes(file.item)));
  const { folder, item, isUnread } = file;
  if (still.has(missedKey(file)) || own.length === 0 || own.some(({ hasFile }) => !hasFile)) {
    const waits = own.some(({ names, at }) => names === undefined && (isUnread === true || !isOver(at, cursor)));
    return { news: [], left: [{ folder, item, told: '', ...(waits && { isUnread: true }) }] };
  }
  const news = own.filter(({ at }) => isUnread === true || !isOver(at, cursor));
  return { news, left: news.length === 0 ? [] : [{ ...file, told: new Date(cursor).toISOString() }] };
};

// What the cards say of each missed file: `came` are the cards of the files that are there now. `left` is the list for the next run.
export const lookAtMissed = (files: ReadonlyArray<MissedFile>, look: Look): { readonly came: ReadonlyArray<Card>; readonly left: ReadonlyArray<MissedFile> } => {
  const seen = files.map((file) => lookAt(file, look));
  return { came: [...new Set(seen.flatMap(({ news }) => news))], left: seen.flatMap(({ left }) => left) };
};
