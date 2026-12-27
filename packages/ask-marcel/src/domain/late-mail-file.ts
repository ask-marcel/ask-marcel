import { jsonFieldsOf } from './utilities/json-fields.ts';
import { isTime } from './run-state.ts';
import { frontMatterOf } from './write-log.ts';

// A file that a mail carried or linked to, and that an update could not get. When it comes later, its mail is no news any more, and
// `Mailbox/` gives news only by its messages. A problem file names it one time, and later updates can ask for it in vain with no word.
// So `.marcel/missed-files.json` keeps it until it came and a closed run told it.
// `told`: the time of the card that a run gave as news, or no text. When the cursor is after it, that run closed.
export type MissedFile = { readonly folder: string; readonly item: string; readonly told: string };
// `readTo`: the folder name of the last update whose problem file is in the list, or nothing before the first look.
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
  const { folder, item, told } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof folder === 'string' && typeof item === 'string' ? [{ folder, item, told: isTime(told) ? told : '' }] : [];
};
export const parseMissedFiles = (text: string): MissedFiles => {
  const { readTo, files } = jsonFieldsOf(text);
  return { readTo: typeof readTo === 'string' ? readTo : '', files: Array.isArray(files) ? files.flatMap((file) => fileIn(file)) : [] };
};
export const missedFilesText = (missed: MissedFiles): string => `${JSON.stringify(missed)}\n`;

export type Card = { readonly path: string; readonly folder: string; readonly at: string; readonly names: ReadonlyArray<string>; readonly hasFile: boolean };

// The front matter has a name as it is, or as a JSON text when it has special signs.
const nameIn = (value: string): string => {
  const { name } = jsonFieldsOf(`{"name":${value}}`);
  return typeof name === 'string' ? name : value;
};

// `names`: the one on the disk, which can be cut or have a number, and the one that the source gives.
export const cardOf = (path: string, folder: string, at: string, text: string): Card => {
  const front = frontMatterOf(text);
  const names = [path.slice(path.lastIndexOf('/') + 1, -'.md'.length), ...front.map((line) => nameIn(line.replace(NAME, '')))];
  return { path, folder, at, names, hasFile: !NO_FILE.test(text) || front.some((line) => line.startsWith('original: ')) };
};

// `still`: what the last full update could not get.
type Look = { readonly cards: ReadonlyArray<Card>; readonly still: ReadonlySet<string>; readonly cursor: number };

const isOver = (at: string, cursor: number): boolean => Date.parse(at) <= cursor;

// What the cards say of each missed file: `came` are the cards of the files that are there now and that no closed run told. `left` is the
// list for the next run. A file that a closed run told leaves it, so a card that is written again later is no news.
export const lookAtMissed = (
  files: ReadonlyArray<MissedFile>,
  { cards, still, cursor }: Look
): { readonly came: ReadonlyArray<Card>; readonly left: ReadonlyArray<MissedFile> } => {
  const looks = files
    .filter(({ told }) => !isOver(told, cursor))
    .map((file) => {
      const own = cards.filter(({ folder, names }) => folder === file.folder && names.includes(file.item));
      if (still.has(missedKey(file)) || own.length === 0 || own.some(({ hasFile }) => !hasFile)) return { news: [], left: [{ ...file, told: '' }] };
      const news = own.filter(({ at }) => !isOver(at, cursor));
      return { news, left: news.slice(0, 1).map(({ at }) => ({ ...file, told: at })) };
    });
  return { came: [...new Set(looks.flatMap(({ news }) => news))], left: looks.flatMap(({ left }) => left) };
};
