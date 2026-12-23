import { jsonFieldsOf } from './utilities/json-fields.ts';

// The first update of ask-marcel-office-sync after 0.3.0 counts the completed day of a Planner card in the zone of the store, and writes
// each note with a wrong day again, with no row in the change file. Such a note is not news.

const PLANNER_FOLDER = 'Planner/';

// A path from the store folder.
export const isCardNote = (path: string): boolean => path.startsWith(PLANNER_FOLDER);

// The ids of the cards that a change file names, or nothing when a line of it does not tell. A card has no time of its last
// change, so these rows are the only proof.
export const changedCardsIn = (changeFile: string): ReadonlyArray<string> | undefined => {
  const rows = changeFile.split('\n').filter((line) => line !== '');
  const cards = rows.map((line) => {
    const { source_kind: kind, key } = jsonFieldsOf(line);
    if (typeof kind !== 'string') return;
    if (kind !== 'plan') return [];
    return typeof key === 'string' ? [key] : undefined;
  });
  return cards.every((keys) => keys !== undefined) ? cards.flat() : undefined;
};
