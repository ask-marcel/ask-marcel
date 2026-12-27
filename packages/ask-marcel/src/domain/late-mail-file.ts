import { jsonFieldsOf } from './utilities/json-fields.ts';
import { frontMatterOf } from './write-log.ts';

// A file that a mail carried or linked to, and that an update could not get. When it comes later, its mail is no news any more, and
// `Mailbox/` gives news only by its messages. So the problem files say which files are still missing.
export type MissedFile = { readonly folder: string; readonly item: string };

const VERSION = 1;
const CARD = /^(Mailbox\/.+)\/(?:_attachments|_linked)\/.+\.md$/;
const NAME_LINE = /^(?:filename|title): (.*)/;

// The folder of the thread that has this card, or nothing for any other note.
export const threadFolderOf = (path: string): string | undefined => CARD.exec(path)?.[1];

// `place` is the note of the thread, from the folder of the mailbox.
export const missedFilesIn = (problems: string): ReadonlyArray<MissedFile> =>
  problems.split('\n').flatMap((line) => {
    const { version, source_kind: kind, place, item } = jsonFieldsOf(line);
    if (version !== VERSION || kind !== 'mailbox' || typeof place !== 'string' || typeof item !== 'string') return [];
    return { folder: `Mailbox/${place.slice(0, place.lastIndexOf('/'))}`, item };
  });

export const missedKey = ({ folder, item }: MissedFile): string => `${folder}\n${item}`;

// The names of the file of a card: the one on the disk, which can be cut or have a number, and the one that the source gives.
export const namesOfCard = (path: string, card: string): ReadonlyArray<string> => [
  path.slice(path.lastIndexOf('/') + 1, -'.md'.length),
  ...frontMatterOf(card).flatMap((line) => NAME_LINE.exec(line)?.[1]?.replace(/^"(.*)"$/, '$1') ?? []),
];
