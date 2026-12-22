import { jsonFieldsOf } from './utilities/json-fields.ts';

// What a reader and a skip rule need of one mail, from a line of decant's `Mailbox/_meta/messages.jsonl`
// (decant `src/domain/mail-meta.ts`): the place of its text in the thread note, the address of the sender and the
// names of its attachments.
export type MailFacts = { readonly note: string; readonly position: number; readonly fromEmail: string; readonly attachments: ReadonlyArray<string> };

const textOf = (fields: Readonly<Record<string, unknown>>, name: string): string => (typeof fields[name] === 'string' ? fields[name] : '');

// The facts of each mail of the index, by its key (the `internet_message_id`, or the `message_id`).
export const mailFactsOf = (index: string): ReadonlyMap<string, MailFacts> =>
  new Map(
    index.split('\n').flatMap((line) => {
      const fields = jsonFieldsOf(line);
      const key = textOf(fields, 'internet_message_id') || textOf(fields, 'message_id');
      if (key === '') return [];
      const attachments = Array.isArray(fields['attachments']) ? fields['attachments'].map(String) : [];
      const position = Number.parseInt(textOf(fields, 'position'), 10);
      return [[key, { note: textOf(fields, 'note'), position: Number.isNaN(position) ? 0 : position, fromEmail: textOf(fields, 'from_email'), attachments }] as const];
    })
  );

const KB = 1024;

// One attachment for a reader: its name and its size, from the files of the `_attachments` folder of its thread.
export const attachmentLine = (name: string, files: ReadonlyArray<{ readonly path: string; readonly bytes?: number }>, threadFolder: string): string => {
  const file = files.find((one) => one.path.startsWith(`${threadFolder}/_attachments/`) && one.path.endsWith(`/${name}`));
  return file?.bytes === undefined ? `${name} (size not known)` : `${name} (${Math.max(1, Math.round(file.bytes / KB))} KB)`;
};
