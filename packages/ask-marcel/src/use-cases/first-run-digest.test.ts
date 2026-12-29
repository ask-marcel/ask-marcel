import { describe, expect, it } from 'bun:test';
import { BASELINE_DIGEST } from '../domain/digest.ts';
import { bookOf } from '../test-helpers/backup-world.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { firstRunDigest } from './first-run-digest.ts';

const digestWith = async (items?: string): Promise<string> =>
  firstRunDigest(createFilesFake({ texts: items === undefined ? {} : { 'work/.marcel/items.json': items } }), 'work/.marcel');

const HOME = 'work/.marcel';
const SNAPSHOT = 'state/messages-2026-12-07T08-00-00Z.jsonl';
const changesWith = async (texts: Readonly<Record<string, string>>): Promise<string> => {
  const [collect, at] = ['work/collect.json', '2026-12-08T08:00:00.000Z'];
  const files = createFilesFake({ texts: { [collect]: JSON.stringify({ ok: true, startedAt: at, endedAt: at, sources: [], agentPlugins: [] }), ...texts } });
  const places = { home: HOME, storeFolder: `${HOME}/store`, workspace: 'work', marker: `${HOME}/store-sync.json` };
  const store = createStoreFake({ indexes: { [`${HOME}/store/Mailbox/_meta/messages.jsonl`]: [], [`${HOME}/${SNAPSHOT}`]: [] } });
  const done = await createChanges({ files, store, clock: createClockFake(at, 0), logger: createLoggerFake(), ...places, plugins: [], accounted: [] })(collect);
  if (!done.ok) throw new Error(done.error.message);
  return files.written[done.value.digestFile] ?? '';
};

it('`changes` writes it in a first run with items, and not in a later run', async () => {
  const items = { [`${HOME}/items.json`]: bookOf([1, 'open', 'Ask Fabrikam for the price']) };
  const state = JSON.stringify({ cursor: '2026-12-07T08:00:00.000Z', snapshot: SNAPSHOT });

  expect(await changesWith(items)).toContain('The items are here already');
  expect(await changesWith({})).not.toContain('The items are here already');
  expect(await changesWith({ ...items, [`${HOME}/state.json`]: state })).not.toContain('The items are here already');
});

describe('the digest of a first run', () => {
  it('says what can be missed when items are here already, as after a restore', async () => {
    const digest = await digestWith(bookOf([1, 'open', 'Ask Fabrikam for the price']));

    expect(digest).toStartWith(BASELINE_DIGEST);
    expect(digest).toContain('a backup was put back, an earlier first run stopped, or this first run wrote them already');
    expect(digest).toContain('no run looks at the mail between its day and those 14 days by itself. Tell the owner.');
  });

  it.each([
    ['no items', undefined],
    ['an empty list', bookOf()],
    ['a file that cannot be read', '{'],
  ])('is as before with %s', async (_why, items) => {
    expect(await digestWith(items)).toBe(BASELINE_DIGEST);
  });
});
