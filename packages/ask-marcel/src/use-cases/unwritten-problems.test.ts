import { describe, expect, it } from 'bun:test';
import { withFailedSources } from '../domain/failed-source.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { failedSources, keepTold } from './failed-sources.ts';
import { closePlaces, findNoAccess, keepPlacesShown } from './find-no-access.ts';

// With a full disk, ask-marcel-office-sync 0.4.0 cannot write the problem file of an update. The update ends with exit code 3, and
// `.last-update.json` says it. Then a problem file that is not there does not mean that all is well.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const CHATS = { version: 1, source_kind: 'chats', source: 'Chats', day: null, kind: 'unknown', message_id: null, url: null };
const FAILED = JSON.stringify({ ...CHATS, list: 'failed', place: null, item: 'Chats', message: 'failed at sync: TooManyRequests' });
const REFUSED = JSON.stringify({ ...CHATS, list: 'no-access', place: 'Budget', item: 'Budget', message: 'no access' });

const timeAt = (hour: number, minute = 0): string => `2026-12-23T0${hour}:${String(minute).padStart(2, '0')}:00.000Z`;
type Update = ReadonlyArray<string> | 'unwritten';

// An update at this hour with these rows, and the run after it. Gives the sources that work again and the new places.
const runAt = async (files: FilesFake, hour: number, rows: Update): Promise<{ readonly again: ReadonlyArray<string>; readonly places: ReadonlyArray<string> }> => {
  const [at, end] = [timeAt(hour), timeAt(hour, 30)];
  const path = `_runs/${at.replaceAll(':', '-')}/problems.jsonl`;
  const isWritten = rows !== 'unwritten' && rows.length > 0;
  await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at, last_run: at, ...(rows === 'unwritten' && { problems: rows }) }));
  if (isWritten) await files.writeText(`${STORE}/${path}`, rows.join('\n'));
  const state = await failedSources(files, HOME, STORE, { startedAt: at, cursor: timeAt(hour - 1, 30) });
  if (state !== undefined) await keepTold(files, HOME, state, new Date(end));
  const digest = state === undefined ? '' : withFailedSources('# T\n\nend', state, new Date(end), true);

  const store = createStoreFake({ files: isWritten ? [{ path, modifiedAt: timeAt(hour, 20) }] : [] });
  const found = await findNoAccess({ files, store, storeFolder: STORE, home: HOME }, { cursor: timeAt(hour - 1, 30), startedAt: at, at: end, now: new Date(end) });
  await files.writeText(`${HOME}/list.json`, JSON.stringify(found.list));
  for (const [file, text] of found.writes) await files.writeText(file, text);
  await keepPlacesShown(files, HOME, `${HOME}/list.json`, at);
  await closePlaces(files, HOME, at);
  return { again: digest.split('\n').filter((line) => line.includes('any more')), places: found.list.whole.map(({ place }) => place) };
};

describe('an update that could not write its problem file', () => {
  it('says of no source that it works again, and the next update does', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [FAILED]);

    expect(await runAt(files, 3, 'unwritten')).toHaveProperty('again', []);
    expect(await runAt(files, 4, [])).toHaveProperty('again', ['- Chats does not fail any more.']);
  });

  it('opened no chat: one that still refuses the owner is not told a second time', async () => {
    const files = createFilesFake();
    expect(await runAt(files, 2, [REFUSED])).toHaveProperty('places', ['Budget']);
    await runAt(files, 3, 'unwritten');

    expect(await runAt(files, 4, [REFUSED])).toHaveProperty('places', []);
  });

  it('is not one with no problem: after that one, the chat is told again when it refuses again', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [REFUSED]);
    await runAt(files, 3, []);

    expect(await runAt(files, 4, [REFUSED])).toHaveProperty('places', ['Budget']);
  });
});
