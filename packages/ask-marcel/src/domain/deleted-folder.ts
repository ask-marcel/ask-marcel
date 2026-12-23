import type { IndexedMessage } from './message-index.ts';

// A store from before the folder roles gives only the name that Outlook shows, which is this one in English.
const DELETED_FOLDER = 'Deleted Items';

// If the message is in Deleted Items or in a folder inside it. The role of the folder decides when the store gives one,
// also an empty one: a folder of the owner can have the same name.
export const isInDeletedItems = ({ folder, folderRole }: IndexedMessage): boolean => (folderRole === undefined ? folder === DELETED_FOLDER : folderRole === 'deleted');
