import { BASELINE_DIGEST } from '../domain/digest.ts';
import { readItemBook } from './items.ts';
import type { Files } from './ports/files.ts';

// A restore takes the cursor away, so the next run is a first run, on items that are there. Nothing else tells the run of the gap.
const WITH_ITEMS =
  'The items are here already: a backup was put back, an earlier first run stopped, or this first run wrote them already. `changes` gives nothing of the time before this run, and the run looks at the last 14 days of the Inbox (`references/store-setup.md`, section 4). When the backup is older than that, no run looks at the mail between its day and those 14 days by itself. Tell the owner.\n';

export const firstRunDigest = async (files: Files, home: string): Promise<string> => {
  const book = await readItemBook(files, home);
  return book.ok && book.value.items.length > 0 ? `${BASELINE_DIGEST}\n${WITH_ITEMS}` : BASELINE_DIGEST;
};
