// The parts of a decant note that a reader gets: the body with no front matter, the messages of a chat day note, and
// the dated sections of a group inbox thread or a channel post. The formats are those of decant:
// `src/domain/chat-document.ts` (`### HH:MM · author`, then `message_id \`<id>\``), `src/domain/thread.ts`
// (`## YYYY-MM-DD HH:MM — from …`) and `src/domain/channel-document.ts` (`### YYYY-MM-DD HH:MM · author`).

export type ChatMessage = { readonly id: string; readonly text: string };
export type NewMessage = ChatMessage & { readonly edited: boolean };
export type Section = { readonly heading: string; readonly text: string };

const FENCE = '---';
const MESSAGE_ID = /^message_id `([^`]+)`/m;
const HEADING_TIME = /^#{2,3} (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/;

// The text after the front matter. A note with no front matter is all body.
export const bodyOf = (note: string): string => {
  const lines = note.replaceAll('\r\n', '\n').split('\n');
  const close = lines[0] === FENCE ? lines.indexOf(FENCE, 1) : -1;
  return (close === -1 ? lines : lines.slice(close + 1)).join('\n').trim();
};

// The value of one field of the front matter, or '' when the note has none.
export const frontField = (note: string, field: string): string => {
  const lines = note.replaceAll('\r\n', '\n').split('\n');
  const close = lines[0] === FENCE ? lines.indexOf(FENCE, 1) : -1;
  const line = lines.slice(1, Math.max(close, 1)).find((one) => one.startsWith(`${field}:`));
  return (line ?? '').slice(field.length + 1).trim();
};

// The sections of a body that start with a heading of this level (`## ` or `### `). The text before the first one
// (a title) is not a section.
export const sectionsOf = (body: string, marker: '## ' | '### '): ReadonlyArray<Section> =>
  body
    .split('\n')
    .reduce<ReadonlyArray<ReadonlyArray<string>>>(
      (blocks, line) => (line.startsWith(marker) ? [...blocks, [line]] : [...blocks.slice(0, -1), [...(blocks.at(-1) ?? []), line]]),
      []
    )
    .filter((block) => (block[0] ?? '').startsWith(marker))
    .map((block) => ({ heading: block[0] ?? '', text: block.join('\n').trim() }));

// Each message of a chat day note, with the id of its `message_id` line.
export const chatMessagesOf = (note: string): ReadonlyArray<ChatMessage> =>
  sectionsOf(bodyOf(note), '### ').map((section) => ({ id: MESSAGE_ID.exec(section.text)?.[1] ?? '', text: section.text }));

// The messages of the note now that the version at the cursor did not have, and the ones whose text changed (edited).
// With no version at the cursor, each message is new.
export const newChatMessages = (before: string | undefined, now: string): ReadonlyArray<NewMessage> => {
  const old = new Map((before === undefined ? [] : chatMessagesOf(before)).map((message) => [message.id, message.text]));
  return chatMessagesOf(now)
    .filter((message) => old.get(message.id) !== message.text)
    .map((message) => ({ ...message, edited: old.has(message.id) }));
};

// The sections whose heading time (`YYYY-MM-DD HH:MM`, in the zone of the note) is at or after `since`, in the same
// form. A section with no time in its heading is kept: the program never drops text that it cannot date.
export const sectionsSince = (body: string, marker: '## ' | '### ', since: string): ReadonlyArray<Section> =>
  sectionsOf(body, marker).filter((section) => (HEADING_TIME.exec(section.heading)?.[1] ?? since) >= since);
