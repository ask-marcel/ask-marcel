import { bodyOf, frontField, newChatMessages, sectionsOf, sectionsSince } from './note-text.ts';
import { hashOf } from './plugin-receipt.ts';
import type { ReadingKind } from './reading-kinds.ts';
import { textChanges } from './text-changes.ts';
import { localOf } from './zone-time.ts';

// The new text of one changed note of the store, for a reader. `before`: the note at the cursor (an archived copy), or
// undefined. `storedHash`: the hash of its body at the last close (`state/notes-hash.jsonl`), or undefined. A note
// whose text did not change is a re-save: it is counted, and no reader gets it.

export type Cut = { readonly resave: true } | { readonly resave: false; readonly text: string; readonly marks: ReadonlyArray<string> };

export type CutInput = {
  readonly kind: ReadingKind;
  readonly now: string;
  readonly before: string | undefined;
  readonly storedHash: string | undefined;
  readonly cursor: string;
};

export const NEW_DOCUMENT = 'A new document: the full text.';
export const NOT_KEPT = 'The version before is not kept (pruned): the full text.';
export const CHANGED_LINES = 'The changed lines only: `+ ` new, `- ` removed, `  ` the same (for the place).';

const RESAVE: Cut = { resave: true };

export const bodyHash = (note: string): string => hashOf(bodyOf(note));

// The local time of the cursor in the zone of the note (`timezone` in its front matter), as decant writes a heading.
const cursorIn = (note: string, cursor: string): string => {
  const zone = frontField(note, 'timezone');
  const local = localOf(cursor, zone === '' ? 'UTC' : zone);
  return `${local.day} ${local.time}`;
};

const chatCut = (input: CutInput): Cut => {
  const messages = newChatMessages(input.before, input.now);
  if (messages.length === 0) return RESAVE;
  const edited = messages.filter((message) => message.edited).map((message) => message.id);
  return {
    resave: false,
    text: messages.map((message) => message.text).join('\n\n'),
    marks: edited.length === 0 ? [] : [`Edited messages (new text, same id): ${edited.join(', ')}`],
  };
};

// A group inbox thread or a channel post: the sections that the version at the cursor did not have, or with no such
// version, the sections dated at or after the cursor.
const sectionCut = (input: CutInput, marker: '## ' | '### '): Cut => {
  const body = bodyOf(input.now);
  const old = new Set(input.before === undefined ? [] : sectionsOf(bodyOf(input.before), marker).map((section) => section.text));
  const sections =
    input.before === undefined ? sectionsSince(body, marker, cursorIn(input.now, input.cursor)) : sectionsOf(body, marker).filter((section) => !old.has(section.text));
  return sections.length === 0 ? RESAVE : { resave: false, text: sections.map((section) => section.text).join('\n\n'), marks: [] };
};

const documentCut = (input: CutInput): Cut => {
  const body = bodyOf(input.now);
  if (input.before !== undefined) {
    const changes = textChanges(bodyOf(input.before), body);
    return changes.same ? RESAVE : { resave: false, text: changes.text, marks: [CHANGED_LINES] };
  }
  if (input.storedHash === undefined) return { resave: false, text: body, marks: [NEW_DOCUMENT] };
  return input.storedHash === hashOf(body) ? RESAVE : { resave: false, text: body, marks: [NOT_KEPT] };
};

// A calendar event, a task and each other note: the whole note, short and with its times in the front matter.
const wholeCut = (input: CutInput): Cut => {
  const same = input.before === undefined ? input.storedHash === bodyHash(input.now) : bodyOf(input.before) === bodyOf(input.now);
  return same ? RESAVE : { resave: false, text: input.now.trim(), marks: [] };
};

export const cutNote = (input: CutInput): Cut => {
  if (input.kind === 'chat') return chatCut(input);
  if (input.kind === 'group-mail') return sectionCut(input, '## ');
  if (input.kind === 'channel') return sectionCut(input, '### ');
  if (input.kind === 'document') return documentCut(input);
  return wholeCut(input);
};
