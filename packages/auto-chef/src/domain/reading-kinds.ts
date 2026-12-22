// The kind of an item to read, from its source. A mail comes from the message index, a plugin file from the output
// folder of its plugin, and each other note from its top folder in the decant store (decant `src/domain/kb-category.ts`).
export type ReadingKind = 'mail' | 'group-mail' | 'chat' | 'channel' | 'calendar' | 'task' | 'document' | 'plugin' | 'other';

// The order of the kinds in the packs: the people first, the documents and the other notes last.
export const KIND_ORDER: ReadonlyArray<ReadingKind> = ['mail', 'chat', 'channel', 'group-mail', 'task', 'calendar', 'plugin', 'document', 'other'];

const TOP_FOLDERS: Readonly<Record<string, ReadingKind>> = {
  'Group inboxes': 'group-mail',
  Chats: 'chat',
  Teams: 'channel',
  Calendar: 'calendar',
  'To Do': 'task',
  Planner: 'task',
  'SharePoint sites': 'document',
  'Loop workspaces': 'document',
  OneDrive: 'document',
  OneNote: 'document',
  'SharePoint lists': 'document',
};

// The kind of a note of the store, by its path from the store folder.
export const kindOfNote = (path: string): ReadingKind => TOP_FOLDERS[path.slice(0, path.indexOf('/'))] ?? 'other';

export const isReadingKind = (value: string): value is ReadingKind => (KIND_ORDER as ReadonlyArray<string>).includes(value);
