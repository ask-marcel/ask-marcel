import type { Change } from '../domain/changes.ts';
import { canMissRows } from '../domain/chat-news.ts';
import { isChangeFile } from '../domain/group-rewrite.ts';
import { changedCardsIn, isCardNote } from '../domain/planner-rewrite.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { rewrittenItems } from './item-rewrites.ts';

// The notes of Planner cards that the store update only wrote again. The note of a card gives no time of its last change, so
// a card is judged only when the store keeps change files, and none after the cursor can be deleted.
export const rewrittenCards = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number, now: Date): Promise<ReadonlySet<string>> => {
  if (changes.every((change) => !(change.source === 'file' && isCardNote(change.path)))) return new Set();
  const listed = await deps.store.listFiles(`${deps.storeFolder}/_runs`);
  const paths = listed.ok ? listed.value.map((file) => file.path) : [];
  if (paths.every((path) => !isChangeFile(path)) || canMissRows(paths, cursor, now)) return new Set();
  return rewrittenItems(deps, changes, cursor, { isNote: isCardNote, changedIn: changedCardsIn, isOld: () => true });
};
